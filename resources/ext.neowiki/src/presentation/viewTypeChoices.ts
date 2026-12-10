import type { ViewTypeRegistry } from '@/ViewTypeRegistry.ts';

export const LUA_VIEW_TYPE = 'lua';
export const LUA_MODULE_SETTING = 'module';

const MODULE_NAMESPACE = 828;

export function rendersLuaViews(): boolean {
	return mw.config.get( 'wgNeoWikiLuaViews' ) === true;
}

/**
 * The View Types registered, and the one a Layout has, also where the wiki offers it no more.
 */
export function selectableViewTypes( registry: ViewTypeRegistry, layoutViewType?: string ): string[] {
	return [ ...new Set( [ ...registry.getTypeNames(), ...( layoutViewType === undefined ? [] : [ layoutViewType ] ) ] ) ];
}

export function lacksLuaModule( viewType: string, module: string ): boolean {
	return viewType === LUA_VIEW_TYPE && module.trim() === '';
}

/**
 * The settings given with the module a `lua` Layout names. The other settings are the View Type's own.
 */
export function settingsWithLuaModule( viewType: string, module: string, settings: Record<string, unknown> ): Record<string, unknown> {
	return viewType === LUA_VIEW_TYPE ? { ...settings, [ LUA_MODULE_SETTING ]: module.trim() } : settings;
}

/**
 * The page name in the Module namespace that a module name names, read as the wiki reads a title: without the Module
 * namespace typed before it, with spaces for underscores, and with a capital first letter unless the namespace is
 * case-sensitive.
 */
export function luaModulePageName( name: string ): string {
	let pageName = name.replace( /_/g, ' ' ).trim();
	const colon = pageName.indexOf( ':' );
	const namespaceIds = ( mw.config.get( 'wgNamespaceIds' ) ?? {} ) as Record<string, number>;

	if ( colon !== -1 && namespaceIds[ pageName.slice( 0, colon ).trim().toLowerCase().replace( / /g, '_' ) ] === MODULE_NAMESPACE ) {
		pageName = pageName.slice( colon + 1 ).trim();
	}

	const caseSensitive = ( ( mw.config.get( 'wgCaseSensitiveNamespaces' ) ?? [] ) as number[] ).includes( MODULE_NAMESPACE );

	return caseSensitive ? pageName : pageName.charAt( 0 ).toUpperCase() + pageName.slice( 1 );
}

export function luaModuleOf( settings: Record<string, unknown> ): string {
	const module = settings[ LUA_MODULE_SETTING ];

	return typeof module === 'string' ? module : '';
}
