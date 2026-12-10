import { describe, expect, it } from 'vitest';
import { RestLuaViewPreviewer } from '@/persistence/RestLuaViewPreviewer';
import type { HttpClient } from '@/infrastructure/HttpClient/HttpClient';
import { Layout } from '@/domain/Layout';
import { SubjectId } from '@/domain/SubjectId';
import { newDisplayRules } from '@/TestHelpers';

const REST_URL = '/rest.php';
const STAFF_CARD = new Layout( 'Staff card', 'Person', 'lua', '', newDisplayRules( 'Name', 'Born' ), { module: 'StaffCard' } );

function newEndpoint( response: Response ): { httpClient: HttpClient; requests: { url: string; data: unknown }[] } {
	const requests: { url: string; data: unknown }[] = [];
	const post = async ( url: string, data: unknown ): Promise<Response> => {
		requests.push( { url, data } );
		return response;
	};

	return { httpClient: { post } as HttpClient, requests };
}

describe( 'RestLuaViewPreviewer', () => {

	it( 'sends the Layout as edited, with the Subject, to the Layout\'s preview endpoint', async () => {
		const endpoint = newEndpoint( { ok: true, json: async () => ( { html: '', modules: [], moduleStyles: [] } ) } as Response );

		await new RestLuaViewPreviewer( REST_URL, endpoint.httpClient ).preview( STAFF_CARD, new SubjectId( 's1demo1aaaaaaa1' ) );

		expect( endpoint.requests ).toEqual( [ {
			url: `${ REST_URL }/neowiki/v0/layout/Staff%20card/preview`,
			data: {
				subjectId: 's1demo1aaaaaaa1',
				layout: {
					schema: 'Person',
					type: 'lua',
					displayRules: [ { property: 'Name' }, { property: 'Born' } ],
					settings: { module: 'StaffCard' },
				},
			},
		} ] );
	} );

	it( 'returns the View the wiki renders, with the modules it needs', async () => {
		const preview = { html: '<p>Ada</p>', modules: [ 'ext.cards' ], moduleStyles: [ 'ext.cards.styles' ] };
		const endpoint = newEndpoint( { ok: true, json: async () => preview } as Response );

		expect( await new RestLuaViewPreviewer( REST_URL, endpoint.httpClient ).preview( STAFF_CARD, new SubjectId( 's1demo1aaaaaaa1' ) ) )
			.toEqual( preview );
	} );

	it( 'throws when the wiki renders no View', async () => {
		const endpoint = newEndpoint( { ok: false, json: async () => ( { message: 'Invalid Layout' } ) } as Response );

		await expect( new RestLuaViewPreviewer( REST_URL, endpoint.httpClient ).preview( STAFF_CARD, new SubjectId( 's1demo1aaaaaaa1' ) ) )
			.rejects.toThrow();
	} );

} );
