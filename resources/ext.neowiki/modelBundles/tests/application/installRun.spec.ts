import { beforeEach, describe, expect, it } from 'vitest';
import { defaultChoice, type InstallPlan } from '../../src/application/installPlan';
import { changesNothing, nothingToRun, runInstall, runInstalls, type InstallOutcome } from '../../src/application/installRun';
import { itemHash, schemaItem, subjectItem } from '../../src/application/canonical';
import { FILE_SOURCE, recordedHash } from '../../src/application/InstallRecord';
import { itemId, type SubjectEntry } from '../../src/application/ModelBundle';
import { newSchema } from '@/TestHelpers';
import { setupMwMock } from '../../../tests/VueTestHelpers';
import { InMemoryDataModel } from './InMemoryDataModel';
import { bundleOf, found, installed, planAllOn, planOn, schemaJson, subjectEntry, uninstallPlanOn, VOCABULARIES } from './builders';

const ID_1 = 's1demo1aaaaaaa1';
const ID_2 = 's1demo1aaaaaaa2';
const ID_3 = 's1demo1aaaaaaa3';
const ID_4 = 's1demo1aaaaaaa4';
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

	it( 'keeps, as this wiki\'s own, a Schema whose Subjects were not all removed', async () => {
		const gone = newSchema( { title: 'Gone' } );
		wiki.records = [ installed( [ [ ID_3, subjectEntry( { schema: 'Gone' } ) ] ], [ gone ] ) ];
		wiki.withSchemas( gone ).withSubject( ID_3, subjectEntry( { schema: 'Gone' } ) );

		const outcome = await run( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ), [ itemId( 'schema', 'Gone' ) ] );

		expect( results( outcome ) ).toEqual( [ 'kept Gone: neowiki-bundle-remove-blocked-used' ] );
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

			expect( wiki.recordOf( 'Vocabularies' )?.items ).toEqual( [
				{ type: 'schema', key: 'Gender Types', item: schemaItem( schemaJson( genderTypes ) ), created: true },
			] );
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

		describe( 'what the bundle created', () => {

			function createdMarks(): Record<string, boolean> {
				return Object.fromEntries( ( wiki.recordOf( 'Vocabularies' )?.items ?? [] ).map( ( item ) => [ item.key, item.created ] ) );
			}

			it( 'marks what it created as created by the bundle', async () => {
				await run( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ) );

				expect( createdMarks() ).toEqual( { [ ID_1 ]: true } );
			} );

			it( 'does not mark what the wiki had, replaced or left as it was', async () => {
				wiki.withSubject( ID_1, WOMAN ).withSubject( ID_2, FEMALE ).withSubject( ID_3, WOMAN );
				const installPlan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, FEMALE ], [ ID_3, FEMALE ] ] ) );

				await run( installPlan, [ itemId( 'subject', ID_1 ) ] );

				expect( createdMarks() ).toEqual( { [ ID_1 ]: false, [ ID_2 ]: false, [ ID_3 ]: false } );
			} );

			it( 'keeps the mark of an item an update replaces', async () => {
				wiki.records = [ found( installed( [ [ ID_1, FEMALE ], [ ID_2, FEMALE ] ] ), ID_2 ) ];
				wiki.withSubject( ID_1, FEMALE ).withSubject( ID_2, FEMALE );

				await run( await planOn( wiki, bundleOf( [ [ ID_1, WOMAN ], [ ID_2, WOMAN ] ] ) ) );

				expect( createdMarks() ).toEqual( { [ ID_1 ]: true, [ ID_2 ]: false } );
			} );

			it( 'marks an item the wiki deleted that an update puts back', async () => {
				wiki.records = [ found( installed( [ [ ID_1, FEMALE ] ] ), ID_1 ) ];

				await run( await planOn( wiki, bundleOf( [ [ ID_1, WOMAN ] ] ) ), [ itemId( 'subject', ID_1 ) ] );

				expect( createdMarks() ).toEqual( { [ ID_1 ]: true } );
			} );

		} );

		it( 'reports a record it could not save', async () => {
			wiki.failingWrites.set( 'record', 'You do not have permission' );

			const outcome = await run( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ) );

			expect( outcome.record ).toEqual( { saved: false, reason: 'You do not have permission' } );
		} );

	} );

	describe( 'uninstalling', () => {

		const GENDER_TYPES = newSchema( { title: 'Gender Types' } );

		beforeEach( async () => {
			await run( await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, WOMAN ] ], [ GENDER_TYPES ] ) ) );
			wiki.writes.length = 0;
		} );

		it( 'removes what it chose, Subjects before their Schema, with the pages it leaves empty', async () => {
			await run( await uninstallPlanOn( wiki ) );

			expect( wiki.writes ).toEqual( [
				`delete subject:${ ID_1 } with its page`,
				`delete subject:${ ID_2 } with its page`,
				'delete schema:Gender Types',
			] );
		} );

		it( 'keeps a Subject that a Subject left unticked points at, saying why', async () => {
			wiki.referencingSubjects.set( ID_2, [ ID_1 ] );

			const outcome = await run( await uninstallPlanOn( wiki ), [ itemId( 'subject', ID_2 ) ] );

			expect( [ results( outcome ), wiki.subjects.has( ID_2 ) ] ).toEqual( [ [ `kept ${ ID_2 }: neowiki-bundle-remove-blocked-referenced` ], true ] );
		} );

		it( 'keeps a Schema that a Schema left unticked points at, saying why', async () => {
			const museum = { description: '', propertyDefinitions: { Place: { type: 'relation', targetSchemas: [ 'City' ] } } };
			const record = installed( [], [ newSchema( { title: 'City' } ) ] );
			wiki.records = [ { ...record, items: [ ...record.items, { type: 'schema', key: 'Museum', item: museum, created: true } ] } ];
			wiki.withSchemas( newSchema( { title: 'City' } ) );
			wiki.schemas.set( 'Museum', museum );

			const outcome = await run( await uninstallPlanOn( wiki ), [ itemId( 'schema', 'City' ) ] );

			expect( [ results( outcome ), wiki.schemas.has( 'City' ) ] ).toEqual( [ [ 'kept City: neowiki-bundle-remove-blocked-pointed-at' ], true ] );
		} );

		it( 'keeps a Schema that a Schema kept for a Subject left unticked points at', async () => {
			const museum = { description: '', propertyDefinitions: { Place: { type: 'relation', targetSchemas: [ 'City' ] } } };
			const record = installed( [ [ ID_3, subjectEntry( { schema: 'Museum', label: 'Louvre' } ) ] ], [ newSchema( { title: 'City' } ) ] );
			wiki.records = [ { ...record, items: [ ...record.items, { type: 'schema', key: 'Museum', item: museum, created: true } ] } ];
			wiki.withSchemas( newSchema( { title: 'City' } ) ).withSubject( ID_3, subjectEntry( { schema: 'Museum', label: 'Louvre (edited)' } ) );
			wiki.schemas.set( 'Museum', museum );

			await run( await uninstallPlanOn( wiki ) );

			expect( [ wiki.schemas.has( 'Museum' ), wiki.schemas.has( 'City' ) ] ).toEqual( [ true, true ] );
		} );

		it( 'keeps a Schema that the Schema of a Dependent Subject left unticked points at', async () => {
			const birth = { description: '', propertyDefinitions: { Place: { type: 'relation', targetSchemas: [ 'City' ] } } };
			const ada = subjectEntry( { schema: 'Person', label: 'Ada', dependentSubjects: [ { id: ID_4, schema: 'Birth', statements: {} } ] } );
			const record = installed( [ [ ID_3, ada ] ], [ newSchema( { title: 'City' } ) ] );
			wiki.records = [ { ...record, items: [ ...record.items, { type: 'schema', key: 'Birth', item: birth, created: true } ] } ];
			wiki.withSchemas( newSchema( { title: 'City' } ) ).withSubject( ID_3, ada );
			wiki.schemas.set( 'Birth', birth );

			await run( await uninstallPlanOn( wiki ), [ itemId( 'schema', 'Birth' ), itemId( 'schema', 'City' ) ] );

			expect( [ wiki.schemas.has( 'Birth' ), wiki.schemas.has( 'City' ) ] ).toEqual( [ true, true ] );
		} );

		it( 'keeps a Schema that a Schema kept for a Subject it failed to remove points at', async () => {
			const museum = { description: '', propertyDefinitions: { Place: { type: 'relation', targetSchemas: [ 'City' ] } } };
			const louvre = subjectEntry( { schema: 'Museum', label: 'Louvre' } );
			const record = installed( [ [ ID_3, louvre ] ], [ newSchema( { title: 'City' } ) ] );
			wiki.records = [ { ...record, items: [ ...record.items, { type: 'schema', key: 'Museum', item: museum, created: true } ] } ];
			wiki.withSchemas( newSchema( { title: 'City' } ) ).withSubject( ID_3, louvre );
			wiki.schemas.set( 'Museum', museum );
			wiki.failingWrites.set( `subject:${ ID_3 }`, 'The page is protected' );

			await run( await uninstallPlanOn( wiki ) );

			expect( [ wiki.schemas.has( 'Museum' ), wiki.schemas.has( 'City' ) ] ).toEqual( [ true, true ] );
		} );

		it( 'keeps a Subject that a Subject it failed to remove points at, saying why', async () => {
			wiki.referencingSubjects.set( ID_1, [ ID_2 ] );
			wiki.failingWrites.set( `subject:${ ID_2 }`, 'The page is protected' );

			const outcome = await run( await uninstallPlanOn( wiki ) );

			expect( results( outcome ) ).toContain( `kept ${ ID_1 }: neowiki-bundle-remove-blocked-referenced` );
			expect( wiki.subjects.has( ID_1 ) ).toBe( true );
		} );

		it( 'counts in its progress only the steps it runs', async () => {
			wiki.referencingSubjects.set( ID_2, [ ID_1 ] );
			const progress: number[][] = [];

			await runInstalls( [ {
				plan: await uninstallPlanOn( wiki ),
				chosen: new Set( [ itemId( 'subject', ID_2 ) ] ),
				context: { repository: wiki, recordRepository: wiki, comment: 'Uninstall', subjectFirst: false },
			} ], ( done, total ) => progress.push( [ done, total ] ) );

			expect( progress ).toEqual( [ [ 0, 0 ] ] );
		} );

		it( 'removes a Subject with the Subjects that point at it', async () => {
			wiki.referencingSubjects.set( ID_2, [ ID_1 ] );

			await run( await uninstallPlanOn( wiki ), [ itemId( 'subject', ID_1 ), itemId( 'subject', ID_2 ) ] );

			expect( wiki.writes ).toEqual( [ `delete subject:${ ID_1 } with its page`, `delete subject:${ ID_2 } with its page` ] );
		} );

		it( 'deletes the install record once it removed what it chose', async () => {
			await run( await uninstallPlanOn( wiki ), [ itemId( 'subject', ID_1 ) ] );

			expect( wiki.recordOf( 'Vocabularies' ) ).toBeUndefined();
		} );

		it( 'keeps in the install record what it failed to remove, so that uninstalling again tries it again', async () => {
			wiki.failingWrites.set( `subject:${ ID_2 }`, 'The page is protected' );

			const outcome = await run( await uninstallPlanOn( wiki ) );

			expect( results( outcome ) ).toEqual( [ `removed ${ ID_1 }`, `failed ${ ID_2 }: The page is protected`, 'kept Gender Types: neowiki-bundle-remove-blocked-used' ] );
			expect( wiki.recordOf( 'Vocabularies' )?.items.map( ( item ) => item.key ) ).toEqual( [ ID_2 ] );
		} );

		it( 'deletes the install record when a Schema stays for the Subjects this wiki keeps', async () => {
			await run( await uninstallPlanOn( wiki ), [ itemId( 'subject', ID_1 ), itemId( 'schema', 'Gender Types' ) ] );

			expect( [ wiki.schemas.has( 'Gender Types' ), wiki.recordOf( 'Vocabularies' ) ] ).toEqual( [ true, undefined ] );
		} );

		it( 'reports an install record it could not delete', async () => {
			wiki.failingWrites.set( 'record', 'You do not have permission' );

			const outcome = await run( await uninstallPlanOn( wiki ) );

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

	it( 'does not hold for an uninstall that removes nothing, as the install record goes', async () => {
		wiki.records = [ installed( [] ) ];

		expect( changesNothing( await uninstallPlanOn( wiki ) ) ).toBe( false );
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
