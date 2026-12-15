import { beforeEach, describe, expect, it } from 'vitest';
import { defaultChoice, type InstallPlan } from '../../src/application/installPlan';
import { changesNothing, nothingToRun, runInstall, runInstalls, type InstallOutcome } from '../../src/application/installRun';
import { itemHash, schemaItem, subjectItem } from '../../src/application/canonical';
import { FILE_SOURCE, recordedHash } from '../../src/application/InstallRecord';
import { itemId, type SubjectEntry } from '../../src/application/ModelBundle';
import { newSchema } from '@/TestHelpers';
import { setupMwMock } from '../../../tests/VueTestHelpers';
import { InMemoryDataModel } from './InMemoryDataModel';
import { bundleOf, installed, planAllOn, planOn, schemaJson, subjectEntry, VOCABULARIES } from './builders';

const ID_1 = 's1demo1aaaaaaa1';
const ID_2 = 's1demo1aaaaaaa2';
const ID_3 = 's1demo1aaaaaaa3';
const FEMALE = subjectEntry( { label: 'female' } );
const WOMAN = subjectEntry( { label: 'woman' } );
const EDITED = subjectEntry( { label: 'edited' } );

let wiki: InMemoryDataModel;

function hashOf( entry: SubjectEntry ): string {
	return itemHash( subjectItem( entry ) );
}

function run(
	installPlan: InstallPlan,
	chosen: string[] = [ ...defaultChoice( installPlan ) ],
	subjectFirst = false,
): Promise<InstallOutcome> {
	return runInstall( installPlan, new Set( chosen ), {
		repository: wiki,
		recordRepository: wiki,
		comment: 'Install',
		subjectFirst,
	} );
}

function results( outcome: InstallOutcome ): string[] {
	return outcome.items.map( ( item ) => `${ item.result } ${ item.item.key }` + ( item.reason === null ? '' : `: ${ item.reason }` ) );
}

function recordedHashes(): Record<string, string> {
	return Object.fromEntries( ( wiki.recordOf( 'Vocabularies' )?.items ?? [] ).map( ( item ) => [ item.key, recordedHash( item ) ] ) );
}

