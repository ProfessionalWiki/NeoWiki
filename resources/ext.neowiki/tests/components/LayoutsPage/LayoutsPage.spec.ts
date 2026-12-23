import { mount, VueWrapper, flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import LayoutsPage from '@/components/LayoutsPage/LayoutsPage.vue';
import DeletePageDialog from '@/components/common/DeletePageDialog.vue';
import LayoutEditorDialog from '@/components/LayoutEditor/LayoutEditorDialog.vue';
import { createI18nMock, findNextPageButton, findPreviousPageButton, setupMwMock } from '../../VueTestHelpers.ts';
import { CdxButton } from '@wikimedia/codex';
import { Service } from '@/NeoWikiServices.ts';
import { useLayoutStore } from '@/stores/LayoutStore.ts';
import { Layout } from '@/domain/Layout.ts';

interface LayoutSummary {
	name: string;
	schema: string;
	type: string;
	description: string;
	ruleCount: number;
}

function newLayout( name: string ): Layout {
	return new Layout( name, 'Company', 'infobox', '', [], {} );
}

const canCreateLayoutsRef = ref( false );
const canEditLayoutRef = ref( false );
const checkCreatePermissionMock = vi.fn();
const checkEditPermissionMock = vi.fn();

let layoutsResponse: { layouts: LayoutSummary[]; nextCursor: string | null } = { layouts: [], nextCursor: null };
let pinia: ReturnType<typeof createPinia>;
let layoutStore: ReturnType<typeof useLayoutStore>;

vi.mock( '@/composables/useLayoutPermissions.ts', () => ( {
	useLayoutPermissions: () => ( {
		canCreateLayouts: canCreateLayoutsRef,
		canEditLayout: canEditLayoutRef,
		checkCreatePermission: checkCreatePermissionMock,
		checkEditPermission: checkEditPermissionMock,
	} ),
} ) );

// The store is real (backed by Pinia) so removeLayout/getLayout exercise their actual
// semantics. The editor reads through the repository, which is mocked here so the edit
// path never reaches the network.
const getLayoutMock = vi.fn();

const getLayoutsMock = vi.fn();

vi.mock( '@/NeoWikiExtension.ts', () => ( {
	NeoWikiExtension: {
		getInstance: () => ( {
			getMediaWiki: () => ( {
				util: { wikiScript: () => '/rest.php' },
			} ),
			newHttpClient: () => ( {
				get: getLayoutsMock,
			} ),
		} ),
	},
} ) );

function findEditButtons( wrapper: VueWrapper ): VueWrapper[] {
	return wrapper.findAllComponents( CdxButton )
		.filter( ( btn ) => btn.attributes( 'aria-label' ) === 'neowiki-edit-layout' );
}

function findDeleteButtons( wrapper: VueWrapper ): VueWrapper[] {
	return wrapper.findAllComponents( CdxButton )
		.filter( ( btn ) => btn.attributes( 'aria-label' ) === 'neowiki-layout-delete' );
}

function fullPage(): LayoutSummary[] {
	return Array.from( { length: 10 }, ( _value, index ) => ( {
		name: `Layout${ index }`,
		schema: 'Person',
		type: 'infobox',
		description: '',
		ruleCount: 0,
	} ) );
}

function mountComponent( summaries: LayoutSummary[] = [], nextCursor: string | null = null ): VueWrapper {
	layoutsResponse = {
		layouts: summaries,
		nextCursor: nextCursor,
	};
	setupMwMock( { functions: [ 'msg', 'util', 'message', 'notify' ] } );

	return mount( LayoutsPage, {
		global: {
			plugins: [ pinia ],
			mocks: { $i18n: createI18nMock() },
			provide: {
				[ Service.LayoutRepository ]: { getLayout: getLayoutMock },
			},
			stubs: {
				LayoutCreatorDialog: true,
				LayoutEditorDialog: true,
				DeletePageDialog: true,
				CdxIcon: true,
			},
		},
	} );
}

const sampleLayout: LayoutSummary = {
	name: 'CompanyOverview',
	schema: 'Company',
	type: 'infobox',
	description: 'Overview',
	ruleCount: 0,
};

describe( 'LayoutsPage', () => {
	beforeEach( () => {
		canCreateLayoutsRef.value = false;
		canEditLayoutRef.value = false;
		checkCreatePermissionMock.mockClear();
		checkEditPermissionMock.mockClear();
		getLayoutMock.mockReset();
		layoutsResponse = { layouts: [], nextCursor: null };
		getLayoutsMock.mockReset().mockImplementation( async () => ( {
			ok: true,
			json: () => Promise.resolve( layoutsResponse ),
		} ) );

		pinia = createPinia();
		setActivePinia( pinia );
		layoutStore = useLayoutStore();
	} );

	afterEach( () => {
		vi.restoreAllMocks();
	} );

	it( 'links each layout name to its Layout page', async () => {
		const wrapper = mountComponent( [ sampleLayout ] );
		await flushPromises();

		const link = wrapper.find( 'a[href="/wiki/Layout:CompanyOverview"]' );
		expect( link.exists() ).toBe( true );
		expect( link.text() ).toBe( 'CompanyOverview' );
	} );

	it( 'shows edit and delete buttons when the user may edit layouts', async () => {
		canEditLayoutRef.value = true;
		const wrapper = mountComponent( [ sampleLayout ] );
		await flushPromises();

		expect( findEditButtons( wrapper ) ).toHaveLength( 1 );
		expect( findDeleteButtons( wrapper ) ).toHaveLength( 1 );
	} );

	it( 'hides edit and delete buttons without edit permission', async () => {
		canEditLayoutRef.value = false;
		const wrapper = mountComponent( [ sampleLayout ] );
		await flushPromises();

		expect( findEditButtons( wrapper ) ).toHaveLength( 0 );
		expect( findDeleteButtons( wrapper ) ).toHaveLength( 0 );
	} );

	it( 'labels each row icon button with a title', async () => {
		canEditLayoutRef.value = true;
		const wrapper = mountComponent( [ sampleLayout ] );
		await flushPromises();

		expect( findEditButtons( wrapper )[ 0 ].attributes( 'title' ) ).toBe( 'neowiki-edit-layout' );
		expect( findDeleteButtons( wrapper )[ 0 ].attributes( 'title' ) ).toBe( 'neowiki-layout-delete' );
	} );

	it( 'opens the delete confirmation for the clicked layout', async () => {
		canEditLayoutRef.value = true;
		const wrapper = mountComponent( [ sampleLayout ] );
		await flushPromises();

		await findDeleteButtons( wrapper )[ 0 ].trigger( 'click' );

		const dialog = wrapper.findComponent( DeletePageDialog );
		expect( dialog.props( 'open' ) ).toBe( true );
		expect( dialog.props( 'pageTitle' ) ).toBe( 'Layout:CompanyOverview' );
		expect( dialog.props( 'displayName' ) ).toBe( 'CompanyOverview' );
		expect( dialog.props( 'typeLabel' ) ).toBe( 'neowiki-layout-noun' );
	} );

	it( 'removes the deleted layout from the store and refetches the list', async () => {
		canEditLayoutRef.value = true;
		const wrapper = mountComponent( [ sampleLayout ] );
		await flushPromises();

		layoutStore.setLayout( 'CompanyOverview', newLayout( 'CompanyOverview' ) );

		await findDeleteButtons( wrapper )[ 0 ].trigger( 'click' );

		// A different fixture than the initial mount proves the @deleted handler
		// actually refetched rather than just closing the dialog.
		layoutsResponse = { layouts: [
			{ name: 'Warehouse', schema: 'Company', type: 'infobox', description: '', ruleCount: 0 },
		], nextCursor: null };

		wrapper.findComponent( DeletePageDialog ).vm.$emit( 'deleted' );
		await flushPromises();

		expect( layoutStore.getLayout( 'CompanyOverview' ) ).toBeUndefined();
		expect( wrapper.text() ).toContain( 'Warehouse' );
		expect( wrapper.find( 'a[href="/wiki/Layout:CompanyOverview"]' ).exists() ).toBe( false );
	} );

	it( 'opens the editor on the layout fetched from the repository', async () => {
		canEditLayoutRef.value = true;
		// A description the store copy does not have, so the assertion can only pass if the
		// dialog received the repository's layout rather than a registry read.
		const fetched = new Layout( 'CompanyOverview', 'Company', 'infobox', 'from the repository', [], {} );
		getLayoutMock.mockResolvedValue( fetched );
		layoutStore.setLayout( 'CompanyOverview', newLayout( 'CompanyOverview' ) );
		const wrapper = mountComponent( [ sampleLayout ] );
		await flushPromises();

		await findEditButtons( wrapper )[ 0 ].trigger( 'click' );
		await flushPromises();

		expect( getLayoutMock ).toHaveBeenCalledWith( 'CompanyOverview' );
		const dialog = wrapper.findComponent( LayoutEditorDialog );
		expect( dialog.props( 'open' ) ).toBe( true );
		expect( dialog.props( 'initialLayout' ) ).toStrictEqual( fetched );
	} );

	it( 'reports a failed layout fetch instead of opening the editor', async () => {
		canEditLayoutRef.value = true;
		getLayoutMock.mockRejectedValue( new Error( 'Unknown layout: CompanyOverview' ) );
		const wrapper = mountComponent( [ sampleLayout ] );
		await flushPromises();

		await findEditButtons( wrapper )[ 0 ].trigger( 'click' );
		await flushPromises();

		expect( wrapper.findComponent( LayoutEditorDialog ).exists() ).toBe( false );
		expect( mw.notify ).toHaveBeenCalledWith( 'Unknown layout: CompanyOverview', { type: 'error' } );
	} );

	it.each( [
		[ 'the server answers with an error', () => Promise.resolve( { ok: false, status: 500 } ) ],
		[ 'no response arrives', () => Promise.reject( new TypeError( 'Failed to fetch' ) ) ],
	] )( 'says the Layouts could not be loaded when %s', async ( _case, respond ) => {
		vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
		getLayoutsMock.mockImplementation( respond );
		const wrapper = mountComponent();
		await flushPromises();

		expect( wrapper.text() ).toContain( 'neowiki-layouts-load-error' );
		expect( wrapper.text() ).not.toContain( 'neowiki-layouts-empty' );
		expect( wrapper.find( '[role="progressbar"]' ).exists() ).toBe( false );
	} );

	it( 'shows the empty state when there are no layouts', async () => {
		const wrapper = mountComponent();
		await flushPromises();

		expect( wrapper.text() ).toContain( 'neowiki-layouts-empty' );
		expect( wrapper.text() ).not.toContain( 'neowiki-layouts-load-error' );
	} );

	it( 'says only that the Layouts are loading while they load', async () => {
		getLayoutsMock.mockReturnValue( new Promise( () => {
			// Never lands.
		} ) );
		const wrapper = mountComponent();
		await flushPromises();

		expect( wrapper.find( '[role="progressbar"]' ).exists() ).toBe( true );
		expect( wrapper.text() ).not.toContain( 'neowiki-layouts-empty' );
		expect( wrapper.text() ).not.toContain( 'neowiki-layouts-load-error' );
	} );

	it( 'keeps the table body that the loading bar needs to be visible', async () => {
		getLayoutsMock.mockReturnValue( new Promise( () => {
			// Never lands.
		} ) );
		const wrapper = mountComponent();
		await flushPromises();

		expect( wrapper.find( 'tbody' ).exists() ).toBe( true );
	} );

	it( 'replaces the rows with the load error when the next page could not be loaded', async () => {
		vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
		const wrapper = mountComponent( fullPage(), 'next-page-cursor' );
		await flushPromises();
		getLayoutsMock.mockResolvedValue( { ok: false, status: 500 } );

		await findNextPageButton( wrapper ).trigger( 'click' );
		await flushPromises();

		expect( wrapper.text() ).toContain( 'neowiki-layouts-load-error' );
		expect( wrapper.text() ).not.toContain( 'Layout0' );
	} );

	it( 'goes back to the previous page after a page that could not be loaded', async () => {
		vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
		const wrapper = mountComponent( fullPage(), 'next-page-cursor' );
		await flushPromises();
		getLayoutsMock.mockResolvedValueOnce( { ok: false, status: 500 } );
		await findNextPageButton( wrapper ).trigger( 'click' );
		await flushPromises();

		await findPreviousPageButton( wrapper ).trigger( 'click' );
		await flushPromises();

		expect( wrapper.text() ).toContain( 'Layout0' );
		expect( wrapper.text() ).not.toContain( 'neowiki-layouts-load-error' );
	} );

	it( 'offers no next page after a page that could not be loaded, also when the total is known', async () => {
		vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
		const wrapper = mountComponent( fullPage(), 'next-page-cursor' );
		await flushPromises();
		await findNextPageButton( wrapper ).trigger( 'click' );
		await flushPromises();
		layoutsResponse = { layouts: [ sampleLayout ], nextCursor: null };
		await findNextPageButton( wrapper ).trigger( 'click' );
		await flushPromises();
		getLayoutsMock.mockResolvedValueOnce( { ok: false, status: 500 } );

		await findPreviousPageButton( wrapper ).trigger( 'click' );
		await flushPromises();

		expect( findNextPageButton( wrapper ).attributes( 'disabled' ) ).toBeDefined();
	} );

	it( 'shows no pager when the first page could not be loaded', async () => {
		vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
		getLayoutsMock.mockResolvedValue( { ok: false, status: 500 } );
		const wrapper = mountComponent();
		await flushPromises();

		expect( wrapper.find( '.cdx-table-pager' ).exists() ).toBe( false );
	} );

	it( 'keeps the Layouts listed when an earlier request fails after a later one', async () => {
		vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
		let failNextPage: () => void = () => undefined;
		const wrapper = mountComponent( fullPage(), 'next-page-cursor' );
		await flushPromises();
		getLayoutsMock.mockReturnValueOnce( new Promise( ( _resolve, reject ) => {
			failNextPage = () => reject( new TypeError( 'Failed to fetch' ) );
		} ) );
		await findNextPageButton( wrapper ).trigger( 'click' );
		layoutsResponse = { layouts: [ sampleLayout ], nextCursor: null };
		await findPreviousPageButton( wrapper ).trigger( 'click' );
		await flushPromises();

		failNextPage();
		await flushPromises();

		expect( wrapper.text() ).toContain( 'CompanyOverview' );
		expect( wrapper.text() ).not.toContain( 'neowiki-layouts-load-error' );
	} );

	it( 'disables next when a full page ends the listing', async () => {
		// A listing that ends exactly on a page boundary returns a full page with a null cursor.
		// CdxTable's indeterminate mode would keep next enabled (its heuristic is a short page), so
		// the component must switch the table to a known total.
		const wrapper = mountComponent( fullPage(), null );
		await flushPromises();

		const nextButton = findNextPageButton( wrapper );

		expect( nextButton.attributes( 'disabled' ) ).toBeDefined();
		expect( wrapper.text() ).toContain( 'of 10' );
	} );

	it( 'keeps next enabled while the listing continues', async () => {
		// A full page with a non-null cursor means more rows follow. The component must leave
		// totalRows undefined so CdxTable stays in its indeterminate mode (next enabled, "of many"
		// label); a known total here would wrongly disable next and hide the remaining pages.
		const wrapper = mountComponent( fullPage(), 'next-page-cursor' );
		await flushPromises();

		const nextButton = findNextPageButton( wrapper );

		expect( nextButton.attributes( 'disabled' ) ).toBeUndefined();
		expect( wrapper.text() ).toContain( 'of many' );
	} );
} );
