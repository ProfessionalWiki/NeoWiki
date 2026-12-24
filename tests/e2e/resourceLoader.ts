import type { Page } from '@playwright/test';

export type MediaWikiGlobal = {
	config: { get: ( name: string ) => string[] | null };
	loader: { getState: ( moduleName: string ) => string | null };
};

export async function moduleState( page: Page, moduleName: string ): Promise<string | null> {
	return page.evaluate(
		( name ) => ( window as unknown as { mw: MediaWikiGlobal } ).mw.loader.getState( name ),
		moduleName
	);
}
