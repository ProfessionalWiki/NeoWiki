import { flushPromises, mount, VueWrapper, DOMWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import LuaModulePicker from '@/components/LayoutEditor/LuaModulePicker.vue';
import type { LuaViewModuleSearch } from '@/application/LuaViewModuleSearch.ts';
import { Service } from '@/NeoWikiServices.ts';
import { createI18nMock, setupMwMock } from '../../VueTestHelpers.ts';

const MODULES = [ 'Cards', 'CompanyCard', 'Infobox' ];

// As the wiki searches, which also takes the name with the Module namespace typed before it.
const moduleSearch: LuaViewModuleSearch = {
	searchLuaViewModules: async ( search, limit ) => MODULES
		.filter( ( name ) => name.startsWith( search.replace( /^Module:/, '' ) ) )
		.slice( 0, limit ),
};

// Mounted with the real Codex Lookup, which decides when its menu opens and what a pick writes into the field.
describe( 'LuaModulePicker', () => {
	const wrappers: VueWrapper[] = [];

	beforeEach( () => {
		setupMwMock();
		vi.useFakeTimers( { toFake: [ 'setTimeout', 'clearTimeout' ] } );
	} );

	afterEach( () => {
		wrappers.splice( 0 ).forEach( ( wrapper ) => wrapper.unmount() );
		vi.useRealTimers();
	} );

	async function mountPicker( modelValue: string, search: LuaViewModuleSearch = moduleSearch ): Promise<VueWrapper> {
		const wrapper = mount( LuaModulePicker, {
			props: {
				modelValue,
				'onUpdate:modelValue': ( value: string ) => wrapper.setProps( { modelValue: value } ),
			},
			// Attached, as focus opens the menu and jsdom ignores focus on a detached element.
			attachTo: document.body,
			global: {
				mocks: { $i18n: createI18nMock() },
				provide: { [ Service.LuaViewModuleSearch ]: search },
			},
		} );
		wrappers.push( wrapper );
		await flushPromises();
		return wrapper;
	}

	function field( wrapper: VueWrapper ): DOMWrapper<HTMLInputElement> {
		return wrapper.find<HTMLInputElement>( 'input' );
	}

	function takenModule( wrapper: VueWrapper ): unknown {
		return ( wrapper.props() as Record<string, unknown> ).modelValue;
	}

	function lastFound( wrapper: VueWrapper ): unknown {
		const found = wrapper.emitted( 'update:moduleFound' ) ?? [];
		return found[ found.length - 1 ]?.[ 0 ];
	}

	function suggestedModules( wrapper: VueWrapper ): string[] {
		return wrapper.findAll( '.cdx-menu-item__text__label' ).map( ( label ) => label.text() );
	}

	async function focus( wrapper: VueWrapper ): Promise<void> {
		await field( wrapper ).trigger( 'focus' );
		await nextTick();
	}

	async function type( wrapper: VueWrapper, text: string ): Promise<void> {
		await field( wrapper ).setValue( text );
		await vi.runAllTimersAsync();
		await flushPromises();
	}

	it( 'suggests the modules of the wiki when the empty field gets focus', async () => {
		const wrapper = await mountPicker( '' );

		await focus( wrapper );

		expect( suggestedModules( wrapper ) ).toEqual( MODULES );
	} );

	it( 'suggests the modules whose name starts with the text typed', async () => {
		const wrapper = await mountPicker( '' );
		await focus( wrapper );

		await type( wrapper, 'Ca' );

		expect( suggestedModules( wrapper ) ).toEqual( [ 'Cards' ] );
	} );

	it( 'searches once for text typed in quick succession', async () => {
		const searches: string[] = [];
		const wrapper = await mountPicker( '', {
			searchLuaViewModules: async ( search ) => {
				searches.push( search );
				return [];
			},
		} );

		await field( wrapper ).setValue( 'C' );
		await type( wrapper, 'Co' );

		expect( searches ).toEqual( [ '', 'Co' ] );
	} );

	it( 'takes the module picked', async () => {
		const wrapper = await mountPicker( '' );
		await focus( wrapper );
		await type( wrapper, 'Co' );

		await wrapper.find( '[role="option"]' ).trigger( 'click' );
		await flushPromises();

		expect( takenModule( wrapper ) ).toBe( 'CompanyCard' );
		expect( field( wrapper ).element.value ).toBe( 'CompanyCard' );
	} );

	it( 'takes a name typed that names no module yet, and says no module has it', async () => {
		const wrapper = await mountPicker( '' );
		await focus( wrapper );

		await type( wrapper, 'NewCard' );

		expect( takenModule( wrapper ) ).toBe( 'NewCard' );
		expect( wrapper.text() ).toContain( 'neowiki-layout-lua-module-no-results' );
	} );

	it( 'offers its field also where the first search fails', async () => {
		const wrapper = await mountPicker( 'CompanyCard', { searchLuaViewModules: async () => {
			throw new Error( 'down' );
		} } );

		expect( field( wrapper ).element.value ).toBe( 'CompanyCard' );
	} );

	it( 'tells that a module it found has the name it is given', async () => {
		setupMwMock( { config: { wgNamespaceIds: { module: 828 } } } );
		const wrapper = await mountPicker( 'Module:CompanyCard' );

		expect( lastFound( wrapper ) ).toBe( true );
	} );

	it( 'tells that no module it found has the name typed', async () => {
		const wrapper = await mountPicker( 'CompanyCard' );

		await type( wrapper, 'CompanyCar' );

		expect( lastFound( wrapper ) ).toBe( false );
	} );

	it( 'shows the module it is given', async () => {
		const wrapper = await mountPicker( 'CompanyCard' );

		expect( field( wrapper ).element.value ).toBe( 'CompanyCard' );
	} );
} );
