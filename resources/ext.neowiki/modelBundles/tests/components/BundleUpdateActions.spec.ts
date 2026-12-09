import { enableAutoUnmount, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
		setupMwMock( { functions: [ 'msg' ] } );
	} );

	it( 'offers to update from the URL the bundle was installed from once another version is there', () => {
		expect( [
			offeredActions( mountActions( URL_SOURCE, '1.1' ) ),
			offeredActions( mountActions( URL_SOURCE, null ) ),
		] ).toEqual( [
			[ 'neowiki-bundle-update-from-source', 'neowiki-bundle-more-actionsVocabularies', 'neowiki-bundle-update-from-file' ],
			[ 'neowiki-bundle-more-actionsVocabularies', 'neowiki-bundle-update-from-file' ],
		] );
	} );

	it( 'updates from that URL', async () => {
		const wrapper = mountActions( URL_SOURCE, '1.1' );

		await wrapper.find( 'button' ).trigger( 'click' );

		expect( wrapper.emitted( 'update' ) ).toEqual( [ [ true ] ] );
	} );

	it( 'updates a bundle installed from a URL from a file, from its menu', async () => {
		const wrapper = mountActions( URL_SOURCE, null );

		await chooseFromMenu( wrapper, 'neowiki-bundle-more-actionsVocabularies', 'neowiki-bundle-update-from-file' );

		expect( wrapper.emitted( 'update' ) ).toEqual( [ [ false ] ] );
	} );

	it( 'updates a bundle installed from a file from a file, without a menu', async () => {
		const wrapper = mountActions( 'file', null );

		await wrapper.find( 'button' ).trigger( 'click' );

		expect( [ offeredActions( wrapper ), wrapper.emitted( 'update' ) ] ).toEqual( [ [ 'neowiki-bundle-update-from-file' ], [ [ false ] ] ] );
	} );

} );
