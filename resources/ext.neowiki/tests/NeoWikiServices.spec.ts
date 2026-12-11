import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { NeoWikiServices, Service } from '@/NeoWikiServices';
import { NeoWikiExtension } from '@/NeoWikiExtension';
import { TypeSpecificComponentRegistry } from '@/TypeSpecificComponentRegistry';
import { useSubjectStore } from '@/stores/SubjectStore';

describe( 'NeoWikiServices as a Vue plugin', () => {

	const componentRegistry = new TypeSpecificComponentRegistry();

	beforeEach( () => {
		vi.spyOn( NeoWikiServices, 'getServices' ).mockReturnValue( {
			[ Service.ComponentRegistry ]: componentRegistry,
		} );
	} );

	afterEach( () => {
		vi.restoreAllMocks();
	} );

	it( 'gives the app NeoWiki\'s Pinia stores', () => {
		const store = runInAppUsingNeoWikiServices( () => useSubjectStore() );

		expect( store ).toBe( useSubjectStore( NeoWikiExtension.getInstance().getPinia() ) );
	} );

	it( 'gives the app NeoWiki\'s services', () => {
		const registry = runInAppUsingNeoWikiServices( () => NeoWikiServices.getComponentRegistry() );

		expect( registry ).toBe( componentRegistry );
	} );

} );

function runInAppUsingNeoWikiServices<T>( inSetup: () => T ): T {
	let result: T | undefined;
	const app = createApp( defineComponent( {
		setup() {
			result = inSetup();
			return () => null;
		},
	} ) );

	app.use( NeoWikiServices );
	// Another app's Pinia, activated after this one installed: the app must not depend on the active Pinia.
	setActivePinia( createPinia() );
	app.mount( document.createElement( 'div' ) );
	app.unmount();

	return result as T;
}
