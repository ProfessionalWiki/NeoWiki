import { describe, expect, it } from 'vitest';
import { RestViolationLookup } from '@/persistence/RestViolationLookup';
import { InMemoryHttpClient } from '@/infrastructure/HttpClient/InMemoryHttpClient';
import type { ViolationQuery } from '@/application/ViolationLookup';
import { SubjectSummarySearchTimeoutError } from '@/application/SubjectSummarySearchTimeoutError';
import { ViolationListDeniedError } from '@/application/ViolationListDeniedError';
import { productionClientAnswering } from '../infrastructure/productionClientAnswering.ts';

const REST_URL = '/rest.php';
const LIST_URL = `${ REST_URL }/neowiki/v0/violations?search=&limit=10`;
const SCHEMA_LIST_URL = `${ REST_URL }/neowiki/v0/schema-violations`;

const FIRST_PAGE: ViolationQuery = { schema: null, severity: null, search: '', cursor: null, limit: 10 };

const ADA_JSON = {
	id: 's1aada111111111', displayName: 'Ada Lovelace', displayNameIsGenerated: false, schema: 'Person',
	pageId: 7, pageTitle: 'Ada Lovelace', lastEdited: '2026-10-01T14:02:00Z',
};

const VIOLATION_JSON = { subject: ADA_JSON, propertyName: 'Born', code: 'required', args: [], severity: 'error' };

function jsonResponse( body: unknown ): Response {
	return new Response( JSON.stringify( body ) );
}

function newLookup( responses: Record<string, Response> ): RestViolationLookup {
	return new RestViolationLookup( REST_URL, new InMemoryHttpClient( responses ) );
}

describe( 'RestViolationLookup', () => {

	// The client answers no other URL, so an empty schema=, severity= or cursor= would throw rather than pass.
	it( 'asks for the first page of every Schema and severity without those parameters', async () => {
		const lookup = newLookup( { [ LIST_URL ]: jsonResponse( { violations: [ VIOLATION_JSON ], nextCursor: 'abc' } ) } );

		expect( await lookup.getViolations( FIRST_PAGE ) ).toEqual( {
			violations: [ { ...VIOLATION_JSON, subject: { ...ADA_JSON, hostSubject: null }, propertyLabels: undefined } ],
			nextCursor: 'abc',
		} );
	} );

	it( 'passes the Schema, severity, search and cursor it is given', async () => {
		const lookup = newLookup( {
			[ `${ REST_URL }/neowiki/v0/violations?search=ada&limit=20&schema=Person&severity=warning&cursor=abc` ]:
				jsonResponse( { violations: [], nextCursor: null } ),
		} );

		expect( await lookup.getViolations( {
			schema: 'Person', severity: 'warning', search: 'ada', cursor: 'abc', limit: 20,
		} ) ).toEqual( { violations: [], nextCursor: null } );
	} );

	it( 'reads the labels of the property', async () => {
		const lookup = newLookup( { [ LIST_URL ]: jsonResponse( {
			violations: [ { ...VIOLATION_JSON, propertyLabels: { de: 'Geboren' } } ],
			nextCursor: null,
		} ) } );

		expect( ( await lookup.getViolations( FIRST_PAGE ) ).violations[ 0 ].propertyLabels ).toEqual( { de: 'Geboren' } );
	} );

	it( 'throws when the listing fails', async () => {
		const lookup = newLookup( { [ LIST_URL ]: new Response( '{}', { status: 500 } ) } );

		await expect( lookup.getViolations( FIRST_PAGE ) ).rejects.toThrow( 'Error fetching violations' );
	} );

	it( 'says when the reader may not list the Violations', async () => {
		const lookup = new RestViolationLookup( REST_URL, productionClientAnswering( 403, { errorType: 'permissionDenied' } ) );

		await expect( lookup.getViolations( FIRST_PAGE ) ).rejects.toBeInstanceOf( ViolationListDeniedError );
	} );

	it( 'says the search took too long when the wiki stops it', async () => {
		const lookup = new RestViolationLookup( REST_URL, productionClientAnswering( 503, { errorType: 'searchTimeout' } ) );

		await expect( lookup.getViolations( FIRST_PAGE ) ).rejects.toBeInstanceOf( SubjectSummarySearchTimeoutError );
	} );

	it( 'reads the Violations of the Schemas with their labels', async () => {
		const violation = {
			schema: 'Company', schemaLabels: { de: 'Firma' }, propertyName: 'Founded', code: 'unreadable-property-definition', args: [],
		};
		const lookup = newLookup( { [ SCHEMA_LIST_URL ]: jsonResponse( { violations: [ violation ] } ) } );

		expect( await lookup.getSchemaViolations() ).toEqual( [ violation ] );
	} );

	it( 'throws when the Schema listing fails', async () => {
		const lookup = newLookup( { [ SCHEMA_LIST_URL ]: new Response( '{}', { status: 500 } ) } );

		await expect( lookup.getSchemaViolations() ).rejects.toThrow( 'Error fetching schema violations' );
	} );

} );
