import { mount, VueWrapper, flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import MappingsPage from '@/components/MappingsPage/MappingsPage.vue';
import MappingCreatorDialog from '@/components/MappingsPage/MappingCreatorDialog.vue';
import DeletePageDialog from '@/components/common/DeletePageDialog.vue';
import { createI18nMock, findNextPageButton, findPreviousPageButton, setupMwMock } from '../../VueTestHelpers.ts';
import { CdxButton } from '@wikimedia/codex';

interface MappingSummary {
	name: string;
	schemas: string[];
}

const canCreateMappingsRef = ref( false );
const canEditMappingRef = ref( false );
const canDeleteMappingRef = ref( false );
const checkCreatePermissionMock = vi.fn();
const checkEditPermissionMock = vi.fn();
const checkDeletePermissionMock = vi.fn();

let mappingsResponse: { mappings: MappingSummary[]; nextCursor: string | null } = { mappings: [], nextCursor: null };

vi.mock( '@/composables/useMappingPermissions.ts', () => ( {
	useMappingPermissions: () => ( {
		canCreateMappings: canCreateMappingsRef,
		canEditMapping: canEditMappingRef,
		canDeleteMapping: canDeleteMappingRef,
		checkCreatePermission: checkCreatePermissionMock,
		checkEditPermission: checkEditPermissionMock,
		checkDeletePermission: checkDeletePermissionMock,
	} ),
} ) );

const getMappingsMock = vi.fn();

vi.mock( '@/NeoWikiExtension.ts', () => ( {
	NeoWikiExtension: {
		getInstance: () => ( {
			getMediaWiki: () => ( {
				util: { wikiScript: () => '/rest.php' },
			} ),
			newHttpClient: () => ( {
				get: getMappingsMock,
			} ),
		} ),
	},
} ) );

const MappingCreatorDialogStub = {
	template: '<div class="mapping-creator-dialog-stub"></div>',
	props: [ 'open' ],
	emits: [ 'update:open', 'created' ],
};

function findCreateButton( wrapper: VueWrapper ): VueWrapper | undefined {
	return wrapper.findAllComponents( CdxButton )
		.find( ( btn ) => btn.text().includes( 'neowiki-mapping-creator-button' ) );
}

function findEditButtons( wrapper: VueWrapper ): VueWrapper[] {
	return wrapper.findAllComponents( CdxButton )
		.filter( ( btn ) => btn.attributes( 'aria-label' ) === 'neowiki-edit-mapping' );
}

function findDeleteButtons( wrapper: VueWrapper ): VueWrapper[] {
	return wrapper.findAllComponents( CdxButton )
		.filter( ( btn ) => btn.attributes( 'aria-label' ) === 'neowiki-mapping-delete' );
}

function fullPage(): MappingSummary[] {
	return Array.from( { length: 10 }, ( _value, index ) => ( { name: `Mapping${ index }`, schemas: [] } ) );
}

function mountComponent( summaries: MappingSummary[] = [], nextCursor: string | null = null ): VueWrapper {
	mappingsResponse = {
		mappings: summaries,
		nextCursor: nextCursor,
	};
	setupMwMock( {
		functions: [ 'msg', 'util', 'message', 'notify' ],
		messages: { 'neowiki-mappings-schema-count': ( count: string ) => `(${ count })` },
	} );

	return mount( MappingsPage, {
		global: {
			mocks: { $i18n: createI18nMock() },
			stubs: {
				MappingCreatorDialog: MappingCreatorDialogStub,
				DeletePageDialog: true,
				CdxIcon: true,
			},
		},
	} );
}

describe( 'MappingsPage', () => {
	beforeEach( () => {
		canCreateMappingsRef.value = false;
		canEditMappingRef.value = false;
		canDeleteMappingRef.value = false;
		checkCreatePermissionMock.mockClear();
		checkEditPermissionMock.mockClear();
		checkDeletePermissionMock.mockClear();
		mappingsResponse = { mappings: [], nextCursor: null };
		getMappingsMock.mockReset().mockImplementation( async () => ( {
			ok: true,
			json: () => Promise.resolve( mappingsResponse ),
		} ) );
	} );

	afterEach( () => {
		vi.restoreAllMocks();
	} );

	it( 'links each mapped schema name to its Schema page and shows the count', async () => {
		const wrapper = mountComponent( [
			{ name: 'EDM', schemas: [ 'Artist', 'Artwork', 'City', 'Person' ] },
		] );
		await flushPromises();

		const firstSchema = wrapper.find( 'a[href="/wiki/Schema:Artist"]' );
		expect( firstSchema.exists() ).toBe( true );
		expect( firstSchema.text() ).toBe( 'Artist' );
		expect( wrapper.find( 'a[href="/wiki/Schema:Person"]' ).exists() ).toBe( true );
		expect( wrapper.text() ).toContain( '(4)' );
		expect( wrapper.text() ).toContain( 'Artist, Artwork' );
	} );

	it( 'renders "None" instead of a count for a mapping with no mapped schemas', async () => {
		const wrapper = mountComponent( [
			{ name: 'Empty', schemas: [] },
		] );
		await flushPromises();

		const none = wrapper.find( '.ext-neowiki-mappings-page__empty-value' );
		expect( none.exists() ).toBe( true );
		expect( none.text() ).toBe( 'neowiki-mappings-schemas-none' );
		expect( wrapper.text() ).not.toContain( '(0)' );
	} );

	it( 'links the mapping name to its Mapping page', async () => {
		const wrapper = mountComponent( [
			{ name: 'EDM', schemas: [ 'Person' ] },
		] );
		await flushPromises();

		const link = wrapper.find( 'a[href="/wiki/Mapping:EDM"]' );
		expect( link.exists() ).toBe( true );
		expect( link.text() ).toBe( 'EDM' );
	} );

	it( 'renders one row per mapping when several are returned', async () => {
		const wrapper = mountComponent( [
			{ name: 'EDM', schemas: [ 'Person' ] },
			{ name: 'Dublin Core', schemas: [ 'Manuscript' ] },
		] );
		await flushPromises();

		expect( wrapper.find( 'a[href="/wiki/Mapping:EDM"]' ).exists() ).toBe( true );
		expect( wrapper.find( 'a[href="/wiki/Mapping:Dublin Core"]' ).exists() ).toBe( true );
	} );

	it( 'shows the empty state when there are no mappings', async () => {
		const wrapper = mountComponent( [] );
		await flushPromises();

		expect( wrapper.text() ).toContain( 'neowiki-mappings-empty' );
		expect( wrapper.text() ).not.toContain( 'neowiki-mappings-load-error' );
	} );

	it.each( [
		[ 'the server answers with an error', () => Promise.resolve( { ok: false, status: 500 } ) ],
		[ 'no response arrives', () => Promise.reject( new TypeError( 'Failed to fetch' ) ) ],
	] )( 'says the Mappings could not be loaded when %s', async ( _case, respond ) => {
		vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
		getMappingsMock.mockImplementation( respond );
		const wrapper = mountComponent();
		await flushPromises();

		expect( wrapper.text() ).toContain( 'neowiki-mappings-load-error' );
		expect( wrapper.text() ).not.toContain( 'neowiki-mappings-empty' );
		expect( wrapper.find( '[role="progressbar"]' ).exists() ).toBe( false );
	} );

	it( 'says only that the Mappings are loading while they load', async () => {
		getMappingsMock.mockReturnValue( new Promise( () => {
			// Never lands.
		} ) );
		const wrapper = mountComponent();
		await flushPromises();

		expect( wrapper.find( '[role="progressbar"]' ).exists() ).toBe( true );
		expect( wrapper.text() ).not.toContain( 'neowiki-mappings-empty' );
		expect( wrapper.text() ).not.toContain( 'neowiki-mappings-load-error' );
	} );

	it( 'keeps the table body that the loading bar needs to be visible', async () => {
		getMappingsMock.mockReturnValue( new Promise( () => {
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
		getMappingsMock.mockResolvedValue( { ok: false, status: 500 } );

		await findNextPageButton( wrapper ).trigger( 'click' );
		await flushPromises();

		expect( wrapper.text() ).toContain( 'neowiki-mappings-load-error' );
		expect( wrapper.text() ).not.toContain( 'Mapping0' );
	} );

	it( 'goes back to the previous page after a page that could not be loaded', async () => {
		vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
		const wrapper = mountComponent( fullPage(), 'next-page-cursor' );
		await flushPromises();
		getMappingsMock.mockResolvedValueOnce( { ok: false, status: 500 } );
		await findNextPageButton( wrapper ).trigger( 'click' );
		await flushPromises();

		await findPreviousPageButton( wrapper ).trigger( 'click' );
		await flushPromises();

		expect( wrapper.text() ).toContain( 'Mapping0' );
		expect( wrapper.text() ).not.toContain( 'neowiki-mappings-load-error' );
	} );

	it( 'offers no next page after a page that could not be loaded, also when the total is known', async () => {
		vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
		const wrapper = mountComponent( fullPage(), 'next-page-cursor' );
		await flushPromises();
		await findNextPageButton( wrapper ).trigger( 'click' );
		await flushPromises();
		mappingsResponse = { mappings: [ { name: 'EDM', schemas: [] } ], nextCursor: null };
		await findNextPageButton( wrapper ).trigger( 'click' );
		await flushPromises();
		getMappingsMock.mockResolvedValueOnce( { ok: false, status: 500 } );

		await findPreviousPageButton( wrapper ).trigger( 'click' );
		await flushPromises();

		expect( findNextPageButton( wrapper ).attributes( 'disabled' ) ).toBeDefined();
	} );

	it( 'shows no pager when the first page could not be loaded', async () => {
		vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
		getMappingsMock.mockResolvedValue( { ok: false, status: 500 } );
		const wrapper = mountComponent();
		await flushPromises();

		expect( wrapper.find( '.cdx-table-pager' ).exists() ).toBe( false );
	} );

	it( 'keeps the Mappings listed when an earlier request fails after a later one', async () => {
		vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
		let failNextPage: () => void = () => undefined;
		const wrapper = mountComponent( fullPage(), 'next-page-cursor' );
		await flushPromises();
		getMappingsMock.mockReturnValueOnce( new Promise( ( _resolve, reject ) => {
			failNextPage = () => reject( new TypeError( 'Failed to fetch' ) );
		} ) );
		await findNextPageButton( wrapper ).trigger( 'click' );
		mappingsResponse = { mappings: [ { name: 'EDM', schemas: [] } ], nextCursor: null };
		await findPreviousPageButton( wrapper ).trigger( 'click' );
		await flushPromises();

		failNextPage();
		await flushPromises();

		expect( wrapper.text() ).toContain( 'EDM' );
		expect( wrapper.text() ).not.toContain( 'neowiki-mappings-load-error' );
	} );

	it( 'disables next when a full page ends the listing', async () => {
		// A listing that ends exactly on a page boundary returns a full page with a null cursor.
		// CdxTable's indeterminate mode would keep next enabled (its heuristic is a short page), so
		// the component must switch the table to a known total.
		const wrapper = mountComponent(
			Array.from( { length: 10 }, ( _value, index ) => (
				{ name: `Mapping${ index }`, schemas: [] }
			) ),
		);
		await flushPromises();

		const nextButton = findNextPageButton( wrapper );

		expect( nextButton.attributes( 'disabled' ) ).toBeDefined();
		expect( wrapper.text() ).toContain( 'of 10' );
	} );

	it( 'keeps next enabled while the listing continues', async () => {
		// A full page (the default size) with a non-null cursor means more rows follow. The
		// component must leave totalRows undefined so CdxTable stays in its indeterminate mode
		// (next enabled, "of many" label); a known total here would wrongly disable next and hide
		// the remaining pages.
		const wrapper = mountComponent(
			Array.from( { length: 10 }, ( _value, index ) => (
				{ name: `Mapping${ index }`, schemas: [] }
			) ),
			'next-page-cursor',
		);
		await flushPromises();

		const nextButton = findNextPageButton( wrapper );

		expect( nextButton.attributes( 'disabled' ) ).toBeUndefined();
		expect( wrapper.text() ).toContain( 'of many' );
	} );

	it( 'shows the create button when the user may create mappings', async () => {
		canCreateMappingsRef.value = true;
		const wrapper = mountComponent();
		await flushPromises();

		expect( findCreateButton( wrapper ) ).toBeDefined();
	} );

	it( 'hides the create button without create permission', async () => {
		canCreateMappingsRef.value = false;
		const wrapper = mountComponent();
		await flushPromises();

		expect( findCreateButton( wrapper ) ).toBeUndefined();
	} );

	it( 'opens the creator dialog when the create button is clicked', async () => {
		canCreateMappingsRef.value = true;
		const wrapper = mountComponent();
		await flushPromises();

		expect( wrapper.findComponent( MappingCreatorDialog ).props( 'open' ) ).toBe( false );

		await findCreateButton( wrapper )!.trigger( 'click' );

		expect( wrapper.findComponent( MappingCreatorDialog ).props( 'open' ) ).toBe( true );
	} );

	it( 'does not render the creator dialog without create permission', async () => {
		canCreateMappingsRef.value = false;
		const wrapper = mountComponent();
		await flushPromises();

		expect( wrapper.findComponent( MappingCreatorDialog ).exists() ).toBe( false );
	} );

	it( 'shows edit and delete buttons when the user may edit and delete mappings', async () => {
		canEditMappingRef.value = true;
		canDeleteMappingRef.value = true;
		const wrapper = mountComponent( [
			{ name: 'EDM', schemas: [ 'Person' ] },
			{ name: 'Dublin Core', schemas: [ 'Manuscript' ] },
		] );
		await flushPromises();

		expect( findEditButtons( wrapper ) ).toHaveLength( 2 );
		expect( findDeleteButtons( wrapper ) ).toHaveLength( 2 );
	} );

	it( 'labels each row icon button with a title', async () => {
		canEditMappingRef.value = true;
		canDeleteMappingRef.value = true;
		const wrapper = mountComponent( [
			{ name: 'EDM', schemas: [ 'Person' ] },
		] );
		await flushPromises();

		expect( findEditButtons( wrapper )[ 0 ].attributes( 'title' ) ).toBe( 'neowiki-edit-mapping' );
		expect( findDeleteButtons( wrapper )[ 0 ].attributes( 'title' ) ).toBe( 'neowiki-mapping-delete' );
	} );

	it( 'hides the delete button when the user cannot delete, even with edit permission', async () => {
		canEditMappingRef.value = true;
		canDeleteMappingRef.value = false;
		const wrapper = mountComponent( [
			{ name: 'EDM', schemas: [ 'Person' ] },
		] );
		await flushPromises();

		expect( findEditButtons( wrapper ) ).toHaveLength( 1 );
		expect( findDeleteButtons( wrapper ) ).toHaveLength( 0 );
	} );

	it( 'shows the delete button on delete permission independently of edit permission', async () => {
		canEditMappingRef.value = false;
		canDeleteMappingRef.value = true;
		const wrapper = mountComponent( [
			{ name: 'EDM', schemas: [ 'Person' ] },
		] );
		await flushPromises();

		expect( findEditButtons( wrapper ) ).toHaveLength( 0 );
		expect( findDeleteButtons( wrapper ) ).toHaveLength( 1 );
	} );

	it( 'hides edit and delete buttons without edit permission', async () => {
		canEditMappingRef.value = false;
		const wrapper = mountComponent( [
			{ name: 'EDM', schemas: [ 'Person' ] },
		] );
		await flushPromises();

		expect( findEditButtons( wrapper ) ).toHaveLength( 0 );
		expect( findDeleteButtons( wrapper ) ).toHaveLength( 0 );
	} );

	it( 'opens the delete confirmation for the clicked mapping', async () => {
		canDeleteMappingRef.value = true;
		const wrapper = mountComponent( [
			{ name: 'EDM', schemas: [ 'Person' ] },
		] );
		await flushPromises();

		await findDeleteButtons( wrapper )[ 0 ].trigger( 'click' );

		const dialog = wrapper.findComponent( DeletePageDialog );
		expect( dialog.props( 'open' ) ).toBe( true );
		expect( dialog.props( 'pageTitle' ) ).toBe( 'Mapping:EDM' );
		expect( dialog.props( 'displayName' ) ).toBe( 'EDM' );
		expect( dialog.props( 'typeLabel' ) ).toBe( 'neowiki-mapping-noun' );
	} );

	it( 'navigates to the raw-JSON edit view when the edit button is clicked', async () => {
		const hrefSetter = vi.fn();
		Object.defineProperty( window, 'location', {
			configurable: true,
			value: { set href( value: string ) {
				hrefSetter( value );
			} },
		} );

		canEditMappingRef.value = true;
		const wrapper = mountComponent( [
			{ name: 'EDM', schemas: [ 'Person' ] },
		] );
		await flushPromises();

		await findEditButtons( wrapper )[ 0 ].trigger( 'click' );

		expect( hrefSetter ).toHaveBeenCalledWith( '/wiki/Mapping:EDM?action=edit' );
	} );
} );
