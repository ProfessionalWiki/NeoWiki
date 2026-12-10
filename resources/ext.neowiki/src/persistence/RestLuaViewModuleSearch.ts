import type { LuaViewModuleSearch } from '@/application/LuaViewModuleSearch.ts';
import type { HttpClient } from '@/infrastructure/HttpClient/HttpClient.ts';

export class RestLuaViewModuleSearch implements LuaViewModuleSearch {

	public constructor(
		private readonly mediaWikiRestApiUrl: string,
		private readonly httpClient: HttpClient,
	) {
	}

	public async searchLuaViewModules( search: string, limit: number ): Promise<string[]> {
		const params = new URLSearchParams( { search, limit: String( limit ) } );
		const response = await this.httpClient.get(
			`${ this.mediaWikiRestApiUrl }/neowiki/v0/lua-view-modules?${ params.toString() }`,
		);

		if ( !response.ok ) {
			throw new Error( 'Error searching Lua View modules' );
		}

		return ( await response.json() as { modules: string[] } ).modules;
	}

}
