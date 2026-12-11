import { VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { CdxField, CdxTextInput } from '@wikimedia/codex';
import ConstraintField from '@/components/SchemaEditor/Property/ConstraintField.vue';
import { newNumberProperty } from '@/domain/propertyTypes/Number';
import {
	accessibleName,
	createTestWrapper,
	offeredSeverities,
	providingSeverityEditing,
	setupMwMock,
	severityEditingOf,
} from '../../../VueTestHelpers.ts';

describe( 'ConstraintField', () => {
	beforeEach( () => {
		setupMwMock();
	} );

	function newWrapper( attributes: Record<string, unknown> = {} ): VueWrapper {
		return createTestWrapper(
			{
				components: { ConstraintField, CdxTextInput },
				template: '<ConstraintField constraint="minimum" label="Minimum" v-bind="attributes"><CdxTextInput model-value="" /></ConstraintField>',
				setup: () => ( { attributes } ),
			},
			{},
			providingSeverityEditing( severityEditingOf( newNumberProperty( { minimum: 0 } ) ) ),
		);
	}

	it( 'labels its control with the Constraint\'s label', () => {
		const wrapper = newWrapper();

		expect( accessibleName( wrapper.find( 'input' ).element ) ).toBe( 'Minimum' );
	} );

	it( 'offers the severity of its Constraint, named after the label', () => {
		const wrapper = newWrapper();

		expect( offeredSeverities( wrapper ).map( ( offered ) => offered.constraint ) ).toEqual( [ 'Minimum' ] );
	} );

	it( 'shows the status and messages it is given', () => {
		const wrapper = newWrapper( { status: 'error', messages: { error: 'Too small' } } );

		expect( wrapper.findComponent( CdxField ).props() ).toMatchObject( { status: 'error', messages: { error: 'Too small' } } );
	} );
} );
