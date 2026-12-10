/**
 * Finds, by name, the Lua modules a Layout of the `lua` View Type can name: those that export a `view` function.
 */
export interface LuaViewModuleSearch {
	searchLuaViewModules( search: string, limit: number ): Promise<string[]>;
}
