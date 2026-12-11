import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { StoreStateLoader } from '@/persistence/StoreStateLoader';
import { StubSubjectRepository } from '@/domain/SubjectRepository';
import type { SubjectRepository, SubjectWithReferencedSubjects } from '@/domain/SubjectRepository';
import { InMemorySchemaRepository } from '@/application/SchemaRepository';
import type { SchemaRepository } from '@/application/SchemaRepository';
import { InMemoryLayoutLookup } from '@/application/LayoutLookup';
import type { LayoutLookup } from '@/application/LayoutLookup';
import { SubjectId } from '@/domain/SubjectId';
import { Subject } from '@/domain/Subject';
import { Layout } from '@/domain/Layout';
import { newSchema, newSubject } from '@/TestHelpers';
import { useSubjectStore } from '@/stores/SubjectStore';
import { useSchemaStore } from '@/stores/SchemaStore';
import { useLayoutStore } from '@/stores/LayoutStore';
import { RelationType } from '@/domain/propertyTypes/Relation';
import { Neo } from '@/Neo';

const mainId = new SubjectId( 's11111111111111' );
const referencedId1 = new SubjectId( 's22222222222222' );
const referencedId2 = new SubjectId( 's33333333333333' );

/**
 * Records how the loader reaches the repository so tests can assert that
 * referenced Subjects come from the single bundle rather than per-target fetches.
 */
class RecordingSubjectRepository extends StubSubjectRepository {

	public getSubjectCallCount = 0;

	public getSubjectWithReferencedSubjectsCallCount = 0;

	public constructor( private readonly bundle: SubjectWithReferencedSubjects ) {
		super( [ bundle.requestedSubject, ...bundle.referencedSubjects ] );
	}

	public override async getSubject( id: SubjectId ): Promise<Subject> {
		this.getSubjectCallCount++;
		return super.getSubject( id );
	}

	public override async getSubjectWithReferencedSubjects( _id: SubjectId ): Promise<SubjectWithReferencedSubjects> {
		this.getSubjectWithReferencedSubjectsCallCount++;
		return this.bundle;
	}

}

function newMainSubjectWithRelationsTo( ...targets: SubjectId[] ): Subject {
	return newSubject( {
		id: mainId,
		schemaName: 'Company',
		statements: Neo.getInstance().getSubjectDeserializer().deserializeStatements( {
			Products: {
				value: targets.map( ( target ) => ( { target: target.text } ) ),
				propertyType: RelationType.typeName,
			},
		} ),
	} );
}

class UnreachableSubjectRepository extends StubSubjectRepository {
	public override getSubjectWithReferencedSubjects(): Promise<SubjectWithReferencedSubjects> {
		return Promise.reject( new Error( 'Error fetching subject' ) );
	}
}

function newLoader( repository: SubjectRepository ): StoreStateLoader {
	return new StoreStateLoader(
		repository,
		new InMemorySchemaRepository( [
			newSchema( { title: 'Company' } ),
			newSchema( { title: 'Founding', subjectsAreDependent: true } ),
		] ),
		new InMemoryLayoutLookup( [] ),
	);
}