describe( 'runInstall', () => {

	beforeEach( () => {
		setupMwMock();
		wiki = new InMemoryDataModel();
	} );

	it( 'writes Schemas, Layouts, Mappings and Subjects in that order, then removes Subjects before Schemas', async () => {
		const gone = newSchema( { title: 'Gone' } );
		wiki.records = [ installed( [ [ ID_3, subjectEntry( { schema: 'Gone' } ) ] ], [ gone ] ) ];
		wiki.withSchemas( gone ).withSubject( ID_3, subjectEntry( { schema: 'Gone' } ) );

		const installPlan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ], [ newSchema( { title: 'Gender Types' } ) ], {
			layouts: new Map( [ [ 'Card', { schema: 'Gender Types', type: 'infobox' } ] ] ),
			mappings: new Map( [ [ 'EDM', { version: 1, schemas: {} } ] ] ),
		} ) );
		await run( installPlan, installPlan.items.filter( ( item ) => item.action !== null ).map( ( item ) => item.id ) );

		expect( wiki.writes ).toEqual( [
			'save schema:Gender Types',
			'save layout:Card',
			'save mapping:EDM',
			`create subject:${ ID_1 }`,
			`delete subject:${ ID_3 }`,
			'delete schema:Gone',
		] );
	} );

	it( 'starts each write only once the one before it has finished', async () => {
		const events: string[] = [];
		const save = wiki.saveSchema.bind( wiki );
		wiki.saveSchema = async ( name, json, comment, baseRevisionId ) => {
			events.push( `start ${ name }` );
			await new Promise( ( resolve ) => {
				setTimeout( resolve );
			} );
			await save( name, json, comment, baseRevisionId );
			events.push( `end ${ name }` );
		};

		await run( await planOn( wiki, bundleOf( [], [ newSchema( { title: 'Gender Types' } ), newSchema( { title: 'Person' } ) ] ) ) );

		expect( events ).toEqual( [ 'start Gender Types', 'end Gender Types', 'start Person', 'end Person' ] );
	} );

	it( 'does not save over a Schema edited since the preview', async () => {
		wiki.withSchemas( newSchema( { title: 'Person', description: 'Old' } ) );
		const installPlan = await planOn( wiki, bundleOf( [], [ newSchema( { title: 'Person', description: 'New' } ) ] ) );
		const edited = schemaJson( newSchema( { title: 'Person', description: 'Edited' } ) );
		await wiki.saveSchema( 'Person', edited, 'Edit', ( await wiki.getSchema( 'Person' ) ).revisionId );

		const outcome = await run( installPlan, [ itemId( 'schema', 'Person' ) ] );

		expect( results( outcome ) ).toEqual( [ 'failed Person: Edit conflict' ] );
		expect( wiki.schemas.get( 'Person' ) ).toEqual( edited );
	} );

	it( 'does not replace a Subject edited since the preview', async () => {
		wiki.withSubject( ID_1, FEMALE );
		const installPlan = await planOn( wiki, bundleOf( [ [ ID_1, WOMAN ] ] ) );
		await wiki.replaceSubject( ID_1, EDITED, 'Edit', ( await wiki.getSubject( ID_1 ) )?.revisionId ?? null );

		const outcome = await run( installPlan, [ itemId( 'subject', ID_1 ) ] );

		expect( results( outcome ) ).toEqual( [ `failed ${ ID_1 }: Edit conflict` ] );
		expect( wiki.subjects.get( ID_1 )?.label ).toBe( 'edited' );
	} );

	it( 'replaces a Subject the wiki has, on the revision it was read from', async () => {
		wiki.withSubject( ID_1, FEMALE );

		await run( await planOn( wiki, bundleOf( [ [ ID_1, WOMAN ] ] ) ), [ itemId( 'subject', ID_1 ) ] );

		expect( wiki.subjects.get( ID_1 )?.label ).toBe( 'woman' );
	} );

	it( 'saves over a Schema the wiki has, on the revision it was read from', async () => {
		wiki.withSchemas( newSchema( { title: 'Person', description: 'Old' } ) );
		const updated = newSchema( { title: 'Person', description: 'New' } );

		await run( await planOn( wiki, bundleOf( [], [ updated ] ) ), [ itemId( 'schema', 'Person' ) ] );

		expect( wiki.schemas.get( 'Person' ) ).toEqual( schemaJson( updated ) );
	} );

	it.each( [
		[ 'layout', { layouts: new Map( [ [ 'Person card', { schema: 'Person', type: 'card' } ] ] ) } ],
		[ 'mapping', { mappings: new Map( [ [ 'Person card', { version: 2, schemas: {} } ] ] ) } ],
	] as const )( 'saves over a %s the wiki has, on the revision it was read from', async ( type, extra ) => {
		wiki.layouts.set( 'Person card', { schema: 'Person', type: 'infobox' } );
		wiki.mappings.set( 'Person card', { version: 1, schemas: {} } );

		const outcome = await run( await planOn( wiki, bundleOf( [], [], extra ) ), [ itemId( type, 'Person card' ) ] );

		expect( results( outcome ) ).toEqual( [ 'replaced Person card' ] );
	} );

	it( 'writes only the chosen items', async () => {
		const installPlan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, WOMAN ] ] ) );

		await run( installPlan, [ itemId( 'subject', ID_2 ) ] );

		expect( wiki.writes ).toEqual( [ `create subject:${ ID_2 }` ] );
	} );

	it( 'reports what it created, replaced and removed, and why a write failed, writing the rest', async () => {
		wiki.records = [ installed( [ [ ID_2, FEMALE ], [ ID_3, FEMALE ] ] ) ];
		wiki.withSubject( ID_2, FEMALE ).withSubject( ID_3, FEMALE );
		wiki.failingWrites.set( `subject:${ ID_1 }`, 'The page is protected' );

		const installPlan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, WOMAN ], [ 's1demo1aaaaaaa4', WOMAN ] ] ) );
		const outcome = await run( installPlan, [ ...defaultChoice( installPlan ), itemId( 'subject', ID_3 ) ] );

		expect( results( outcome ) ).toEqual( [
			`failed ${ ID_1 }: The page is protected`,
			`replaced ${ ID_2 }`,
			'created s1demo1aaaaaaa4',
			`removed ${ ID_3 }`,
		] );
	} );

	it( 'gives a Subject\'s page its ID when its title was taken since the preview', async () => {
		const installPlan = await planOn( wiki, bundleOf( [ [ ID_1, subjectEntry( { pageTitle: 'Female' } ) ] ] ) );
		wiki.takenPageTitles.add( 'Female' );

		await run( installPlan );

		expect( wiki.writes ).toEqual( [ `create subject:${ ID_1 } on ${ ID_1 }` ] );
	} );

	describe( 'a Subject installed again after its removal', () => {

		const UNNAMED = subjectEntry( { label: null } );

		async function removeAndInstallAgain( subjectFirst: boolean ): Promise<InstallOutcome> {
			wiki.subjectFirst = subjectFirst;
			await run( await planOn( wiki, bundleOf( [ [ ID_1, UNNAMED ] ] ), 'Vocabularies', subjectFirst ), undefined, subjectFirst );
			await run( await planOn( wiki, bundleOf( [] ), 'Vocabularies', subjectFirst ), [ itemId( 'subject', ID_1 ) ], subjectFirst );

			return run( await planOn( wiki, bundleOf( [ [ ID_1, UNNAMED ] ] ), 'Vocabularies', subjectFirst ), undefined, subjectFirst );
		}

		it( 'goes back on the page its removal left', async () => {
			expect( results( await removeAndInstallAgain( false ) ) ).toEqual( [ `created ${ ID_1 }` ] );
			expect( wiki.writes ).toEqual( [ `create subject:${ ID_1 }`, `delete subject:${ ID_1 }`, `create subject:${ ID_1 } on ${ ID_1 }` ] );
		} );

		it( 'goes back on the page its removal left on a subject-first wiki', async () => {
			expect( results( await removeAndInstallAgain( true ) ) ).toEqual( [ `created ${ ID_1 }` ] );
			expect( wiki.writes ).toEqual( [ `create subject:${ ID_1 }`, `delete subject:${ ID_1 }`, `create subject:${ ID_1 } on Subject:${ ID_1 }` ] );
		} );

	} );

	it( 'does not put a Subject on an empty page titled by its label', async () => {
		const installPlan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) );
		wiki.takenPageTitles.add( 'female' );
		wiki.emptyPageTitles.add( 'female' );

		await run( installPlan );

		expect( wiki.writes ).toEqual( [ `create subject:${ ID_1 } on ${ ID_1 }` ] );
	} );

	it( 'fails to create a Subject whose page title a page holds that no removal left', async () => {
		wiki.takenPageTitles.add( ID_1 );

		const outcome = await run( await planOn( wiki, bundleOf( [ [ ID_1, subjectEntry( { label: null } ) ] ] ) ) );

		expect( results( outcome ) ).toEqual( [ `failed ${ ID_1 }: A page named "${ ID_1 }" already exists` ] );
	} );

	it( 'keeps a Schema whose Subjects were not all removed', async () => {
		const gone = newSchema( { title: 'Gone' } );
		wiki.records = [ installed( [ [ ID_3, subjectEntry( { schema: 'Gone' } ) ] ], [ gone ] ) ];
		wiki.withSchemas( gone ).withSubject( ID_3, subjectEntry( { schema: 'Gone' } ) );

		const outcome = await run( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ), [ itemId( 'schema', 'Gone' ) ] );

		expect( results( outcome ) ).toEqual( [ 'failed Gone: neowiki-bundle-remove-blocked-used' ] );
		expect( wiki.schemas.has( 'Gone' ) ).toBe( true );
	} );

	describe( 'several bundles together', () => {

		const BIRTH = newSchema( { title: 'Birth', subjectsAreDependent: true } );
		const ADA = subjectEntry( { schema: 'Person', label: 'Ada', dependentSubjects: [ { id: ID_2, schema: 'Birth', statements: {} } ] } );

		function together(): Promise<InstallPlan[]> {
			return planAllOn( wiki, [
				bundleOf( [], [ BIRTH ], { metadata: { name: 'Model', version: '1', description: '' } } ),
				bundleOf( [ [ ID_1, ADA ] ], [], { metadata: { name: 'People', version: '1', description: '' } } ),
			] );
		}

		function runAll( plans: InstallPlan[], onProgress?: ( done: number, total: number ) => void ): Promise<InstallOutcome[]> {
			return runInstalls( plans.map( ( plan ) => ( {
				plan,
				chosen: defaultChoice( plan ),
				context: { repository: wiki, recordRepository: wiki, comment: 'Install', subjectFirst: false },
			} ) ), onProgress );
		}

		it( 'writes each bundle in turn, each with its own install record', async () => {
			await runAll( await together() );

			expect( wiki.writes ).toEqual( [ 'save schema:Birth', `create subject:${ ID_1 }` ] );
			expect( [ wiki.recordOf( 'Model' )?.items.length, wiki.recordOf( 'People' )?.items.length ] ).toEqual( [ 1, 1 ] );
		} );

		it( 'counts its progress over every bundle', async () => {
			const progress: [ number, number ][] = [];

			await runAll( await together(), ( done, total ) => progress.push( [ done, total ] ) );

			expect( progress[ progress.length - 1 ] ).toEqual( [ 2, 2 ] );
		} );

		it( 'finds what it wrote when planned again, so that running again resumes', async () => {
			wiki.failingWrites.set( `subject:${ ID_1 }`, 'The page is protected' );
			await runAll( await together() );
			wiki.failingWrites.clear();

			const plans = await together();

			expect( plans.map( ( plan ) => plan.items.map( ( item ) => `${ item.key } ${ item.status }` ) ) )
				.toEqual( [ [ 'Birth unchanged' ], [ `${ ID_1 } new` ] ] );
		} );

	} );

	describe( 'install record', () => {

		it( 'records the bundle with the file\'s version of each item it wrote', async () => {
			await run( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ) );

			expect( wiki.recordOf( 'Vocabularies' ) ).toMatchObject( {
				name: 'Vocabularies',
				version: '2',
				description: 'Controlled lists',
				source: 'https://example.org/vocabularies.json',
				items: [ { type: 'subject', key: ID_1, hash: hashOf( FEMALE ), label: 'female', schema: 'Gender Types' } ],
			} );
		} );

		it( 'keeps the URL a bundle was installed from when a file updates it', async () => {
			wiki.records = [ installed( [ [ ID_1, FEMALE ] ], [], { source: 'https://example.org/vocabularies.json' } ) ];

			await run( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ), 'Vocabularies', false, FILE_SOURCE ) );

			expect( wiki.recordOf( 'Vocabularies' )?.source ).toBe( 'https://example.org/vocabularies.json' );
		} );

		it( 'records the URL an update read the bundle from', async () => {
			wiki.records = [ installed( [ [ ID_1, FEMALE ] ], [], { source: 'https://old.example.org/vocabularies.json' } ) ];

			await run( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ), 'Vocabularies', false, 'https://example.org/vocabularies.json' ) );

			expect( wiki.recordOf( 'Vocabularies' )?.source ).toBe( 'https://example.org/vocabularies.json' );
		} );

		it( 'records a Schema it wrote whole, as the bundle has it', async () => {
			const genderTypes = newSchema( { title: 'Gender Types' } );

			await run( await planOn( wiki, bundleOf( [], [ genderTypes ] ) ) );

			expect( wiki.recordOf( 'Vocabularies' )?.items ).toEqual( [ { type: 'schema', key: 'Gender Types', item: schemaItem( schemaJson( genderTypes ) ) } ] );
		} );

		it( 'records what it left as it was with the file\'s version, so that it shows as changed here', async () => {
			wiki.withSubject( ID_1, WOMAN );

			await run( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ) );

			expect( recordedHashes() ).toEqual( { [ ID_1 ]: hashOf( FEMALE ) } );
		} );

		it( 'leaves out what it did not create', async () => {
			const installPlan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, WOMAN ] ] ) );

			await run( installPlan, [ itemId( 'subject', ID_2 ) ] );

			expect( Object.keys( recordedHashes() ) ).toEqual( [ ID_2 ] );
		} );

		it( 'records what was left unticked as declined', async () => {
			const installPlan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, WOMAN ] ] ) );

			await run( installPlan, [ itemId( 'subject', ID_1 ) ] );

			expect( wiki.recordOf( 'Vocabularies' )?.declined ).toEqual( [ { type: 'subject', key: ID_2 } ] );
		} );

		it( 'keeps a declined item declined while it stays unticked', async () => {
			wiki.records = [ installed( [], [], { declined: [ { type: 'subject', key: ID_2 } ] } ) ];

			await run( await planOn( wiki, bundleOf( [ [ ID_2, WOMAN ] ] ) ), [] );

			expect( wiki.recordOf( 'Vocabularies' ) ).toMatchObject( { items: [], declined: [ { type: 'subject', key: ID_2 } ] } );
		} );

		it( 'records a declined item that was ticked as installed', async () => {
			wiki.records = [ installed( [], [], { declined: [ { type: 'subject', key: ID_2 } ] } ) ];

			await run( await planOn( wiki, bundleOf( [ [ ID_2, WOMAN ] ] ) ), [ itemId( 'subject', ID_2 ) ] );

			expect( wiki.recordOf( 'Vocabularies' ) ).toMatchObject( { items: [ { key: ID_2 } ], declined: [] } );
		} );

		it( 'forgets a declined item the bundle no longer has', async () => {
			wiki.records = [ installed( [], [], { declined: [ { type: 'subject', key: ID_2 } ] } ) ];

			await run( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ) );

			expect( wiki.recordOf( 'Vocabularies' )?.declined ).toEqual( [] );
		} );

		it( 'declines neither an item whose write failed nor one in conflict', async () => {
			wiki.failingWrites.set( `subject:${ ID_1 }`, 'The page is protected' );
			wiki.withSubject( ID_2, subjectEntry( { schema: 'Person' } ) );

			await run( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, WOMAN ] ] ) ) );

			expect( wiki.recordOf( 'Vocabularies' )?.declined ).toEqual( [] );
		} );

		it( 'reports a refused Layout save as failed, and leaves the Layout out', async () => {
			wiki.failingWrites.set( 'layout:Gender card', 'The page is protected' );

			const outcome = await run( await planOn( wiki, bundleOf( [], [], {
				layouts: new Map( [ [ 'Gender card', { schema: 'Gender Types', type: 'infobox' } ] ] ),
			} ) ) );

			expect( results( outcome ) ).toEqual( [ 'failed Gender card: The page is protected' ] );
			expect( recordedHashes() ).toEqual( {} );
		} );

		it( 'keeps the installed version of an item whose update failed', async () => {
			wiki.records = [ installed( [ [ ID_1, FEMALE ] ] ) ];
			wiki.withSubject( ID_1, FEMALE );
			wiki.failingWrites.set( `subject:${ ID_1 }`, 'The page is protected' );

			await run( await planOn( wiki, bundleOf( [ [ ID_1, WOMAN ] ] ) ) );

			expect( recordedHashes() ).toEqual( { [ ID_1 ]: hashOf( FEMALE ) } );
		} );

		it( 'lets go of what the bundle no longer has, removed or not', async () => {
			wiki.records = [ installed( [ [ ID_2, FEMALE ], [ ID_3, FEMALE ] ] ) ];
			wiki.withSubject( ID_2, FEMALE ).withSubject( ID_3, FEMALE );

			const installPlan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) );
			await run( installPlan, [ itemId( 'subject', ID_1 ), itemId( 'subject', ID_2 ) ] );

			expect( Object.keys( recordedHashes() ) ).toEqual( [ ID_1 ] );
		} );

		it( 'lets go of what the bundle no longer has when its removal fails', async () => {
			wiki.records = [ installed( [ [ ID_2, FEMALE ] ] ) ];
			wiki.withSubject( ID_2, FEMALE );
			wiki.failingWrites.set( `subject:${ ID_2 }`, 'The page is protected' );

			await run( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ), [ itemId( 'subject', ID_1 ), itemId( 'subject', ID_2 ) ] );

			expect( Object.keys( recordedHashes() ) ).toEqual( [ ID_1 ] );
		} );

		it( 'leaves out an item in conflict that it had not recorded', async () => {
			wiki.withSubject( ID_1, subjectEntry( { schema: 'Person' } ) );

			await run( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, WOMAN ] ] ) ) );

			expect( Object.keys( recordedHashes() ) ).toEqual( [ ID_2 ] );
		} );

		it( 'keeps what this wiki deleted, with the file\'s version', async () => {
			wiki.records = [ installed( [ [ ID_1, FEMALE ] ] ) ];

			await run( await planOn( wiki, bundleOf( [ [ ID_1, WOMAN ] ] ) ) );

			expect( recordedHashes() ).toEqual( { [ ID_1 ]: hashOf( WOMAN ) } );
		} );

		it( 'reports a record it could not save', async () => {
			wiki.failingWrites.set( 'record', 'You do not have permission' );

			const outcome = await run( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ) );

			expect( outcome.record ).toEqual( { saved: false, reason: 'You do not have permission' } );
		} );

	} );

} );

