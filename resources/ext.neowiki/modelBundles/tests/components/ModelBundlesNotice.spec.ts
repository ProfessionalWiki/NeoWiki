import { enableAutoUnmount, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import ModelBundlesNotice from '../../src/components/ModelBundlesNotice.vue';
import { createI18nMock, setupMwMock } from '../../../tests/VueTestHelpers.ts';

enableAutoUnmount( afterEach );

function mountNotice( setupOffered: boolean ): VueWrapper {
	setupMwMock( { functions: [ 'msg', 'message', 'config', 'util' ], config: { wgNeoWikiModelBundlesSetupOffered: setupOffered } } );

	return mount( ModelBundlesNotice, {
		global: {
			mocks: { $i18n: createI18nMock() },
			stubs: { CdxIcon: true },
		},
	} );
}

describe( 'ModelBundlesNotice', () => {

	it( 'offers the setup of the data model in place of the first steps', () => {
		const wrapper = mountNotice( true );

		expect( wrapper.find( 'a.cdx-card' ).attributes( 'href' ) ).toBe( '/wiki/Special:DataModel/setup' );
	} );

	it( 'offers no setup when the page does not offer it', () => {
		const wrapper = mountNotice( false );

		expect( wrapper.find( '.cdx-card' ).exists() ).toBe( false );
	} );

} );
