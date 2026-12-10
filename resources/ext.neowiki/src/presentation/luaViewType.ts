import type { FrontendRegistrar } from '@/presentation/FrontendRegistrar';
import LuaView from '@/components/Views/LuaView.vue';
import { LUA_VIEW_TYPE, rendersLuaViews } from '@/presentation/viewTypeChoices';

export function registerLuaViewType( registrar: FrontendRegistrar ): void {
	if ( rendersLuaViews() ) {
		registrar.registerViewType( { typeName: LUA_VIEW_TYPE, component: LuaView } );
	}
}
