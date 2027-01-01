import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import SchemaViolationsTable from '@/components/ViolationsPage/SchemaViolationsTable.vue';
import { createI18nMock, setupMwMock } from '../../VueTestHelpers.ts';

describe( 'SchemaViolationsTable', () => {

	it( 'shows each Schema by its label, the property the server leaves out of it and why', () => {
		setupMwMock( { functions: [ 'config', 'msg', 'message', 'util', 'language' ] } );

		const wrapper = mount( SchemaViolationsTable, {
			props: {
				violations: [ {
					schema: 'Company', schemaLabels: { en: 'Firm' }, propertyName: 'Founded',
					code: 'unreadable-property-field', args: [ 'minimum', 'must be a number' ],
				} ],
			},
			global: { mocks: { $i18n: createI18nMock() }, stubs: { CdxIcon: true } },
		} );

		const cells = wrapper.find( 'tbody tr' ).findAll( 'td' ).map( ( td ) => td.text() );

		expect( cells[ 0 ] ).toContain( 'Firm' );
		expect( cells[ 1 ] ).toBe( 'Founded' );
		expect( cells[ 2 ] ).toContain( 'neowiki-schema-violation-unreadable-property-fieldminimummust be a number' );
	} );

} );
