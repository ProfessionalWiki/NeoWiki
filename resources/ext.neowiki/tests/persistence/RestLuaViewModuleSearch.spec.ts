import { describe, expect, it } from 'vitest';
import { RestLuaViewModuleSearch } from '@/persistence/RestLuaViewModuleSearch';
import { InMemoryHttpClient } from '@/infrastructure/HttpClient/InMemoryHttpClient';

const REST_URL = '/rest.php';
const SEARCH_URL = `${ REST_URL }/neowiki/v0/lua-view-modules?search=Company+Card&limit=10`;

function newSearch( response: Response ): RestLuaViewModuleSearch {
	return new RestLuaViewModuleSearch( REST_URL, new InMemoryHttpClient( { [ SEARCH_URL ]: response } ) );
}

describe( 'RestLuaViewModuleSearch', () => {

	it( 'returns the Lua View modules the wiki lists for the text typed', async () => {
		const search = newSearch( { ok: true, json: async () => ( { modules: [ 'Company Card', 'Company Cards' ] } ) } as Response );

		expect( await search.searchLuaViewModules( 'Company Card', 10 ) ).toEqual( [ 'Company Card', 'Company Cards' ] );
	} );

	it( 'throws when the search fails', async () => {
		const search = newSearch( { ok: false, json: async () => ( {} ) } as Response );

		await expect( search.searchLuaViewModules( 'Company Card', 10 ) ).rejects.toThrow( 'Error searching Lua View modules' );
	} );

} );