describe( 'changesNothing', () => {

	const SOURCE = 'https://example.org/vocabularies.json';

	// The record installing the file of the given Subjects from SOURCE would save.
	function recordOf( subjects: [ string, SubjectEntry ][] ): ReturnType<typeof installed> {
		return installed( subjects, [], { version: VOCABULARIES.version, description: VOCABULARIES.description, source: SOURCE } );
	}

	beforeEach( () => {
		setupMwMock();
		wiki = new InMemoryDataModel();
		wiki.withSubject( ID_1, FEMALE );
		wiki.records = [ recordOf( [ [ ID_1, FEMALE ] ] ) ];
	} );

	it( 'holds for the installed version with nothing to write', async () => {
		expect( changesNothing( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ) ) ).toBe( true );
	} );

	it( 'does not hold for another version', async () => {
		wiki.records = [ { ...recordOf( [ [ ID_1, FEMALE ] ] ), version: '1' } ];

		expect( changesNothing( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ) ) ).toBe( false );
	} );

	it( 'does not hold for the installed version with something to write', async () => {
		expect( changesNothing( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, WOMAN ] ] ) ) ) ).toBe( false );
	} );

	it( 'does not hold when the record would take the URL of a bundle installed from a file', async () => {
		wiki.records = [ { ...recordOf( [ [ ID_1, FEMALE ] ] ), source: FILE_SOURCE } ];

		expect( changesNothing( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ) ) ).toBe( false );
	} );

	it( 'does not hold when the record keeps another version of an item than the file, which the wiki has', async () => {
		wiki.withSubject( ID_1, WOMAN );

		expect( changesNothing( await planOn( wiki, bundleOf( [ [ ID_1, WOMAN ] ] ) ) ) ).toBe( false );
	} );

	it( 'does not hold for an install', async () => {
		wiki.records = [];

		expect( changesNothing( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ) ) ).toBe( false );
	} );

} );

