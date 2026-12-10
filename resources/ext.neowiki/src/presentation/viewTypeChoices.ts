import type { ViewTypeRegistry } from '@/ViewTypeRegistry.ts';

export const LUA_VIEW_TYPE = 'lua';
export const LUA_MODULE_SETTING = 'module';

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

export function luaModuleOf( settings: Record<string, unknown> ): string {
	const module = settings[ LUA_MODULE_SETTING ];

	return typeof module === 'string' ? module : '';
}
