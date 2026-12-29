import { enableAutoUnmount, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BundleActions from '../../src/components/BundleActions.vue';
import { chooseFromMenu, createI18nMock, offeredActions, setupMwMock } from '../../../tests/VueTestHelpers.ts';
import { installed } from '../application/builders.ts';

enableAutoUnmount( afterEach );

function mountActions( availableVersion: string | null ): VueWrapper {
	return mount( BundleActions, {
		props: { record: installed( [] ), availableVersion, primary: false, canUninstall: false },
		global: { mocks: { $i18n: createI18nMock() }, stubs: { CdxIcon: true } },
	} );
}

describe( 'BundleActions', () => {

	beforeEach( () => {
		setupMwMock( { functions: [ 'msg', 'util' ] } );
	} );

	afterEach( () => {
		vi.unstubAllGlobals();
	} );

	it( 'offers to update from the URL the bundle was installed from once another version is there', () => {
		const offersUpdate = ( wrapper: VueWrapper ): boolean => offeredActions( wrapper ).includes( 'neowiki-bundle-update-from-source' );

		expect( [ offersUpdate( mountActions( '1.1' ) ), offersUpdate( mountActions( null ) ) ] ).toEqual( [ true, false ] );
	} );

	it( 'updates from that URL', async () => {
		const wrapper = mountActions( '1.1' );

		await wrapper.find( 'button' ).trigger( 'click' );

		expect( wrapper.emitted( 'update' ) ).toEqual( [ [ true ] ] );
	} );

	it( 'offers to update from a file and the installation details in its menu', () => {
		expect( offeredActions( mountActions( null ) ) )
			.toEqual( [ 'neowiki-bundle-more-actionsVocabularies', 'neowiki-bundle-update-from-file', 'neowiki-bundle-install-details' ] );
	} );

	it( 'updates from a file from its menu', async () => {
		const wrapper = mountActions( null );

		await chooseFromMenu( wrapper, 'neowiki-bundle-more-actionsVocabularies', 'neowiki-bundle-update-from-file' );

		expect( wrapper.emitted( 'update' ) ).toEqual( [ [ false ] ] );
	} );

	it( 'opens the install record from its menu by keyboard', async () => {
		vi.stubGlobal( 'location', { href: '' } );
		const toggle = mountActions( null ).find( 'button[aria-label="neowiki-bundle-more-actionsVocabularies"]' );

		// The first arrow opens the menu, the next two reach its second item.
		for ( const key of [ 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter' ] ) {
			await toggle.trigger( 'keydown', { key } );
		}

		expect( location.href ).toBe( '/wiki/MediaWiki:NeoWiki/Model bundles/Vocabularies.json' );
	} );

	it( 'starts no update when the install record is chosen', async () => {
		vi.stubGlobal( 'location', { href: '' } );
		const wrapper = mountActions( null );

		await chooseFromMenu( wrapper, 'neowiki-bundle-more-actionsVocabularies', 'neowiki-bundle-install-details' );

		expect( wrapper.emitted( 'update' ) ).toBeUndefined();
	} );

} );
