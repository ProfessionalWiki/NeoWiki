import { enableAutoUnmount, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import CatalogEntries from '../../src/components/CatalogEntries.vue';
import type { CatalogEntry } from '../../src/application/Catalog.ts';
import { createI18nMock, setupMwMock } from '../../../tests/VueTestHelpers.ts';
import { installed } from '../application/builders.ts';

enableAutoUnmount( afterEach );

const VOCABULARIES: CatalogEntry = {
	url: 'https://example.org/vocabularies.json',
	name: 'Vocabularies',
	description: '',
	kind: 'model',
	requires: [],
};

function mountEntries( availableVersions: ReadonlyMap<string, string> ): VueWrapper {
	return mount( CatalogEntries, {
		props: { entries: [ VOCABULARIES ], records: [ installed( [] ) ], availableVersions },
		global: { mocks: { $i18n: createI18nMock() }, stubs: { CdxIcon: true } },
	} );
}

describe( 'CatalogEntries', () => {

	beforeEach( () => {
		setupMwMock( { functions: [ 'msg', 'util', 'language' ] } );
	} );

	it( 'offers to update an installed bundle once its source has another version, and says it is installed otherwise', () => {
		const action = ( wrapper: VueWrapper ): string => wrapper.find( '.ext-neowiki-catalog-entries__action' ).text();

		expect( [ action( mountEntries( new Map( [ [ 'Vocabularies', '1.1' ] ] ) ) ), action( mountEntries( new Map() ) ) ] )
			.toEqual( [ 'neowiki-bundle-update-from-source', 'neowiki-bundle-catalog-installed' ] );
	} );

	it( 'updates the installed bundle', async () => {
		const wrapper = mountEntries( new Map( [ [ 'Vocabularies', '1.1' ] ] ) );

		await wrapper.find( '.ext-neowiki-catalog-entries__action button' ).trigger( 'click' );

		expect( wrapper.emitted( 'update' )?.[ 0 ][ 0 ] ).toMatchObject( { name: 'Vocabularies' } );
	} );

} );
