import { describe, expect, it } from 'vitest';
import { registerLuaViewType } from '@/presentation/luaViewType';
import LuaView from '@/components/Views/LuaView.vue';
import { FrontendRegistrar } from '@/presentation/FrontendRegistrar';
import { TypeSpecificComponentRegistry } from '@/TypeSpecificComponentRegistry';
import { PropertyTypeRegistry } from '@/domain/PropertyType';
import { ViewTypeRegistry } from '@/ViewTypeRegistry';
import { setupMwMock } from '../VueTestHelpers';

function viewTypesRegisteredWhere( luaViews: boolean ): ViewTypeRegistry {
	setupMwMock( { config: { wgNeoWikiLuaViews: luaViews } } );
	const viewTypes = new ViewTypeRegistry();

	registerLuaViewType( new FrontendRegistrar( new TypeSpecificComponentRegistry(), new PropertyTypeRegistry(), viewTypes ) );

	return viewTypes;
}

describe( 'registerLuaViewType', () => {

	it( 'registers the Lua View for the lua View Type where the wiki renders Lua Views', () => {
		expect( viewTypesRegisteredWhere( true ).getComponent( 'lua' ) ).toBe( LuaView );
	} );

	it( 'registers nothing where the wiki renders no Lua Views', () => {
		expect( viewTypesRegisteredWhere( false ).getTypeNames() ).toEqual( [] );
	} );

} );
