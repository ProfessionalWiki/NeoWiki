import { describe, expect, it, vi } from 'vitest';
import { RestSubjectRepository } from '@/persistence/RestSubjectRepository';
import { SubjectId } from '@/domain/SubjectId';
import { PageIdentifiers } from '@/domain/PageIdentifiers';
import { StatementList } from '@/domain/StatementList';
import { Statement } from '@/domain/Statement';
import { PropertyName } from '@/domain/PropertyDefinition';
import { newStringValue } from '@/domain/Value';
import { TextType } from '@/domain/propertyTypes/Text';
import { RelationType } from '@/domain/propertyTypes/Relation';
import { InMemoryHttpClient } from '@/infrastructure/HttpClient/InMemoryHttpClient';
import { UrlType } from '@/domain/propertyTypes/Url';
import { NeoWikiExtension } from '@/NeoWikiExtension';
import { Subject } from '@/domain/Subject.ts';
import { dependentSubjectsOf } from '@/domain/SubjectEdit.ts';
import { ValidationFailedError } from '@/persistence/ValidationFailedError';
import { SubjectIdInUseError } from '@/persistence/SubjectIdInUseError';
import { EditConflictError } from '@/persistence/EditConflictError';
import { SubjectNotFoundError } from '@/persistence/SubjectNotFoundError';
import { PageTitleTakenError } from '@/persistence/PageTitleTakenError';
import { InvalidPageTitleError } from '@/persistence/InvalidPageTitleError';
import { SchemaDeserializer } from '@/persistence/SchemaDeserializer';

function newRepository( apiUrl: string, httpClient: InMemoryHttpClient ): RestSubjectRepository {
	return new RestSubjectRepository(
		apiUrl,
		httpClient,
		NeoWikiExtension.getInstance().getSubjectDeserializer(),
		new SchemaDeserializer(),
	);
}

const subjectResponse = {
	id: 's33333333333333',
	label: 'John Doe',
	displayName: 'John Doe',
	displayNameIsGenerated: false,
	schema: 'Employee',
	pageId: 42,
	pageTitle: 'John Doe (Employee)',
	statements: {
		label: {
			value: 'John Doe',
			propertyType: TextType.typeName,
		},
		WorkUrl: {
			value: 'https://pro.wiki',
			propertyType: UrlType.typeName,
		},
	},
};

const mockResponse = {
	requestedId: 's33333333333333',
	subjects: {
		s33333333333333: subjectResponse,
	},
};

// The Subject write endpoints answer with the Subject as persisted plus the Schema it
// instantiates, in the same shape the read endpoints use.
function writeResponseJson( overrides: Record<string, unknown> = {} ): Record<string, unknown> {
	return {
		status: 'updated',
		subject: {
			id: 's33333333333333',
			label: 'John Doe',
			displayName: 'John Doe',
			schema: 'Employee',
			pageId: 42,
			pageTitle: 'Employees',
			pageNamespaceId: 0,
			statements: {},
		},
		...overrides,
	};
}

const birth = new Subject(
	new SubjectId( 's1birthAAAAAAA1' ),
	null,
	'Birth',
	true,
	'Birth',
	new StatementList( [ new Statement( new PropertyName( 'Date' ), TextType.typeName, newStringValue( '1881' ) ) ] ),
	new PageIdentifiers( 42, 'Employees' ), null, undefined, null );
const birthField = [ {
	id: 's1birthAAAAAAA1',
	schema: 'Birth',
	statements: { Date: { value: [ '1881' ], propertyType: 'text' } },
} ];

