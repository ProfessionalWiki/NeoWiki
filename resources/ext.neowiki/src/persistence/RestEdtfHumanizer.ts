import type { EdtfHumanizer } from '@/domain/EdtfHumanizer';
import type { HttpClient } from '@/infrastructure/HttpClient/HttpClient';

/**
 * The most values MediaWiki takes in one multi-value parameter from a user without high API limits.
 */
const VALUES_PER_REQUEST = 50;

interface HumanizedValueJson {
	value: string;
	humanized: string | null;
}

export class RestEdtfHumanizer implements EdtfHumanizer {

	public constructor(
		private readonly mediaWikiRestApiUrl: string,
		private readonly httpClient: HttpClient,
	) {
	}

	/**
	 * A value holding a `|` gets no reading: MediaWiki's REST API splits the parameter on every `|`. No valid EDTF holds
	 * one but for a quirk of the library.
	 */
	public async humanize( values: string[], language: string ): Promise<Map<string, string | null>> {
		const responses = await Promise.all(
			chunksOf( values.filter( ( value ) => !value.includes( '|' ) ), VALUES_PER_REQUEST )
				.map( ( chunk ) => this.humanizeChunk( chunk, language ) ),
		);
		const readings = new Map( values.map( ( value ): [ string, string | null ] => [ value, null ] ) );

		for ( const json of responses.flat() ) {
			readings.set( json.value, json.humanized );
		}

		return readings;
	}

	private async humanizeChunk( values: string[], language: string ): Promise<HumanizedValueJson[]> {
		const params = new URLSearchParams( { value: values.join( '|' ), language } );
		const response = await this.httpClient.get(
			`${ this.mediaWikiRestApiUrl }/neowiki/v0/edtf/humanize?${ params.toString() }`,
		);

		if ( !response.ok ) {
			throw new Error( 'Error humanizing EDTF values' );
		}

		return ( await response.json() as { values: HumanizedValueJson[] } ).values;
	}

}

function chunksOf( values: string[], size: number ): string[][] {
	return Array.from(
		{ length: Math.ceil( values.length / size ) },
		( _, index ) => values.slice( index * size, ( index + 1 ) * size ),
	);
}
