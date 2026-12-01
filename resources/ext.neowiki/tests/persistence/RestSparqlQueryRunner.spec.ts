import { describe, expect, it, vi } from 'vitest';
import { RestSparqlQueryRunner } from '@/persistence/RestSparqlQueryRunner';
import type { HttpClient } from '@/infrastructure/HttpClient/HttpClient';

function clientAnswering( response: Partial<Response> ): HttpClient & { post: ReturnType<typeof vi.fn> } {
	return {
		get: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn(),
		post: vi.fn().mockResolvedValue( response ),
	} as unknown as HttpClient & { post: ReturnType<typeof vi.fn> };
}

describe( 'RestSparqlQueryRunner', () => {

	it( 'posts the query to the SPARQL query endpoint', async () => {
		const client = clientAnswering( { ok: true, json: async () => ( { head: { vars: [] }, results: { bindings: [] } } ) } );

		await new RestSparqlQueryRunner( '/rest.php', client ).run( 'SELECT * WHERE {}' );

		expect( client.post ).toHaveBeenCalledWith( '/rest.php/neowiki/v0/query/sparql', { query: 'SELECT * WHERE {}' } );
	} );

	it( 'returns the results the store gives', async () => {
		const body = { head: { vars: [ 'title' ] }, results: { bindings: [ { title: { type: 'literal', value: 'The Kiss' } } ] } };
		const client = clientAnswering( { ok: true, json: async () => body } );

		expect( await new RestSparqlQueryRunner( '/rest.php', client ).run( 'SELECT ?title WHERE {}' ) ).toEqual( body );
	} );

	it( 'throws with the message of a failed query', async () => {
		const client = clientAnswering( {
			ok: false,
			json: async () => ( { errorType: 'sparqlSyntaxError', message: 'Parse error at line 1' } ),
		} );

		await expect( new RestSparqlQueryRunner( '/rest.php', client ).run( 'SELECT' ) )
			.rejects.toThrow( 'Parse error at line 1' );
	} );

	it( 'throws when a failed query gives no message', async () => {
		const client = clientAnswering( {
			ok: false,
			json: async () => {
				throw new SyntaxError( 'not JSON' );
			},
		} );

		await expect( new RestSparqlQueryRunner( '/rest.php', client ).run( 'SELECT' ) )
			.rejects.toThrow( 'Error running SPARQL query' );
	} );

} );