describe( 'StoreStateLoader', () => {

	beforeEach( () => {
		setActivePinia( createPinia() );
	} );

	it( 'stores the requested Subject and its referenced Subjects', async () => {
		const main = newMainSubjectWithRelationsTo( referencedId1, referencedId2 );
		const referenced1 = newSubject( { id: referencedId1, label: 'Product One', schemaName: 'Product' } );
		const referenced2 = newSubject( { id: referencedId2, label: 'Product Two', schemaName: 'Product' } );
		const repository = new RecordingSubjectRepository(
			{ requestedSubject: main, referencedSubjects: [ referenced1, referenced2 ], notFoundTargetIds: [] },
		);

		await newLoader( repository ).loadSubjectsAndSchemas( new Set( [ mainId.text ] ), new Set() );

		const subjectStore = useSubjectStore();
		expect( subjectStore.getSubject( mainId ) ).toEqual( main );
		expect( subjectStore.getSubject( referencedId1 ) ).toEqual( referenced1 );
		expect( subjectStore.getSubject( referencedId2 ) ).toEqual( referenced2 );
	} );

	it( 'loads referenced Subjects from the bundle without re-fetching them individually', async () => {
		const main = newMainSubjectWithRelationsTo( referencedId1, referencedId2 );
		const referenced1 = newSubject( { id: referencedId1, label: 'Product One', schemaName: 'Product' } );
		const referenced2 = newSubject( { id: referencedId2, label: 'Product Two', schemaName: 'Product' } );
		const repository = new RecordingSubjectRepository(
			{ requestedSubject: main, referencedSubjects: [ referenced1, referenced2 ], notFoundTargetIds: [] },
		);

		await newLoader( repository ).loadSubjectsAndSchemas( new Set( [ mainId.text ] ), new Set() );

		expect( repository.getSubjectWithReferencedSubjectsCallCount ).toBe( 1 );
		expect( repository.getSubjectCallCount ).toBe( 0 );
	} );

	it( 'records the targets the read reports not found, and no others', async () => {
		const repository = new RecordingSubjectRepository( {
			requestedSubject: newMainSubjectWithRelationsTo( referencedId1, referencedId2 ),
			referencedSubjects: [],
			notFoundTargetIds: [ referencedId1 ],
		} );

		await newLoader( repository ).loadSubjectsAndSchemas( new Set( [ mainId.text ] ), new Set() );

		const subjectStore = useSubjectStore();
		expect( [ referencedId1, referencedId2 ].filter( ( id ) => subjectStore.wasNotFound( id ) ) )
			.toEqual( [ referencedId1 ] );
	} );

	it( 'stores the schema of the requested Subject', async () => {
		const main = newMainSubjectWithRelationsTo( referencedId1 );
		const referenced1 = newSubject( { id: referencedId1, label: 'Product One', schemaName: 'Product' } );
		const repository = new RecordingSubjectRepository(
			{ requestedSubject: main, referencedSubjects: [ referenced1 ], notFoundTargetIds: [] },
		);

		await newLoader( repository ).loadSubjectsAndSchemas( new Set( [ mainId.text ] ), new Set() );

		expect( useSchemaStore().getSchema( 'Company' ) ).toEqual( newSchema( { title: 'Company' } ) );
	} );

	// Only a View with a Layout can show a Subject's Dependent Subjects, by naming their property.
	describe( 'the Dependent Subjects of a Subject', () => {

		const birthId = new SubjectId( 's44444444444444' );

		afterEach( () => {
			vi.restoreAllMocks();
		} );

		function birthOf( schemaName: string ): Subject {
			return newSubject( {
				id: birthId,
				label: null,
				displayNameIsGenerated: true,
				schemaName,
				hostSubject: {
					id: mainId.text,
					schemaName: 'Company',
					displayName: 'ACME Inc',
					displayNameIsGenerated: false,
					hostSubject: null,
				},
			} );
		}

		function newLoaderOfBirth(): StoreStateLoader {
			return newLoader( new RecordingSubjectRepository( {
				requestedSubject: newMainSubjectWithRelationsTo( birthId ),
				referencedSubjects: [ birthOf( 'Founding' ) ],
				notFoundTargetIds: [],
			} ) );
		}

		it( 'get their Schemas loaded along with the Subject\'s own where a View shows it with a Layout', async () => {
			await newLoaderOfBirth().loadSubjectsAndSchemas( new Set( [ mainId.text ] ), new Set( [ mainId.text ] ) );

			expect( useSchemaStore().schemas.has( 'Founding' ) ).toBe( true );
		} );

		it( 'get none of their Schemas loaded where no View shows it with a Layout', async () => {
			await newLoaderOfBirth().loadSubjectsAndSchemas( new Set( [ mainId.text ] ), new Set() );

			expect( useSchemaStore().schemas.has( 'Founding' ) ).toBe( false );
		} );

		// The Subject's own Schema lands last here, so a load giving up at the failed one would miss it.
		it( 'leave the Subject\'s own Schema stored when one of their Schemas does not load', async () => {
			vi.spyOn( console, 'warn' ).mockImplementation( () => undefined );
			const loader = new StoreStateLoader(
				new RecordingSubjectRepository( {
					requestedSubject: newMainSubjectWithRelationsTo( birthId ),
					referencedSubjects: [ birthOf( 'Ghost' ) ],
					notFoundTargetIds: [],
				} ),
				{
					getSchema: ( name: string ) => name === 'Company' ?
						new Promise( ( resolve ) => {
							setTimeout( () => resolve( newSchema( { title: 'Company' } ) ), 0 );
						} ) :
						Promise.reject( new Error( 'Unknown schema: ' + name ) ),
				} as unknown as SchemaRepository,
				new InMemoryLayoutLookup( [] ),
			);

			await loader.loadSubjectsAndSchemas( new Set( [ mainId.text ] ), new Set( [ mainId.text ] ) );

			expect( useSchemaStore().schemas.has( 'Company' ) ).toBe( true );
		} );

	} );

	it( 'discards layout write-backs that a mutation overtook', async () => {
		let resolveLayout!: ( layout: Layout ) => void;
		const pending = new Promise<Layout>( ( resolve ) => {
			resolveLayout = resolve;
		} );
		const loader = new StoreStateLoader(
			{} as unknown as SubjectRepository,
			{} as unknown as SchemaRepository,
			{ getLayout: () => pending } as unknown as LayoutLookup,
		);
		const layoutStore = useLayoutStore();

		const loading = loader.loadLayouts( new Set( [ 'CompanyInfo' ] ) );
		layoutStore.removeLayout( 'CompanyInfo' );
		resolveLayout( new Layout( 'CompanyInfo', 'Company', 'infobox', '', [], {} ) );
		await loading;

		expect( layoutStore.getLayout( 'CompanyInfo' ) ).toBeUndefined();
	} );

	it( 'discards subject and schema write-backs that mutations overtook', async () => {
		const subject = newSubject( { id: 's11111111111111' } );
		let resolveSubjects!: ( value: unknown ) => void;
		const pending = new Promise( ( resolve ) => {
			resolveSubjects = resolve;
		} );
		const loader = new StoreStateLoader(
			{ getSubjectWithReferencedSubjects: () => pending } as unknown as SubjectRepository,
			{ getSchema: vi.fn().mockResolvedValue( newSchema() ) } as unknown as SchemaRepository,
			{} as unknown as LayoutLookup,
		);
		const subjectStore = useSubjectStore();
		const schemaStore = useSchemaStore();

		const loading = loader.loadSubjectsAndSchemas( new Set( [ 's11111111111111' ] ), new Set() );
		subjectStore.mutationEpoch++; // Stands in for any acknowledged subject mutation — SubjectStore has no repo-free mutating action.
		schemaStore.removeSchema( subject.getSchemaName() );
		resolveSubjects( { requestedSubject: subject, referencedSubjects: [], notFoundTargetIds: [] } );
		await loading;

		expect( subjectStore.subjects.has( 's11111111111111' ) ).toBe( false );
		expect( () => schemaStore.getSchema( subject.getSchemaName() ) ).toThrow();
	} );

	// The REST read answers for a Subject the viewer may not read exactly as it does for one that
	// does not exist, which is what the repository here does for an id it does not hold. A request
	// that fails outright reaches the loader the same way.
	describe( 'a Subject that does not load', () => {

		const unloadableId = new SubjectId( 's44444444444444' );
		const readable = newSubject( { id: mainId, schemaName: 'Company' } );
		let warn: ReturnType<typeof vi.spyOn>;

		beforeEach( () => {
			warn = vi.spyOn( console, 'warn' ).mockImplementation( () => undefined );
		} );

		afterEach( () => {
			warn.mockRestore();
		} );

		function loadReadableAndUnloadable(): Promise<Set<string>> {
			return newLoader( new StubSubjectRepository( [ readable ] ) )
				.loadSubjectsAndSchemas( new Set( [ mainId.text, unloadableId.text ] ), new Set() );
		}

		function expectSkipLogged( subjectId: SubjectId ): void {
			expect( warn ).toHaveBeenCalledWith( expect.stringContaining( subjectId.text ), expect.any( Error ) );
		}

		it( 'stores the Subjects that did load', async () => {
			await loadReadableAndUnloadable();

			const subjectStore = useSubjectStore();
			expect( subjectStore.getSubject( mainId ) ).toEqual( readable );
			expect( subjectStore.subjects.has( unloadableId.text ) ).toBe( false );
		} );

		it( 'logs the id it skipped and the reason', async () => {
			await loadReadableAndUnloadable();

			expectSkipLogged( unloadableId );
		} );

		// A request that fails outright, the wiki unreachable or answering 500, is skipped like a denial.
		it( 'stores nothing for a Subject whose request fails', async () => {
			await newLoader( new UnreachableSubjectRepository( [ readable ] ) )
				.loadSubjectsAndSchemas( new Set( [ mainId.text ] ), new Set() );

			expect( useSubjectStore().subjects.has( mainId.text ) ).toBe( false );
			expectSkipLogged( mainId );
		} );

		// Here the Subject read is the one that succeeds and its Schema read the one that fails.
		it( 'logs a Subject whose Schema does not load', async () => {
			const schemalessId = new SubjectId( 's55555555555555' );

			await newLoader( new StubSubjectRepository( [ newSubject( { id: schemalessId, schemaName: 'Ghost' } ) ] ) )
				.loadSubjectsAndSchemas( new Set( [ schemalessId.text ] ), new Set() );

			expectSkipLogged( schemalessId );
		} );

		it( 'resolves to the ids whose Subject and Schema both loaded', async () => {
			const schemalessId = new SubjectId( 's55555555555555' );
			const loader = newLoader( new StubSubjectRepository( [
				readable,
				newSubject( { id: schemalessId, schemaName: 'Ghost' } ),
			] ) );

			const loaded = await loader.loadSubjectsAndSchemas(
				new Set( [ unloadableId.text, mainId.text, schemalessId.text ] ),
				new Set(),
			);

			expect( loaded ).toEqual( new Set( [ mainId.text ] ) );
		} );

	} );

} );
