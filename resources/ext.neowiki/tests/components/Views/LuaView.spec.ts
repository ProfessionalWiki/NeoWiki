import { flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import LuaView from '@/components/Views/LuaView.vue';
import { useLayoutStore } from '@/stores/LayoutStore.ts';
import type { LuaViewPreviewer, RenderedLuaView } from '@/application/LuaViewPreviewer.ts';
import { Layout } from '@/domain/Layout.ts';
import { SubjectId } from '@/domain/SubjectId.ts';
import { Service } from '@/NeoWikiServices.ts';
import { newDisplayRules } from '@/TestHelpers.ts';
import { createI18nMock, setupMwMock } from '../../VueTestHelpers.ts';

const ACME = new SubjectId( 's1demo1aaaaaaa1' );
const OTHER_SUBJECT = new SubjectId( 's1demo1aaaaaaa2' );

function cardShowing( ...properties: string[] ): Layout {
	return new Layout( 'Company card', 'Company', 'lua', '', newDisplayRules( ...properties ), { module: 'CompanyCard' } );
}

/**
 * Renders as the wiki would, naming the Layout's properties, and answers each request when told to.
 */
class FakePreviewer implements LuaViewPreviewer {

	public readonly requests: {
		properties: string[];
		subjectId: string;
		answer: ( view: RenderedLuaView ) => void;
		fail: () => void;
	}[] = [];

	public preview( layout: Layout, subjectId: SubjectId ): Promise<RenderedLuaView> {
		return new Promise( ( resolve, reject ) => {
			this.requests.push( {
				properties: layout.getDisplayRules().map( ( rule ) => rule.property.toString() ),
				subjectId: subjectId.text,
				answer: resolve,
				fail: () => reject( new Error( 'Rendering failed' ) ),
			} );
		} );
	}

	public answer( index: number, modules: string[] = [], moduleStyles: string[] = [] ): void {
		const request = this.requests[ index ];
		request.answer( { html: `<p>Shows ${ request.properties.join( ', ' ) }</p>`, modules, moduleStyles } );
	}

}

describe( 'LuaView', () => {
	let previewer: FakePreviewer;
	let loadModules: ReturnType<typeof vi.fn>;
	let announcedContent: string[];

	beforeEach( () => {
		setupMwMock();
		loadModules = vi.fn();
		announcedContent = [];
		const globals = globalThis as unknown as { mw: { loader: unknown; hook: unknown }; $: unknown };
		globals.mw.loader = { load: loadModules };
		// As MediaWiki's hook registry, keeping what is announced as new page content, and as jQuery, wrapping an element.
		globals.mw.hook = ( name: string ) => ( {
			fire: ( wrapped: Element[] ) => name === 'wikipage.content' && announcedContent.push( wrapped[ 0 ].textContent ?? '' ),
		} );
		globals.$ = ( element: Element ) => [ element ];
		previewer = new FakePreviewer();
		setActivePinia( createPinia() );
	} );

	afterEach( () => {
		vi.useRealTimers();
	} );

	function mountPreview( layout: Layout ): VueWrapper {
		return mountView( { layout } );
	}

	function mountView( layoutProps: { layout?: Layout; layoutName?: string } ): VueWrapper {
		return mount( LuaView, {
			props: { subjectId: ACME, canEditSubject: false, ...layoutProps },
			global: {
				mocks: { $i18n: createI18nMock() },
				provide: { [ Service.LuaViewPreviewer ]: previewer },
			},
		} );
	}

	it( 'shows the View the wiki renders for the Layout its name names, as on a page', async () => {
		useLayoutStore().setLayout( 'Company card', cardShowing( 'Revenue' ) );
		const wrapper = mountView( { layoutName: 'Company card' } );

		previewer.answer( 0 );
		await flushPromises();

		expect( wrapper.text() ).toBe( 'Shows Revenue' );
	} );

	it( 'shows the View the wiki renders for the Layout as edited', async () => {
		const wrapper = mountPreview( cardShowing( 'Founded', 'Revenue' ) );

		previewer.answer( 0 );
		await flushPromises();

		expect( wrapper.text() ).toBe( 'Shows Founded, Revenue' );
	} );

	it( 'renders again for the Layout as last edited, once the edits pause', async () => {
		vi.useFakeTimers();
		const wrapper = mountPreview( cardShowing( 'Founded' ) );
		previewer.answer( 0 );

		await wrapper.setProps( { layout: cardShowing( 'Founded', 'Revenue' ) } );
		await wrapper.setProps( { layout: cardShowing( 'Revenue' ) } );
		await vi.runAllTimersAsync();
		previewer.answer( 1 );
		await flushPromises();

		expect( previewer.requests.map( ( request ) => request.properties ) ).toEqual( [ [ 'Founded' ], [ 'Revenue' ] ] );
		expect( wrapper.text() ).toBe( 'Shows Revenue' );
	} );

	it( 'shows the View asked for last, though one asked for before answers later', async () => {
		vi.useFakeTimers();
		const wrapper = mountPreview( cardShowing( 'Founded' ) );

		await wrapper.setProps( { layout: cardShowing( 'Revenue' ) } );
		await vi.runAllTimersAsync();
		previewer.answer( 1 );
		previewer.answer( 0 );
		await flushPromises();

		expect( wrapper.text() ).toBe( 'Shows Revenue' );
	} );

	it( 'renders the View of another Subject once the preview moves to it', async () => {
		vi.useFakeTimers();
		const wrapper = mountPreview( cardShowing( 'Founded' ) );
		previewer.answer( 0 );

		await wrapper.setProps( { subjectId: OTHER_SUBJECT } );
		await vi.runAllTimersAsync();

		expect( previewer.requests.map( ( request ) => request.subjectId ) ).toEqual( [ ACME.text, OTHER_SUBJECT.text ] );
	} );

	it( 'shows the View again once a render after a failed one succeeds', async () => {
		vi.useFakeTimers();
		const wrapper = mountPreview( cardShowing( 'Founded' ) );
		previewer.requests[ 0 ].fail();
		await flushPromises();

		await wrapper.setProps( { layout: cardShowing( 'Revenue' ) } );
		await vi.runAllTimersAsync();
		previewer.answer( 1 );
		await flushPromises();

		expect( wrapper.text() ).toBe( 'Shows Revenue' );
	} );

	it( 'says so when the wiki renders no View', async () => {
		const wrapper = mountPreview( cardShowing( 'Founded' ) );

		previewer.requests[ 0 ].fail();
		await flushPromises();

		expect( wrapper.text() ).toContain( 'neowiki-lua-view-render-error' );
	} );

	it( 'loads the modules and style modules the View needs', async () => {
		mountPreview( cardShowing( 'Founded' ) );

		previewer.answer( 0, [ 'ext.cards' ], [ 'ext.cards.styles' ] );
		await flushPromises();

		expect( loadModules ).toHaveBeenCalledWith( [ 'ext.cards', 'ext.cards.styles' ] );
	} );

	it( 'announces the View as new page content, so the scripts a page runs on it run on it here too', async () => {
		mountPreview( cardShowing( 'Founded' ) );

		previewer.answer( 0 );
		await flushPromises();

		expect( announcedContent ).toEqual( [ 'Shows Founded' ] );
	} );
} );
