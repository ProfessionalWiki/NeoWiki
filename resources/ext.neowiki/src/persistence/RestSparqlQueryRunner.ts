import type { SparqlQueryRunner, SparqlResults } from '@/application/SparqlQueryRunner';
import type { HttpClient } from '@/infrastructure/HttpClient/HttpClient';

export class RestSparqlQueryRunner implements SparqlQueryRunner {

	public constructor(
		private readonly mediaWikiRestApiUrl: string,
		private readonly httpClient: HttpClient,
	) {
	}

	public async run( query: string ): Promise<SparqlResults> {
		const response = await this.httpClient.post(
			`${ this.mediaWikiRestApiUrl }/neowiki/v0/query/sparql`,
			{ query },
		);

		if ( !response.ok ) {
			throw new Error( await this.failureMessage( response ) );
		}

		return await response.json() as SparqlResults;
	}

	private async failureMessage( response: Response ): Promise<string> {
		try {
			const body = await response.json() as { message?: unknown };
			if ( typeof body.message === 'string' && body.message !== '' ) {
				return body.message;
			}
		} catch ( _error ) {
			// A body that is not JSON says nothing more than the status does.
		}
		return 'Error running SPARQL query';
	}

}
