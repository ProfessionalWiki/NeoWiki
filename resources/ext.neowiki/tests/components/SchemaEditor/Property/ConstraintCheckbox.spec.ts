import { VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { CdxCheckbox } from '@wikimedia/codex';
import ConstraintCheckbox from '@/components/SchemaEditor/Property/ConstraintCheckbox.vue';
import { newSelectProperty } from '@/domain/propertyTypes/Select';
import { newTextProperty } from '@/domain/propertyTypes/Text';
import {
	createTestWrapper,
	offeredSeverities,
	providingSeverityEditing,
	setupMwMock,
	severityEditingOf,
} from '../../../VueTestHelpers.ts';

describe( 'ConstraintCheckbox', () => {
	beforeEach( () => {
		setupMwMock();
	} );

	function newWrapper( uniqueItems: boolean ): VueWrapper {
		return createTestWrapper(
			ConstraintCheckbox,
			{ constraint: 'uniqueItems', label: 'Unique values', modelValue: uniqueItems },
			providingSeverityEditing( severityEditingOf( newTextProperty( { multiple: true, uniqueItems } ) ) ),
		);
	}

	it( 'shows whether the Constraint is set, under its label', () => {
		const wrapper = newWrapper( true );

		expect( wrapper.findComponent( CdxCheckbox ).props( 'modelValue' ) ).toBe( true );
		expect( wrapper.findComponent( CdxCheckbox ).text() ).toBe( 'Unique values' );
	} );

	it( 'emits the Constraint being set', async () => {
		const wrapper = newWrapper( false );

		await wrapper.findComponent( CdxCheckbox ).vm.$emit( 'update:modelValue', true );

		expect( wrapper.emitted( 'update:modelValue' ) ).toEqual( [ [ true ] ] );
	} );

	it( 'names the severity after the Constraint where the checkbox turns its rule off', () => {
		const wrapper = createTestWrapper(
			ConstraintCheckbox,
			{ constraint: 'multiple', label: 'Allow multiple values', constraintLabel: 'Single value', modelValue: false },
			providingSeverityEditing( severityEditingOf( newSelectProperty( { multiple: false } ) ) ),
		);

		expect( offeredSeverities( wrapper ).map( ( offered ) => offered.constraint ) ).toEqual( [ 'Single value' ] );
	} );

	it( 'offers the severity of the Constraint while it is set, named after the label', () => {
		const wrapper = newWrapper( true );

		expect( offeredSeverities( wrapper ).map( ( offered ) => offered.constraint ) ).toEqual( [ 'Unique values' ] );
	} );
} );
