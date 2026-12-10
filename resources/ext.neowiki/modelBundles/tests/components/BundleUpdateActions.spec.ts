import { enableAutoUnmount, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BundleUpdateActions from '../../src/components/BundleUpdateActions.vue';
import { chooseFromMenu, createI18nMock, offeredActions, setupMwMock } from '../../../tests/VueTestHelpers.ts';
import { installed } from '../application/builders.ts';

enableAutoUnmount( afterEach );

const URL_SOURCE = 'https://example.org/vocabularies.json';

function mountActions( source: string, availableVersion: string | null ): VueWrapper {
	return mount( BundleUpdateActions, {
		props: { record: installed( [], [], { source } ), availableVersion, primary: false },
		global: { mocks: { $i18n: createI18nMock() }, stubs: { CdxIcon: true } },
	} );
}

describe( 'BundleUpdateActions', () => {

	beforeEach( () => {
		setupMwMock( { functions: [ 'msg', 'util' ] } );
	} );

	afterEach( () => {
		vi.unstubAllGlobals();
	} );

	it( 'offers to update from the URL the bundle was installed from once another version is there', () => {
		expect( [
			offeredActions( mountActions( URL_SOURCE, '1.1' ) ),
			offeredActions( mountActions( URL_SOURCE, null ) ),
		] ).toEqual( [
			[ 'neowiki-bundle-update-from-source', 'neowiki-bundle-more-actionsVocabularies', 'neowiki-bundle-update-from-file', 'neowiki-bundle-install-details' ],
			[ 'neowiki-bundle-more-actionsVocabularies', 'neowiki-bundle-update-from-file', 'neowiki-bundle-install-details' ],
		] );
	} );

	it( 'updates from that URL', async () => {
		const wrapper = mountActions( URL_SOURCE, '1.1' );

		await wrapper.find( 'button' ).trigger( 'click' );

		expect( wrapper.emitted( 'update' ) ).toEqual( [ [ true ] ] );
	} );

	it.each( [ URL_SOURCE, 'file' ] )( 'updates a bundle installed from %s from a file, from its menu', async ( source ) => {
		const wrapper = mountActions( source, null );

		await chooseFromMenu( wrapper, 'neowiki-bundle-more-actionsVocabularies', 'neowiki-bundle-update-from-file' );

		expect( wrapper.emitted( 'update' ) ).toEqual( [ [ false ] ] );
	} );

	it( 'offers a bundle installed from a file the same menu, and no button', () => {
		expect( offeredActions( mountActions( 'file', null ) ) )
			.toEqual( [ 'neowiki-bundle-more-actionsVocabularies', 'neowiki-bundle-update-from-file', 'neowiki-bundle-install-details' ] );
	} );

	it( 'opens the install record from its menu by keyboard', async () => {
		vi.stubGlobal( 'location', { href: '' } );
		const toggle = mountActions( URL_SOURCE, null ).find( 'button[aria-label="neowiki-bundle-more-actionsVocabularies"]' );

		// The first arrow opens the menu, the next two reach its second item.
		for ( const key of [ 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter' ] ) {
			await toggle.trigger( 'keydown', { key } );
		}

		expect( location.href ).toBe( '/wiki/MediaWiki:NeoWiki/Model bundles/Vocabularies.json' );
	} );

	it( 'starts no update when the install record is chosen', async () => {
		vi.stubGlobal( 'location', { href: '' } );
		const wrapper = mountActions( URL_SOURCE, null );

		await chooseFromMenu( wrapper, 'neowiki-bundle-more-actionsVocabularies', 'neowiki-bundle-install-details' );

		expect( wrapper.emitted( 'update' ) ).toBeUndefined();
	} );

} );