describe( 'RestSubjectRepository', () => {

	describe( 'getSubject', () => {

		it( 'throws error when the API call fails', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111?expand=page|relations':
					new Response( JSON.stringify( { httpCode: 404, httpReason: 'Not Found' } ), { status: 404 } ),
			} );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			try {
				await repository.getSubject( new SubjectId( 's11111111111111' ) );
			} catch ( error ) {
				expect( error ).toEqual( new Error( 'Error fetching subject' ) );
			}
		} );

		it( 'returns existing subject', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111?expand=page|relations':
					new Response( JSON.stringify( mockResponse ), { status: 200 } ),
			} );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			const subject = await repository.getSubject( new SubjectId( 's11111111111111' ) );

			expect( subject ).toEqual( new Subject(
				new SubjectId( subjectResponse.id ),
				subjectResponse.label,
				subjectResponse.displayName,
				false,
				subjectResponse.schema,
				new StatementList( [
					new Statement( new PropertyName( 'label' ), 'text', newStringValue( 'John Doe' ) ),
					new Statement( new PropertyName( 'WorkUrl' ), 'url', newStringValue( 'https://pro.wiki' ) ),
				] ),
				new PageIdentifiers( subjectResponse.pageId, subjectResponse.pageTitle ),
				null,
				undefined,
				null,
			) );
			expect( subject.getLabel() ).toEqual( 'John Doe' );
		} );

		// A Subject the wiki has none of, and one on a page the reader may not read, both answer 200
		// with no Subject in the body. The caller may not tell them apart (#1046), so there is one error.
		it( 'reports a Subject the response carries none of as not found', async () => {
			const ID = 's22222222222222';
			const url = `https://example.com/rest.php/neowiki/v0/subject/${ ID }?expand=page|relations`;
			const inMemoryHttpClient = new InMemoryHttpClient( {
				[ url ]: new Response( JSON.stringify( { subject: null } ), { status: 200 } ),
			} );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			const error = await repository.getSubject( new SubjectId( ID ) ).catch( ( rejection ) => rejection );

			expect( error ).toBeInstanceOf( SubjectNotFoundError );
			expect( error.subjectId ).toBe( ID );
		} );

	} );

	describe( 'which revision a by-id read asks for', () => {

		const subjectId = new SubjectId( 's33333333333333' );

		function subjectUrl( extraQuery: string = '' ): string {
			return 'https://example.com/rest.php/neowiki/v0/subject/s33333333333333?expand=page|relations' + extraQuery;
		}

		function editingUrl(): string {
			return 'https://example.com/rest.php/neowiki/v0/subject/s33333333333333?expand=page&latest=1';
		}

		function newHttpClient( url: string ): InMemoryHttpClient {
			return new InMemoryHttpClient( {
				[ url ]: new Response( JSON.stringify( mockResponse ), { status: 200 } ),
			} );
		}

		it( 'asks for the published Subject when reading for display', async () => {
			const httpClient = newHttpClient( subjectUrl() );
			const get = vi.spyOn( httpClient, 'get' );

			await newRepository( 'https://example.com/rest.php', httpClient ).getSubject( subjectId );

			expect( get ).toHaveBeenCalledWith( subjectUrl() );
		} );

		it( 'asks for the current revision, and no relations, when reading for editing', async () => {
			const httpClient = newHttpClient( editingUrl() );
			const get = vi.spyOn( httpClient, 'get' );

			await newRepository( 'https://example.com/rest.php', httpClient ).getSubjectForEditing( subjectId );

			expect( get ).toHaveBeenCalledWith( editingUrl() );
		} );

		it( 'asks for the published Subject when reading a Subject with its referenced Subjects', async () => {
			const httpClient = newHttpClient( subjectUrl() );
			const get = vi.spyOn( httpClient, 'get' );

			await newRepository( 'https://example.com/rest.php', httpClient )
				.getSubjectWithReferencedSubjects( subjectId );

			expect( get ).toHaveBeenCalledWith( subjectUrl() );
		} );

		it( 'asks for the revision it was built for when reading for display', async () => {
			const httpClient = newHttpClient( subjectUrl( '&revisionId=7' ) );
			const get = vi.spyOn( httpClient, 'get' );

			await newRepositoryForRevision( httpClient, 7 ).getSubject( subjectId );

			expect( get ).toHaveBeenCalledWith( subjectUrl( '&revisionId=7' ) );
		} );

		it( 'asks for the current revision when reading for editing, pinned revision or not', async () => {
			const httpClient = newHttpClient( editingUrl() );
			const get = vi.spyOn( httpClient, 'get' );

			await newRepositoryForRevision( httpClient, 7 ).getSubjectForEditing( subjectId );

			expect( get ).toHaveBeenCalledWith( editingUrl() );
		} );

		it( 'carries the revision the read names, which an edit is based on', async () => {
			const subject = await newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				[ editingUrl() ]: new Response( JSON.stringify( { ...mockResponse, revisionId: 41 } ), { status: 200 } ),
			} ) ).getSubjectForEditing( subjectId );

			expect( subject.getRevisionId() ).toBe( 41 );
		} );

		function newRepositoryForRevision( httpClient: InMemoryHttpClient, revisionId: number ): RestSubjectRepository {
			return new RestSubjectRepository(
				'https://example.com/rest.php',
				httpClient,
				NeoWikiExtension.getInstance().getSubjectDeserializer(),
				new SchemaDeserializer(),
				revisionId,
			);
		}

	} );

	describe( 'getSubjectWithReferencedSubjects', () => {

		const requestedId = 's11111111111111';
		const referencedId1 = 's22222222222222';
		const referencedId2 = 's33333333333333';

		const bundleResponse = {
			requestedId: requestedId,
			subjects: {
				[ referencedId1 ]: {
					id: referencedId1,
					label: 'Product One',
					displayName: 'Product One',
					schema: 'Product',
					pageId: 2,
					pageTitle: 'Product One',
					statements: {},
				},
				[ requestedId ]: {
					id: requestedId,
					label: 'Main',
					displayName: 'Main',
					schema: 'Company',
					pageId: 1,
					pageTitle: 'Main',
					statements: {
						Products: {
							value: [ { target: referencedId1 }, { target: referencedId2 } ],
							propertyType: RelationType.typeName,
						},
					},
				},
				[ referencedId2 ]: {
					id: referencedId2,
					label: 'Product Two',
					displayName: 'Product Two',
					schema: 'Product',
					pageId: 3,
					pageTitle: 'Product Two',
					statements: {},
				},
			},
		};

		function repositoryReturning( response: object ): RestSubjectRepository {
			return newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				[ `https://example.com/rest.php/neowiki/v0/subject/${ requestedId }?expand=page|relations` ]:
					new Response( JSON.stringify( response ), { status: 200 } ),
			} ) );
		}

		function repositoryPinnedToRevisionReturning( response: object ): RestSubjectRepository {
			return new RestSubjectRepository(
				'https://example.com/rest.php',
				new InMemoryHttpClient( {
					[ `https://example.com/rest.php/neowiki/v0/subject/${ requestedId }?expand=page|relations&revisionId=7` ]:
						new Response( JSON.stringify( response ), { status: 200 } ),
				} ),
				NeoWikiExtension.getInstance().getSubjectDeserializer(),
				new SchemaDeserializer(),
				7,
			);
		}

		function bundleWithout( absentId: string ): object {
			return {
				requestedId: requestedId,
				subjects: Object.fromEntries( Object.entries( bundleResponse.subjects ).filter( ( [ id ] ) => id !== absentId ) ),
			};
		}

		it( 'reports a target the response holds no Subject for as not found', async () => {
			const repository = repositoryReturning( bundleWithout( referencedId1 ) );

			const { notFoundTargetIds } = await repository.getSubjectWithReferencedSubjects( new SubjectId( requestedId ) );

			expect( notFoundTargetIds ).toEqual( [ new SubjectId( referencedId1 ) ] );
		} );

		// A read of an earlier revision leaves out the targets created since, which exist all the same.
		it( 'reports no target as not found for a read pinned to a revision', async () => {
			const repository = repositoryPinnedToRevisionReturning( bundleWithout( referencedId1 ) );

			const { notFoundTargetIds } = await repository.getSubjectWithReferencedSubjects( new SubjectId( requestedId ) );

			expect( notFoundTargetIds ).toEqual( [] );
		} );

		it( 'does not report a target the response holds as not found where it fails to deserialize', async () => {
			const repository = repositoryReturning( {
				requestedId: requestedId,
				subjects: {
					[ referencedId1 ]: undeserializableSubject( referencedId1 ),
					[ requestedId ]: bundleResponse.subjects[ requestedId ],
					[ referencedId2 ]: bundleResponse.subjects[ referencedId2 ],
				},
			} );

			const { notFoundTargetIds } = await repository.getSubjectWithReferencedSubjects( new SubjectId( requestedId ) );

			expect( notFoundTargetIds ).toEqual( [] );
		} );

		// The read looks up the targets of the Subject asked for, not those of its targets.
		it( 'does not report a target of a referenced Subject as not found', async () => {
			const repository = repositoryReturning( {
				requestedId: requestedId,
				subjects: {
					...bundleResponse.subjects,
					[ referencedId1 ]: {
						...bundleResponse.subjects[ referencedId1 ],
						statements: {
							Parts: { value: [ { target: 's44444444444444' } ], propertyType: RelationType.typeName },
						},
					},
				},
			} );

			const { notFoundTargetIds } = await repository.getSubjectWithReferencedSubjects( new SubjectId( requestedId ) );

			expect( notFoundTargetIds ).toEqual( [] );
		} );

		it( 'returns the requested Subject together with every bundled referenced Subject', async () => {
			const repository = repositoryReturning( bundleResponse );

			const { requestedSubject, referencedSubjects } =
				await repository.getSubjectWithReferencedSubjects( new SubjectId( requestedId ) );

			expect( requestedSubject.getLabel() ).toBe( 'Main' );
			expect( referencedSubjects.map( ( subject ) => subject.getLabel() ) ).toEqual(
				[ 'Product One', 'Product Two' ],
			);
		} );

		it( 'deserializes referenced Subjects with their page context', async () => {
			const repository = repositoryReturning( bundleResponse );

			const { referencedSubjects } =
				await repository.getSubjectWithReferencedSubjects( new SubjectId( requestedId ) );

			expect( referencedSubjects[ 0 ].getPageIdentifiers().getPageName() ).toBe( 'Product One' );
		} );

		it( 'issues a single request for the whole bundle', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				[ `https://example.com/rest.php/neowiki/v0/subject/${ requestedId }?expand=page|relations` ]:
					new Response( JSON.stringify( bundleResponse ), { status: 200 } ),
			} );
			const getSpy = vi.spyOn( inMemoryHttpClient, 'get' );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			await repository.getSubjectWithReferencedSubjects( new SubjectId( requestedId ) );

			expect( getSpy ).toHaveBeenCalledOnce();
		} );

		it( 'throws when the requested Subject is missing from the response', async () => {
			const repository = repositoryReturning( {} );

			await expect( repository.getSubjectWithReferencedSubjects( new SubjectId( requestedId ) ) )
				.rejects.toThrow( SubjectNotFoundError );
		} );

		// A bundle that names a requested id it does not carry would otherwise be deserialized as
		// undefined, which reads as a malformed Subject rather than as one the wiki does not serve.
		it( 'throws when the response carries Subjects but not the requested one', async () => {
			const repository = repositoryReturning( {
				requestedId: requestedId,
				subjects: { [ referencedId1 ]: bundleResponse.subjects[ referencedId1 ] },
			} );

			await expect( repository.getSubjectWithReferencedSubjects( new SubjectId( requestedId ) ) )
				.rejects.toThrow( SubjectNotFoundError );
		} );

		function subjectWithUnregisteredPropertyType( id: string ): object {
			return {
				id: id,
				label: 'Broken',
				displayName: 'Broken',
				schema: 'Product',
				pageId: 4,
				pageTitle: 'Broken',
				statements: {
					Mystery: {
						value: 'x',
						propertyType: 'unregistered-property-type',
					},
				},
			};
		}

		function undeserializableSubject( id: string ): object {
			return {
				id: id,
				label: 'Broken',
				displayName: 'Broken',
				schema: 'Product',
				pageId: 4,
				pageTitle: 'Broken',
				statements: {
					// Missing the required `propertyType`, so the statement cannot be deserialized.
					Mystery: {
						value: 'x',
					},
				},
			};
		}

		it( 'includes referenced Subjects that use an unregistered property type instead of skipping them', async () => {
			const repository = repositoryReturning( {
				requestedId: requestedId,
				subjects: {
					[ referencedId1 ]: subjectWithUnregisteredPropertyType( referencedId1 ),
					[ requestedId ]: bundleResponse.subjects[ requestedId ],
					[ referencedId2 ]: bundleResponse.subjects[ referencedId2 ],
				},
			} );

			const { referencedSubjects } =
				await repository.getSubjectWithReferencedSubjects( new SubjectId( requestedId ) );

			expect( referencedSubjects.map( ( subject ) => subject.getId().text ) )
				.toEqual( [ referencedId1, referencedId2 ] );
		} );

		it( 'skips referenced Subjects that fail to deserialize', async () => {
			const repository = repositoryReturning( {
				requestedId: requestedId,
				subjects: {
					[ referencedId1 ]: undeserializableSubject( referencedId1 ),
					[ requestedId ]: bundleResponse.subjects[ requestedId ],
					[ referencedId2 ]: bundleResponse.subjects[ referencedId2 ],
				},
			} );

			const { requestedSubject, referencedSubjects } =
				await repository.getSubjectWithReferencedSubjects( new SubjectId( requestedId ) );

			expect( requestedSubject.getLabel() ).toBe( 'Main' );
			expect( referencedSubjects.map( ( subject ) => subject.getId().text ) ).toEqual( [ referencedId2 ] );
		} );

		it( 'throws when the requested Subject fails to deserialize', async () => {
			const repository = repositoryReturning( {
				requestedId: requestedId,
				subjects: {
					[ requestedId ]: undeserializableSubject( requestedId ),
				},
			} );

			await expect( repository.getSubjectWithReferencedSubjects( new SubjectId( requestedId ) ) )
				.rejects.toThrow( 'Invalid statement JSON' );
		} );

	} );

	describe( 'getPageSubjects', () => {

		const pageId = 7;
		const pageSubjectId = 's11111111111111';
		const otherPageSubjectId = 's22222222222222';
		const referencedId = 's33333333333333';
		const absentId = 's44444444444444';

		function subjectJson( id: string, ...targets: string[] ): object {
			return {
				id: id,
				label: id,
				displayName: id,
				schema: 'Company',
				pageId: pageId,
				pageTitle: 'ACME',
				statements: targets.length === 0 ? {} : {
					Parts: { value: targets.map( ( target ) => ( { target } ) ), propertyType: RelationType.typeName },
				},
			};
		}

		function repositoryReturning( subjects: object, referencedSubjects: object ): RestSubjectRepository {
			return newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				[ `https://example.com/rest.php/neowiki/v0/page/${ pageId }/subjects?expand=schemas%7Crelations` ]:
					new Response(
						JSON.stringify( { pageId, mainSubjectId: pageSubjectId, subjects, referencedSubjects, schemas: {} } ),
						{ status: 200 },
					),
			} ) );
		}

		it( 'reports a target of the page\'s Subjects that the response holds no Subject for as not found', async () => {
			const repository = repositoryReturning(
				{ [ pageSubjectId ]: subjectJson( pageSubjectId, referencedId, absentId ) },
				{ [ referencedId ]: subjectJson( referencedId ) },
			);

			const { notFoundTargetIds } = await repository.getPageSubjects( pageId );

			expect( notFoundTargetIds ).toEqual( [ new SubjectId( absentId ) ] );
		} );

		// The response holds a target on the same page among the page's own Subjects.
		it( 'does not report a target that is another Subject of the page as not found', async () => {
			const repository = repositoryReturning(
				{
					[ pageSubjectId ]: subjectJson( pageSubjectId, otherPageSubjectId ),
					[ otherPageSubjectId ]: subjectJson( otherPageSubjectId ),
				},
				{},
			);

			const { notFoundTargetIds } = await repository.getPageSubjects( pageId );

			expect( notFoundTargetIds ).toEqual( [] );
		} );

		it( 'does not report a target of a referenced Subject as not found', async () => {
			const repository = repositoryReturning(
				{ [ pageSubjectId ]: subjectJson( pageSubjectId, referencedId ) },
				{ [ referencedId ]: subjectJson( referencedId, absentId ) },
			);

			const { notFoundTargetIds } = await repository.getPageSubjects( pageId );

			expect( notFoundTargetIds ).toEqual( [] );
		} );

	} );

	describe( 'createMainSubject', () => {

		it( 'throws error when the API call fails', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/page/42/mainSubject':
					new Response( JSON.stringify( { httpCode: 404, httpReason: 'Not Found' } ), { status: 404 } ),
			} );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			await expect(
				() => repository.createMainSubject( 42, 'Foo', 'Bar', new StatementList( [] ), [] ),
			).rejects.toThrowError( 'Error creating main subject' );
		} );

		it( 'returns the created subject as the server persisted it', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/page/42/mainSubject':
					new Response( JSON.stringify( writeResponseJson() ), { status: 200 } ),
			} );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			const result = await repository.createMainSubject( 42, 'John Doe', 'Employee', new StatementList( [] ), [] );

			expect( result.subjectId.text ).toEqual( 's33333333333333' );
			expect( result.subject?.getLabel() ).toEqual( 'John Doe' );
			expect( result.schema ).toBeNull();
		} );

		it( 'sends a null label when the Subject is created without one', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/page/42/mainSubject':
					new Response( JSON.stringify( writeResponseJson() ), { status: 200 } ),
			} );
			const postSpy = vi.spyOn( inMemoryHttpClient, 'post' );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			await repository.createMainSubject( 42, null, 'Employee', new StatementList( [] ), [] );

			expect( postSpy.mock.calls[ 0 ][ 1 ] ).toMatchObject( { label: null } );
		} );

		it( 'sends the id minted for the Subject', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/page/42/mainSubject':
					new Response( JSON.stringify( writeResponseJson() ), { status: 200 } ),
			} );
			const postSpy = vi.spyOn( inMemoryHttpClient, 'post' );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			await repository.createMainSubject( 42, null, 'Employee', new StatementList( [] ), [], undefined, new SubjectId( 's1ab2cd3ef4gh5i' ) );

			expect( postSpy.mock.calls[ 0 ][ 1 ] ).toMatchObject( { id: 's1ab2cd3ef4gh5i' } );
		} );

		it( 'sends the Dependent Subjects written along with it', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/page/42/mainSubject':
					new Response( JSON.stringify( writeResponseJson() ), { status: 200 } ),
			} );
			const postSpy = vi.spyOn( inMemoryHttpClient, 'post' );

			await newRepository( 'https://example.com/rest.php', inMemoryHttpClient )
				.createMainSubject( 42, null, 'Employee', new StatementList( [] ), dependentSubjectsOf( [ birth ] ) );

			expect( postSpy.mock.calls[ 0 ][ 1 ] ).toMatchObject( { dependentSubjects: birthField } );
		} );

		it( 'keeps a conflict a failure even for a minted id', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/page/42/mainSubject':
					new Response( JSON.stringify( { httpCode: 409, httpReason: 'Conflict' } ), { status: 409 } ),
			} );
			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			const promise = repository.createMainSubject( 42, null, 'Employee', new StatementList( [] ), [], undefined, new SubjectId( 's1ab2cd3ef4gh5i' ) );

			await expect( promise ).rejects.toThrowError( 'Error creating main subject' );
			await expect( promise ).rejects.toSatisfy(
				( err ) => !( err instanceof SubjectIdInUseError ),
			);
		} );

	} );

	describe( 'createSubjectPage', () => {

		const url = 'https://example.com/rest.php/neowiki/v0/subjects';

		function created( overrides: Record<string, unknown> = {} ): Response {
			return new Response(
				JSON.stringify( {
					status: 'created',
					subjectId: 's33333333333333',
					pageId: 42,
					pageTitle: 'John Doe',
					subject: {
						id: 's33333333333333',
						label: 'John Doe',
						displayName: 'John Doe',
						schema: 'Employee',
						pageId: 42,
						pageTitle: 'John Doe',
						pageNamespaceId: 0,
						statements: {},
					},
					...overrides,
				} ),
				{ status: 201 },
			);
		}

		/** The conflict a taken page title answers with, which is the only one naming a title. */
		function titleTaken(): Response {
			return new Response(
				JSON.stringify( {
					status: 'error',
					message: 'A page named "John Doe" already exists',
					pageTitle: 'John Doe',
				} ),
				{ status: 409 },
			);
		}

		/** The conflict a Subject id already in use answers with, which names no title. */
		function idInUse(): Response {
			return new Response(
				JSON.stringify( { status: 'error', message: 'Subject already exists' } ),
				{ status: 409 },
			);
		}

		it( 'reports the page the server created for the subject', async () => {
			const httpClient = new InMemoryHttpClient( { [ url ]: created() } );

			const result = await newRepository( 'https://example.com/rest.php', httpClient )
				.createSubjectPage( 'John Doe', 'Employee', new StatementList( [] ), [] );

			expect( result.subjectId.text ).toEqual( 's33333333333333' );
			expect( result.pageTitle ).toEqual( 'John Doe' );
			expect( result.subject?.getLabel() ).toEqual( 'John Doe' );
		} );

		it( 'sends the label, schema and summary the caller gave', async () => {
			const httpClient = new InMemoryHttpClient( { [ url ]: created() } );
			const postSpy = vi.spyOn( httpClient, 'post' );

			await newRepository( 'https://example.com/rest.php', httpClient )
				.createSubjectPage( null, 'Employee', new StatementList( [] ), [], 'why' );

			expect( postSpy.mock.calls[ 0 ][ 1 ] ).toMatchObject( {
				label: null,
				schema: 'Employee',
				comment: 'why',
			} );
		} );

		it( 'sends the title chosen for the page created', async () => {
			const httpClient = new InMemoryHttpClient( { [ url ]: created() } );
			const postSpy = vi.spyOn( httpClient, 'post' );

			await newRepository( 'https://example.com/rest.php', httpClient )
				.createSubjectPage( 'John Doe', 'Employee', new StatementList( [] ), [], undefined, 'Employee of the year' );

			expect( postSpy.mock.calls[ 0 ][ 1 ] ).toMatchObject( { pageTitle: 'Employee of the year' } );
		} );

		it( 'sends the Dependent Subjects written along with it', async () => {
			const httpClient = new InMemoryHttpClient( { [ url ]: created() } );
			const postSpy = vi.spyOn( httpClient, 'post' );

			await newRepository( 'https://example.com/rest.php', httpClient )
				.createSubjectPage( 'John Doe', 'Employee', new StatementList( [] ), dependentSubjectsOf( [ birth ] ) );

			expect( postSpy.mock.calls[ 0 ][ 1 ] ).toMatchObject( { dependentSubjects: birthField } );
		} );

		it( 'sends the id the caller minted for the subject', async () => {
			const httpClient = new InMemoryHttpClient( { [ url ]: created() } );
			const postSpy = vi.spyOn( httpClient, 'post' );

			await newRepository( 'https://example.com/rest.php', httpClient )
				.createSubjectPage(
					'John Doe', 'Employee', new StatementList( [] ), [], undefined, undefined,
					new SubjectId( 's33333333333333' ),
				);

			expect( postSpy.mock.calls[ 0 ][ 1 ] ).toMatchObject( { id: 's33333333333333' } );
		} );

		// The conflict that names no title is the id's, and only a caller that minted one can meet
		// it: for one minted for this very Subject it means the create already landed.
		it( 'throws SubjectIdInUseError when the conflict names no title', async () => {
			const httpClient = new InMemoryHttpClient( { [ url ]: idInUse() } );

			const error = await newRepository( 'https://example.com/rest.php', httpClient )
				.createSubjectPage(
					'John Doe', 'Employee', new StatementList( [] ), [], undefined, undefined,
					new SubjectId( 's33333333333333' ),
				)
				.catch( ( thrown: unknown ) => thrown );

			expect( error ).toBeInstanceOf( SubjectIdInUseError );
		} );

		it( 'throws PageTitleTakenError for a title conflict even when an id was minted', async () => {
			const httpClient = new InMemoryHttpClient( { [ url ]: titleTaken() } );

			const error = await newRepository( 'https://example.com/rest.php', httpClient )
				.createSubjectPage(
					'John Doe', 'Employee', new StatementList( [] ), [], undefined, undefined,
					new SubjectId( 's33333333333333' ),
				)
				.catch( ( thrown: unknown ) => thrown );

			expect( error ).toBeInstanceOf( PageTitleTakenError );
		} );

		it( 'throws PageTitleTakenError naming the page in the way', async () => {
			const httpClient = new InMemoryHttpClient( { [ url ]: titleTaken() } );

			const error = await newRepository( 'https://example.com/rest.php', httpClient )
				.createSubjectPage( 'John Doe', 'Employee', new StatementList( [] ), [] )
				.catch( ( thrown: unknown ) => thrown );

			expect( error ).toBeInstanceOf( PageTitleTakenError );
			expect( ( error as PageTitleTakenError ).pageTitle ).toEqual( 'John Doe' );
		} );

		it( 'throws ValidationFailedError with the violations the server reported', async () => {
			const httpClient = new InMemoryHttpClient( {
				[ url ]: new Response(
					JSON.stringify( {
						status: 'error',
						violations: [ { propertyName: 'Color', code: 'required', args: [], severity: 'error' } ],
					} ),
					{ status: 422 },
				),
			} );

			const error = await newRepository( 'https://example.com/rest.php', httpClient )
				.createSubjectPage( 'John Doe', 'Employee', new StatementList( [] ), [] )
				.catch( ( thrown: unknown ) => thrown );

			expect( error ).toBeInstanceOf( ValidationFailedError );
		} );

		it( 'throws when the API call fails', async () => {
			const httpClient = new InMemoryHttpClient( {
				[ url ]: new Response( JSON.stringify( { httpCode: 403 } ), { status: 403 } ),
			} );

			await expect(
				() => newRepository( 'https://example.com/rest.php', httpClient )
					.createSubjectPage( 'John Doe', 'Employee', new StatementList( [] ), [] ),
			).rejects.toThrowError( 'Error creating subject page' );
		} );

		it( 'carries the server\'s own reason for a write that did not land', async () => {
			const repository = newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				[ url ]: new Response( JSON.stringify( { status: 'error', message: 'The database is locked' } ), { status: 500 } ),
			} ) );

			await expect(
				repository.createSubjectPage( 'John Doe', 'Employee', new StatementList( [] ), [] ),
			).rejects.toThrowError( 'The database is locked' );
		} );

		it( 'falls back to its own message when a failed write gives none', async () => {
			const repository = newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				[ url ]: new Response( '<html>Internal error</html>', { status: 500 } ),
			} ) );

			await expect(
				repository.createSubjectPage( 'John Doe', 'Employee', new StatementList( [] ), [] ),
			).rejects.toThrowError( 'Error creating subject page' );
		} );

		it( 'names the title it refused when that title can title no page', async () => {
			const repository = newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				[ url ]: new Response( JSON.stringify( {
					status: 'error',
					message: '"Help:John Doe" is not a main namespace page title that can be created here',
					pageTitle: 'Help:John Doe',
				} ), { status: 400 } ),
			} ) );

			const error = await repository
				.createSubjectPage( null, 'Employee', new StatementList( [] ), [], undefined, 'Help:John Doe' )
				.catch( ( thrown: unknown ) => thrown );

			expect( error ).toBeInstanceOf( InvalidPageTitleError );
			expect( ( error as InvalidPageTitleError ).pageTitle ).toBe( 'Help:John Doe' );
		} );

		/**
		 * The endpoint refuses a malformed request body with the same status, so it is the title it
		 * names that tells a refused title from any other refusal.
		 */
		it( 'carries the reason a request refused over something else gave', async () => {
			const repository = newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				[ url ]: new Response(
					JSON.stringify( { status: 'error', message: 'Property type of "Color" must be a string' } ),
					{ status: 400 },
				),
			} ) );

			const error = await repository
				.createSubjectPage( null, 'Employee', new StatementList( [] ), [] )
				.catch( ( thrown: unknown ) => thrown );

			expect( error ).not.toBeInstanceOf( InvalidPageTitleError );
			expect( ( error as Error ).message ).toBe( 'Property type of "Color" must be a string' );
		} );

	} );

	describe( 'updateSubject', () => {

		it( 'throws error when the API call fails', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111':
					new Response( JSON.stringify( { httpCode: 404, httpReason: 'Not Found' } ), { status: 404 } ),
			} );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			await expect(
				() => repository.updateSubject( new SubjectId( 's11111111111111' ), 41, 'Updated Label', new StatementList( [] ), [] ),
			).rejects.toThrowError( 'Error updating subject' );
		} );

		it( 'carries the reason an update was refused for', async () => {
			const repository = newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s44444444444444': new Response(
					JSON.stringify( {
						status: 'error',
						message: 'The Subjects of the Schema Gender are controlled: only users with the right to edit Controlled ' +
							'Subjects can add, change or remove them.',
					} ),
					{ status: 403 },
				),
			} ) );

			await expect(
				repository.updateSubject( new SubjectId( 's44444444444444' ), 41, 'Woman', new StatementList( [] ), [] ),
			).rejects.toThrowError( 'The Subjects of the Schema Gender are controlled' );
		} );

		it( 'returns the subject and schema the server answered with', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111':
					new Response( JSON.stringify( writeResponseJson( {
						schema: { description: 'An employee', propertyDefinitions: {} },
					} ) ), { status: 200 } ),
			} );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			const result = await repository.updateSubject(
				new SubjectId( 's11111111111111' ),
				41,
				'Subject label',
				new StatementList( [] ),
				[],
				'Edit comment',
			);

			// A write result is recorded only with its page context, so that is the point.
			expect( result.subject?.getPageIdentifiers().getPageId() ).toEqual( 42 );
			expect( result.schema?.getName() ).toEqual( 'Employee' );
			expect( result.schema?.getDescription() ).toEqual( 'An employee' );
		} );

		it( 'reports no subject when the response omitted the page identifiers', async () => {
			// The server omits them for a Subject whose page it cannot resolve. Deserializing that
			// would mint a Subject with an undefined page id for links to follow.
			const withoutPage = writeResponseJson();
			delete ( withoutPage.subject as Record<string, unknown> ).pageId;
			delete ( withoutPage.subject as Record<string, unknown> ).pageTitle;

			const result = await newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111':
					new Response( JSON.stringify( withoutPage ), { status: 200 } ),
			} ) ).updateSubject( new SubjectId( 's11111111111111' ), 41, 'Updated', new StatementList( [] ), [] );

			expect( result.subject ).toBeNull();
			expect( result.subjectId.text ).toEqual( 's33333333333333' );
		} );

		it( 'sends a null label so the update clears the stored one', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111':
					new Response( JSON.stringify( writeResponseJson() ), { status: 200 } ),
			} );
			const putSpy = vi.spyOn( inMemoryHttpClient, 'put' );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			await repository.updateSubject( new SubjectId( 's11111111111111' ), 41, null, new StatementList( [] ), [] );

			expect( putSpy.mock.calls[ 0 ][ 1 ] ).toMatchObject( { label: null } );
		} );

		it( 'sends the Dependent Subjects written along with it, each by its id, Schema and statements', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111':
					new Response( JSON.stringify( writeResponseJson() ), { status: 200 } ),
			} );
			const putSpy = vi.spyOn( inMemoryHttpClient, 'put' );

			await newRepository( 'https://example.com/rest.php', inMemoryHttpClient )
				.updateSubject( new SubjectId( 's11111111111111' ), 41, null, new StatementList( [] ), dependentSubjectsOf( [ birth ] ) );

			expect( putSpy.mock.calls[ 0 ][ 1 ] ).toMatchObject( { dependentSubjects: birthField } );
		} );

		it( 'sends the revision the edit is based on', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111':
					new Response( JSON.stringify( writeResponseJson() ), { status: 200 } ),
			} );
			const putSpy = vi.spyOn( inMemoryHttpClient, 'put' );

			await newRepository( 'https://example.com/rest.php', inMemoryHttpClient )
				.updateSubject( new SubjectId( 's11111111111111' ), 41, null, new StatementList( [] ), [] );

			expect( putSpy.mock.calls[ 0 ][ 1 ] ).toMatchObject( { baseRevisionId: 41 } );
		} );

		it( 'returns the subject at the revision the write left it at', async () => {
			const result = await newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111':
					new Response( JSON.stringify( writeResponseJson( { revisionId: 43 } ) ), { status: 200 } ),
			} ) ).updateSubject( new SubjectId( 's11111111111111' ), 41, null, new StatementList( [] ), [] );

			expect( result.subject?.getRevisionId() ).toBe( 43 );
		} );

		it.each( [
			[ 'updated', true ],
			[ 'unchanged', false ],
		] )( 'reports whether an update the server answered %s changed anything', async ( status, changed ) => {
			const result = await newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111':
					new Response( JSON.stringify( writeResponseJson( { status } ) ), { status: 200 } ),
			} ) ).updateSubject( new SubjectId( 's11111111111111' ), 41, null, new StatementList( [] ), [] );

			expect( result.changed ).toBe( changed );
		} );

		it( 'throws EditConflictError when the Subject changed after the revision the edit is based on', async () => {
			const conflict = newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111':
					new Response( JSON.stringify( {
						status: 'error',
						message: 'The Subject changed after the base revision',
						revisionId: 43,
						subject: writeResponseJson().subject,
					} ), { status: 409 } ),
			} ) ).updateSubject( new SubjectId( 's11111111111111' ), 41, null, new StatementList( [] ), [] );

			await expect( conflict ).rejects.toBeInstanceOf( EditConflictError );
		} );

		it( 'keeps a 409 that names no revision a plain failure', async () => {
			// A Dependent Subject taking an id in use answers 409 too, and is no edit conflict.
			const refusal = newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111':
					new Response( JSON.stringify( { status: 'error', message: 'Subject id in use' } ), { status: 409 } ),
			} ) ).updateSubject( new SubjectId( 's11111111111111' ), 41, null, new StatementList( [] ), dependentSubjectsOf( [ birth ] ) );

			await expect( refusal ).rejects.not.toBeInstanceOf( EditConflictError );
		} );

		it( 'sends a PUT request', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111':
					new Response( JSON.stringify( writeResponseJson() ), { status: 200 } ),
			} );
			const putSpy = vi.spyOn( inMemoryHttpClient, 'put' );
			const patchSpy = vi.spyOn( inMemoryHttpClient, 'patch' );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			await repository.updateSubject(
				new SubjectId( 's11111111111111' ),
				41,
				'Subject label',
				new StatementList( [] ),
				[],
			);

			expect( putSpy ).toHaveBeenCalledOnce();
			expect( patchSpy ).not.toHaveBeenCalled();
		} );

	} );

	describe( 'deleteSubject', () => {

		it( 'throws error when the API call fails', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111':
					new Response( JSON.stringify( { httpCode: 404, httpReason: 'Not Found' } ), { status: 404 } ),
			} );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			await expect(
				() => repository.deleteSubject( new SubjectId( 's11111111111111' ) ),
			).rejects.toThrowError( 'Error deleting subject' );
		} );

		it( 'deletes the subject', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/subject/s11111111111111':
					new Response( JSON.stringify( {} ), { status: 200 } ),
			} );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			const response = await repository.deleteSubject(
				new SubjectId( 's11111111111111' ),
			);

			expect( response ).toEqual( true );
		} );

	} );

	describe( 'createOtherSubject', () => {

		it( 'throws error when the API call fails', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/page/42/subjects':
					new Response( JSON.stringify( { httpCode: 404, httpReason: 'Not Found' } ), { status: 404 } ),
			} );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			await expect(
				() => repository.createOtherSubject( 42, 'Foo', 'Bar', new StatementList( [] ), [] ),
			).rejects.toThrowError( 'Error creating other subject' );
		} );

		it( 'returns the created subject as the server persisted it', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/page/42/subjects':
					new Response( JSON.stringify( writeResponseJson( { status: 'created' } ) ), { status: 200 } ),
			} );

			const repository = newRepository( 'https://example.com/rest.php', inMemoryHttpClient );

			const result = await repository.createOtherSubject( 42, 'John Doe', 'Employee', new StatementList( [] ), [] );

			expect( result.subjectId.text ).toEqual( 's33333333333333' );
		} );

		const subjectsUrl = 'https://example.com/rest.php/neowiki/v0/page/42/subjects';

		function clientAnswering( response: Response ): InMemoryHttpClient {
			return new InMemoryHttpClient( { [ subjectsUrl ]: response } );
		}

		function createdResponse(): Response {
			return new Response( JSON.stringify( writeResponseJson( { status: 'created' } ) ), { status: 200 } );
		}

		function conflictResponse(): Response {
			return new Response( JSON.stringify( { httpCode: 409, httpReason: 'Conflict' } ), { status: 409 } );
		}

		it( 'sends the id the caller minted, so the created Subject gets it', async () => {
			const inMemoryHttpClient = clientAnswering( createdResponse() );
			const postSpy = vi.spyOn( inMemoryHttpClient, 'post' );

			await newRepository( 'https://example.com/rest.php', inMemoryHttpClient ).createOtherSubject(
				42,
				'John Doe',
				'Employee',
				new StatementList( [] ),
				[],
				'Edit comment',
				new SubjectId( 's44444444444444' ),
			);

			expect( postSpy.mock.calls[ 0 ][ 1 ] ).toMatchObject( { id: 's44444444444444' } );
		} );

		it( 'sends the Dependent Subjects written along with it', async () => {
			const inMemoryHttpClient = clientAnswering( createdResponse() );
			const postSpy = vi.spyOn( inMemoryHttpClient, 'post' );

			await newRepository( 'https://example.com/rest.php', inMemoryHttpClient )
				.createOtherSubject( 42, 'John Doe', 'Employee', new StatementList( [] ), dependentSubjectsOf( [ birth ] ) );

			expect( postSpy.mock.calls[ 0 ][ 1 ] ).toMatchObject( { dependentSubjects: birthField } );
		} );

		it( 'sends no id when the caller minted none, leaving the server to assign one', async () => {
			const inMemoryHttpClient = clientAnswering( createdResponse() );
			const postSpy = vi.spyOn( inMemoryHttpClient, 'post' );

			await newRepository( 'https://example.com/rest.php', inMemoryHttpClient )
				.createOtherSubject( 42, 'John Doe', 'Employee', new StatementList( [] ), [] );

			expect( ( postSpy.mock.calls[ 0 ][ 1 ] as Record<string, unknown> ).id ).toBeUndefined();
		} );

		it( 'throws SubjectIdInUseError naming the id when the server refuses the minted id as taken', async () => {
			const repository = newRepository( 'https://example.com/rest.php', clientAnswering( conflictResponse() ) );

			const error = await repository.createOtherSubject(
				42,
				'John Doe',
				'Employee',
				new StatementList( [] ),
				[],
				undefined,
				new SubjectId( 's44444444444444' ),
			).catch( ( thrown ) => thrown );

			expect( error ).toBeInstanceOf( SubjectIdInUseError );
			expect( ( error as SubjectIdInUseError ).subjectId ).toEqual( 's44444444444444' );
		} );

		it( 'throws the generic error on a conflict for a create that carried no id', async () => {
			const repository = newRepository( 'https://example.com/rest.php', clientAnswering( conflictResponse() ) );

			const promise = repository.createOtherSubject( 42, 'John Doe', 'Employee', new StatementList( [] ), [] );

			await expect( promise ).rejects.toThrowError( 'Error creating other subject' );
			await expect( promise ).rejects.toSatisfy(
				( err ) => !( err instanceof SubjectIdInUseError ),
			);
		} );

	} );

	describe( 'mintSubjectId', () => {

		const mintUrl = 'https://example.com/rest.php/neowiki/v0/subject-ids';

		function repositoryAnswering( response: Response ): RestSubjectRepository {
			return newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( { [ mintUrl ]: response } ) );
		}

		function mintedResponse( body: unknown ): Response {
			return new Response( JSON.stringify( body ), { status: 200 } );
		}

		it( 'asks the id endpoint for one id', async () => {
			const inMemoryHttpClient = new InMemoryHttpClient( {
				[ mintUrl ]: mintedResponse( { subjectIds: [ 's44444444444444' ] } ),
			} );
			const postSpy = vi.spyOn( inMemoryHttpClient, 'post' );

			await newRepository( 'https://example.com/rest.php', inMemoryHttpClient ).mintSubjectId();

			expect( postSpy.mock.calls[ 0 ][ 0 ] ).toEqual( mintUrl );
			expect( postSpy.mock.calls[ 0 ][ 1 ] ).toEqual( { count: 1 } );
		} );

		it( 'returns the first of the ids the server minted', async () => {
			const repository = repositoryAnswering( mintedResponse( {
				subjectIds: [ 's44444444444444', 's55555555555555' ],
			} ) );

			const id = await repository.mintSubjectId();

			expect( id ).toEqual( new SubjectId( 's44444444444444' ) );
		} );

		it( 'throws when the API call fails', async () => {
			const repository = repositoryAnswering(
				new Response( JSON.stringify( { httpCode: 500, httpReason: 'Internal Server Error' } ), { status: 500 } ),
			);

			await expect( repository.mintSubjectId() ).rejects.toThrowError( 'Error minting a subject id' );
		} );

		it( 'throws when the server minted no ids', async () => {
			const repository = repositoryAnswering( mintedResponse( { subjectIds: [] } ) );

			await expect( repository.mintSubjectId() ).rejects.toThrowError( 'Error minting a subject id' );
		} );

		it( 'throws when the response carries no ids at all', async () => {
			const repository = repositoryAnswering( mintedResponse( { status: 'ok' } ) );

			await expect( repository.mintSubjectId() ).rejects.toThrowError( 'Error minting a subject id' );
		} );

	} );

	describe( 'updateSubject 422 handling', () => {

		function make422Response( body: unknown ): Response {
			return new Response( JSON.stringify( body ), {
				status: 422,
				headers: { 'Content-Type': 'application/json' },
			} );
		}

		function make500Response( body: unknown = {} ): Response {
			return new Response( JSON.stringify( body ), { status: 500 } );
		}

		const subjectUrl = 'https://example.com/rest.php/neowiki/v0/subject/s11111111111111';

		function repoWith( response: Response ): RestSubjectRepository {
			return newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				[ subjectUrl ]: response,
			} ) );
		}

		it( 'throws ValidationFailedError with parsed violations on well-formed 422', async () => {
			const body = {
				status: 'error',
				message: 'Validation failed',
				violations: [
					{ propertyName: 'Status', code: 'required', args: [], severity: 'error', valuePartIndex: null },
					{ propertyName: 'Website', code: 'invalid-url', args: [], severity: 'error', valuePartIndex: 1 },
					{ propertyName: null, code: 'schema-not-found', args: [ 'Person' ], severity: 'error', valuePartIndex: null },
				],
			};

			const promise = repoWith( make422Response( body ) )
				.updateSubject( new SubjectId( 's11111111111111' ), 41, 'Label', new StatementList( [] ), [] );

			const error = await promise.catch( ( e ) => e );
			expect( error ).toBeInstanceOf( ValidationFailedError );
			expect( ( error as ValidationFailedError ).violations ).toEqual( [
				{ propertyName: 'Status', code: 'required', args: [], severity: 'error', valuePartIndex: null },
				{ propertyName: 'Website', code: 'invalid-url', args: [], severity: 'error', valuePartIndex: 1 },
				{ propertyName: null, code: 'schema-not-found', args: [ 'Person' ], severity: 'error', valuePartIndex: null },
			] );
		} );

		it( 'throws generic Error (not ValidationFailedError) when 422 body has no violations field', async () => {
			const promise = repoWith( make422Response( { status: 'error', message: 'Validation failed' } ) )
				.updateSubject( new SubjectId( 's11111111111111' ), 41, 'Label', new StatementList( [] ), [] );

			await expect( promise ).rejects.toSatisfy(
				( err ) => err instanceof Error && !( err instanceof ValidationFailedError ),
			);
			await expect( promise ).rejects.toThrowError( 'Error updating subject' );
		} );

		it( 'throws generic Error when 422 body has violations as a non-array', async () => {
			const promise = repoWith( make422Response( { violations: { propertyName: 'Foo', code: 'required' } } ) )
				.updateSubject( new SubjectId( 's11111111111111' ), 41, 'Label', new StatementList( [] ), [] );

			await expect( promise ).rejects.toSatisfy(
				( err ) => err instanceof Error && !( err instanceof ValidationFailedError ),
			);
		} );

		it( 'throws generic Error when a violation entry has a non-string code', async () => {
			const promise = repoWith( make422Response( {
				violations: [ { propertyName: 'Foo', code: 123, args: [], severity: 'error', valuePartIndex: null } ],
			} ) ).updateSubject( new SubjectId( 's11111111111111' ), 41, 'Label', new StatementList( [] ), [] );

			await expect( promise ).rejects.toSatisfy(
				( err ) => err instanceof Error && !( err instanceof ValidationFailedError ),
			);
		} );

		it( 'resolves normally on 200 (existing behaviour preserved)', async () => {
			const result = await newRepository( 'https://example.com/rest.php', new InMemoryHttpClient( {
				[ subjectUrl ]: new Response( JSON.stringify( writeResponseJson() ), { status: 200 } ),
			} ) ).updateSubject( new SubjectId( 's11111111111111' ), 41, 'Updated', new StatementList( [] ), [] );

			expect( result.subjectId.text ).toEqual( 's33333333333333' );
		} );

		it( 'throws generic Error on 500', async () => {
			const promise = repoWith( make500Response() )
				.updateSubject( new SubjectId( 's11111111111111' ), 41, 'Label', new StatementList( [] ), [] );

			await expect( promise ).rejects.toThrowError( 'Error updating subject' );
			await expect( promise ).rejects.toSatisfy(
				( err ) => !( err instanceof ValidationFailedError ),
			);
		} );

	} );

	describe( 'createMainSubject 422 handling', () => {

		it( 'throws ValidationFailedError on well-formed 422', async () => {
			const body = {
				violations: [
					{ propertyName: 'Status', code: 'required', args: [], severity: 'error', valuePartIndex: null },
				],
			};
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/page/42/mainSubject':
					new Response( JSON.stringify( body ), { status: 422, headers: { 'Content-Type': 'application/json' } } ),
			} );

			await expect(
				newRepository( 'https://example.com/rest.php', inMemoryHttpClient )
					.createMainSubject( 42, 'Label', 'Schema', new StatementList( [] ), [] ),
			).rejects.toBeInstanceOf( ValidationFailedError );
		} );

	} );

	describe( 'createOtherSubject 422 handling', () => {

		it( 'throws ValidationFailedError on well-formed 422', async () => {
			const body = {
				violations: [
					{ propertyName: 'Status', code: 'required', args: [], severity: 'error', valuePartIndex: null },
				],
			};
			const inMemoryHttpClient = new InMemoryHttpClient( {
				'https://example.com/rest.php/neowiki/v0/page/42/subjects':
					new Response( JSON.stringify( body ), { status: 422, headers: { 'Content-Type': 'application/json' } } ),
			} );

			await expect(
				newRepository( 'https://example.com/rest.php', inMemoryHttpClient )
					.createOtherSubject( 42, 'Label', 'Schema', new StatementList( [] ), [] ),
			).rejects.toBeInstanceOf( ValidationFailedError );
		} );

	} );

} );
