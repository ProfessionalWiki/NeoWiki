import { enableAutoUnmount, flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DataModelCardStatus from '../../src/components/DataModelCardStatus.vue';
import { ModelBundleService } from '../../src/ModelBundleServices.ts';
import type { InstallRecord } from '../../src/application/InstallRecord.ts';
import { createI18nMock, setupMwMock } from '../../../tests/VueTestHelpers.ts';
import { installed } from '../application/builders.ts';

enableAutoUnmount( afterEach );

async function mountStatus( records: InstallRecord[] ): Promise<VueWrapper> {
	setupMwMock( { functions: [ 'msg', 'message', 'config', 'util' ] } );

	const wrapper = mount( DataModelCardStatus, {
		global: {
			mocks: { $i18n: createI18nMock() },
			provide: { [ ModelBundleService.InstallRecordRepository ]: { getInstallRecords: async () => records } },
		},
	} );
	await flushPromises();

	return wrapper;
}

function serveVersions( versions: Record<string, string> ): void {
	vi.stubGlobal( 'fetch', async ( url: string ) => new Response( JSON.stringify( {
		bundle: { name: url.replace( /^.*\//, '' ).replace( '.json', '' ), version: versions[ url ] },
		schemas: { Agent: { propertyDefinitions: {} } },
	} ) ) );
}

describe( 'DataModelCardStatus', () => {

	afterEach( () => {
		vi.unstubAllGlobals();
	} );

	it( 'says updates are available while an installed bundle has another version at its source', async () => {
		serveVersions( { 'https://example.org/Agents.json': '1', 'https://example.org/Places.json': '2' } );

		const wrapper = await mountStatus( [
			installed( [], [], { name: 'Agents', version: '1', source: 'https://example.org/Agents.json' } ),
			installed( [], [], { name: 'Places', version: '1', source: 'https://example.org/Places.json' } ),
			installed( [], [], { name: 'Vocabularies', version: '1', source: 'file' } ),
		] );

		expect( wrapper.text() ).toBe( 'neowiki-bundle-updates-available' );
	} );

	it( 'says nothing while no installed bundle has another version at its source', async () => {
		serveVersions( { 'https://example.org/Agents.json': '1' } );

		const wrapper = await mountStatus( [ installed( [], [], { name: 'Agents', version: '1', source: 'https://example.org/Agents.json' } ) ] );

		expect( wrapper.text() ).toBe( '' );
	} );

} );