describe( 'nothingToRun', () => {

	beforeEach( () => {
		setupMwMock();
		wiki = new InMemoryDataModel();
		wiki.withSubject( ID_1, FEMALE );
		wiki.records = [ installed( [ [ ID_1, FEMALE ] ], [], {
			version: VOCABULARIES.version,
			description: VOCABULARIES.description,
			source: 'https://example.org/vocabularies.json',
		} ) ];
	} );

	function unchanged(): Promise<InstallPlan> {
		return planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) );
	}

	it( 'holds when no bundle would change', async () => {
		expect( nothingToRun( [ await unchanged() ] ) ).toBe( true );
	} );

	it( 'does not hold when another bundle would change', async () => {
		const other = await planOn( wiki, bundleOf( [ [ ID_2, WOMAN ] ], [], { metadata: { ...VOCABULARIES, name: 'Others' } } ), 'Others' );

		expect( nothingToRun( [ await unchanged(), other ] ) ).toBe( false );
	} );

	it( 'holds when a bundle would hold nothing, whatever the others do', async () => {
		const owned = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ], [], { metadata: { ...VOCABULARIES, name: 'Others' } } ), 'Others' );
		const other = await planOn( wiki, bundleOf( [ [ ID_2, WOMAN ] ], [], { metadata: { ...VOCABULARIES, name: 'More' } } ), 'More' );

		expect( nothingToRun( [ owned, other ] ) ).toBe( true );
	} );

} );
