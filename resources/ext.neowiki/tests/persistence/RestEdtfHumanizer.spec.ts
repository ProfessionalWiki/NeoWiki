import { describe, expect, it } from 'vitest';
import { RestEdtfHumanizer } from '@/persistence/RestEdtfHumanizer';
import type { HttpClient } from '@/infrastructure/HttpClient/HttpClient';
import { InMemoryHttpClient } from '@/infrastructure/HttpClient/InMemoryHttpClient';

const REST_URL = '/rest.php';
const ENDPOINT = `${ REST_URL }/neowiki/v0/edtf/humanize`;

/**
 * Answers as the wiki does, splitting `value` on `|` as MediaWiki's REST API does, and records each request.
 */
function newFakeEndpoint(): { httpClient: HttpClient; requestedValues: string[][] } {
	const requestedValues: string[][] = [];

	const get = async ( url: string ): Promise<Response> => {
		const params = new URL( url, 'https://wiki.example' ).searchParams;
		const values = ( params.get( 'value' ) ?? '' ).split( '|' );
		requestedValues.push( values );

		return jsonResponse( {
			values: values.map( ( value ) => ( { value, humanized: `${ value } in ${ params.get( 'language' ) }` } ) ),
		} );
	};

	return { httpClient: { get } as HttpClient, requestedValues };
}

function jsonResponse( body: unknown ): Response {
	return { ok: true, json: async () => body } as Response;
}

describe( 'RestEdtfHumanizer', () => {

	it( 'returns the reading of each value, by value', async () => {
		const humanizer = new RestEdtfHumanizer( REST_URL, new InMemoryHttpClient( {
			[ `${ ENDPOINT }?value=1985%3F%7Cnot-a-date&language=en` ]: jsonResponse( { values: [
				{ value: '1985?', humanized: 'Maybe 1985' },
				{ value: 'not-a-date', humanized: null },
			] } ),
		} ) );

		expect( await humanizer.humanize( [ '1985?', 'not-a-date' ], 'en' ) ).toEqual( new Map( [
			[ '1985?', 'Maybe 1985' ],
			[ 'not-a-date', null ],
		] ) );
	} );

	it( 'asks for no reading of a value that holds a pipe, and reads the others', async () => {
		const endpoint = newFakeEndpoint();

		const readings = await new RestEdtfHumanizer( REST_URL, endpoint.httpClient ).humanize( [ '1985', '{1850,1900|' ], 'de' );

		expect( readings ).toEqual( new Map( [
			[ '1985', '1985 in de' ],
			[ '{1850,1900|', null ],
		] ) );
		expect( endpoint.requestedValues ).toEqual( [ [ '1985' ] ] );
	} );

	it( 'asks for at most 50 values per request', async () => {
		const endpoint = newFakeEndpoint();
		const values = Array.from( { length: 51 }, ( _, index ) => String( 1900 + index ) );

		const readings = await new RestEdtfHumanizer( REST_URL, endpoint.httpClient ).humanize( values, 'en' );

		expect( endpoint.requestedValues.map( ( requested ) => requested.length ) ).toEqual( [ 50, 1 ] );
		expect( readings.get( '1950' ) ).toBe( '1950 in en' );
	} );

	it( 'throws when a request fails', async () => {
		const humanizer = new RestEdtfHumanizer( REST_URL, new InMemoryHttpClient( {
			[ `${ ENDPOINT }?value=1985%3F&language=en` ]: { ok: false, json: async () => ( {} ) } as Response,
		} ) );

		await expect( humanizer.humanize( [ '1985?' ], 'en' ) ).rejects.toThrow( 'Error humanizing EDTF values' );
	} );

} );
