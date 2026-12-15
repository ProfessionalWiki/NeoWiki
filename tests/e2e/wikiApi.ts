import { expect, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';

export function uniqueName( prefix: string ): string {
	return `${ prefix } ${ randomUUID().slice( 0, 8 ) }`;
}

export async function mintSubjectId( request: APIRequestContext ): Promise<string> {
	const response = await request.post( 'rest.php/neowiki/v0/subject-ids', {
		data: { count: 1 },
		headers: { 'X-CSRF-TOKEN': await csrfToken( request ) }
	} );
	await expect( response ).toBeOK();
	return ( await response.json() ).subjectIds[ 0 ];
}

export async function createSchema(
	request: APIRequestContext,
	name: string,
	propertyDefinitions: Record<string, object>
): Promise<void> {
	await savePage( request, `Schema:${ name }`, JSON.stringify( { propertyDefinitions } ) );
}

export async function createSchemaOfDependentSubjects(
	request: APIRequestContext,
	name: string,
	propertyDefinitions: Record<string, object>
): Promise<void> {
	await savePage( request, `Schema:${ name }`, JSON.stringify( { subjectsAreDependent: true, propertyDefinitions } ) );
}

export async function createLayout( request: APIRequestContext, name: string, layout: object ): Promise<void> {
	await savePage( request, `Layout:${ name }`, JSON.stringify( layout ) );
}

/**
 * @return The id of the Subject created.
 */
export async function createSubjectPage(
	request: APIRequestContext,
	subject: {
		pageTitle: string;
		label: string;
		schema: string;
		statements: Record<string, object>;
		dependentSubjects?: object[];
	}
): Promise<string> {
	const response = await request.post( 'rest.php/neowiki/v0/subjects', {
		data: subject,
		headers: { 'X-CSRF-TOKEN': await csrfToken( request ) }
	} );

	await expect( response ).toBeOK();

	return ( await response.json() ).subjectId;
}

/**
 * Writes one Statement on the Subject as it is now, as another editor saving meanwhile does.
 */
export async function setStatement(
	request: APIRequestContext,
	subjectId: string,
	propertyName: string,
	statement: object
): Promise<void> {
	const read = await request.get( `rest.php/neowiki/v0/subject/${ subjectId }`, { params: { latest: '1' } } );
	await expect( read ).toBeOK();

	const response = await request.put(
		`rest.php/neowiki/v0/subject/${ subjectId }/statements/${ encodeURIComponent( propertyName ) }`,
		{
			data: { statement, baseRevisionId: ( await read.json() ).revisionId },
			headers: { 'X-CSRF-TOKEN': await csrfToken( request ) }
		}
	);

	await expect( response ).toBeOK();
}

export async function storedSubject( request: APIRequestContext, subjectId: string ): Promise<Record<string, any>> {
	const response = await request.get( `rest.php/neowiki/v0/subject/${ subjectId }`, { params: { latest: '1' } } );
	await expect( response ).toBeOK();
	const subject = ( await response.json() ).subjects?.[ subjectId ];
	expect( subject, `Subject ${ subjectId }` ).toBeDefined();
	return subject;
}

export async function subjectsOfPage(
	request: APIRequestContext,
	title: string
): Promise<{ mainSubjectId: string | null; subjects: Record<string, Record<string, any>> }> {
	const query = await request.get( 'api.php', { params: { action: 'query', titles: title, format: 'json', formatversion: '2' } } );
	const response = await request.get( `rest.php/neowiki/v0/page/${ ( await query.json() ).query.pages[ 0 ].pageid }/subjects` );
	await expect( response ).toBeOK();
	return response.json();
}

export async function savePage( request: APIRequestContext, title: string, text: string ): Promise<void> {
	const response = await request.post( 'api.php', {
		form: { action: 'edit', format: 'json', title, text, token: await csrfToken( request ) }
	} );

	const body = await response.json();
	expect( body.edit?.result, JSON.stringify( body.error ?? body ) ).toBe( 'Success' );
}

async function csrfToken( request: APIRequestContext ): Promise<string> {
	const response = await request.get( 'api.php?action=query&meta=tokens&format=json' );
	return ( await response.json() ).query.tokens.csrftoken;
}

export async function pageJson( request: APIRequestContext, title: string ): Promise<unknown> {
	const response = await request.get( 'index.php', { params: { title, action: 'raw' } } );
	await expect( response ).toBeOK();
	return response.json();
}
