import { VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { CdxTextInput } from '@wikimedia/codex';
import NumberAttributesEditor from '@/components/SchemaEditor/Property/NumberAttributesEditor.vue';
import { newNumberProperty, NumberProperty } from '@/domain/propertyTypes/Number';
import { AttributesEditorProps } from '@/components/SchemaEditor/Property/AttributesEditorContract.ts';
import {
	FieldProps,
	fieldPropsAt,
	mountAttributesEditor,
	pickSeverity,
	reportUnparseableNumber,
	setupMwMock,
	unparseableAttributeMessage,
} from '../../../VueTestHelpers.ts';

describe( 'NumberAttributesEditor', () => {
	beforeEach( () => {
		setupMwMock( {
			messages: {
				'neowiki-property-editor-min-exceeds-max': 'Minimum cannot exceed maximum.',
			},
			functions: [ 'config', 'message' ],
		} );
	} );

	function newWrapper( props: Partial<AttributesEditorProps<NumberProperty>> = {} ): VueWrapper {
		return mountAttributesEditor( NumberAttributesEditor, props.property ?? newNumberProperty( {} ) ).wrapper;
	}

	function getMinimumFieldProps( wrapper: VueWrapper ): FieldProps {
		return fieldPropsAt( wrapper, '.number-attributes__minimum' );
	}

	function getMaximumFieldProps( wrapper: VueWrapper ): FieldProps {
		return fieldPropsAt( wrapper, '.number-attributes__maximum' );
	}

	describe( 'displaying existing values', () => {
		it( 'displays existing minimum and maximum', () => {
			const wrapper = newWrapper( {
				property: newNumberProperty( { minimum: 5, maximum: 100 } ),
			} );
			const inputs = wrapper.findAllComponents( CdxTextInput );

			expect( inputs[ 0 ].props( 'modelValue' ) ).toBe( '5' );
			expect( inputs[ 1 ].props( 'modelValue' ) ).toBe( '100' );
		} );
	} );

	describe( 'range validation', () => {
		it( 'shows no error when both fields are empty', () => {
			const wrapper = newWrapper();

			expect( getMinimumFieldProps( wrapper ).status ).toBe( 'default' );
			expect( getMaximumFieldProps( wrapper ).status ).toBe( 'default' );
		} );

		it( 'shows error on min field when min exceeds max', async () => {
			const wrapper = newWrapper( {
				property: newNumberProperty( { maximum: 10 } ),
			} );
			const inputs = wrapper.findAllComponents( CdxTextInput );

			await inputs[ 0 ].vm.$emit( 'update:modelValue', '20' );

			expect( getMinimumFieldProps( wrapper ).status ).toBe( 'error' );
			expect( getMinimumFieldProps( wrapper ).messages ).toEqual( {
				error: 'Minimum cannot exceed maximum.',
			} );
			expect( wrapper.emitted( 'update:property' ) ).toBeFalsy();
		} );

		it( 'shows error on max field when max is less than min', async () => {
			const wrapper = newWrapper( {
				property: newNumberProperty( { minimum: 20 } ),
			} );
			const inputs = wrapper.findAllComponents( CdxTextInput );

			await inputs[ 1 ].vm.$emit( 'update:modelValue', '10' );

			expect( getMaximumFieldProps( wrapper ).status ).toBe( 'error' );
			expect( getMaximumFieldProps( wrapper ).messages ).toEqual( {
				error: 'Minimum cannot exceed maximum.',
			} );
			expect( wrapper.emitted( 'update:property' ) ).toBeFalsy();
		} );

		it( 'allows min equal to max', async () => {
			const wrapper = newWrapper( {
				property: newNumberProperty( { maximum: 10 } ),
			} );
			const inputs = wrapper.findAllComponents( CdxTextInput );

			await inputs[ 0 ].vm.$emit( 'update:modelValue', '10' );

			expect( getMinimumFieldProps( wrapper ).status ).toBe( 'default' );
			expect( wrapper.emitted( 'update:property' ) ).toBeTruthy();
		} );

		it( 'clears min error when valid value resolves conflict', async () => {
			const wrapper = newWrapper( {
				property: newNumberProperty( { maximum: 10 } ),
			} );
			const inputs = wrapper.findAllComponents( CdxTextInput );

			await inputs[ 0 ].vm.$emit( 'update:modelValue', '20' );
			expect( getMinimumFieldProps( wrapper ).status ).toBe( 'error' );

			await inputs[ 0 ].vm.$emit( 'update:modelValue', '5' );
			expect( getMinimumFieldProps( wrapper ).status ).toBe( 'default' );
		} );

		it( 'clears max error when valid min resolves conflict', async () => {
			const wrapper = newWrapper( {
				property: newNumberProperty( { minimum: 20 } ),
			} );
			const inputs = wrapper.findAllComponents( CdxTextInput );

			await inputs[ 1 ].vm.$emit( 'update:modelValue', '10' );
			expect( getMaximumFieldProps( wrapper ).status ).toBe( 'error' );

			await inputs[ 0 ].vm.$emit( 'update:modelValue', '5' );
			expect( getMinimumFieldProps( wrapper ).status ).toBe( 'default' );
			expect( getMaximumFieldProps( wrapper ).status ).toBe( 'default' );
		} );

		it( 'allows negative numbers for min and max', async () => {
			const wrapper = newWrapper();
			const inputs = wrapper.findAllComponents( CdxTextInput );

			await inputs[ 0 ].vm.$emit( 'update:modelValue', '-10' );
			expect( getMinimumFieldProps( wrapper ).status ).toBe( 'default' );
			expect( wrapper.emitted( 'update:property' )?.[ 0 ] ).toEqual( [ { minimum: -10 } ] );

			await inputs[ 1 ].vm.$emit( 'update:modelValue', '-5' );
			expect( getMaximumFieldProps( wrapper ).status ).toBe( 'default' );
		} );
	} );

	describe( 'Constraint severity', () => {
		it.each( [
			[ 'minimum', 'neowiki-property-editor-minimum' ],
			[ 'maximum', 'neowiki-property-editor-maximum' ],
		] )( 'changes the severity of the %s', async ( constraint, label ) => {
			const { wrapper, editing } = mountAttributesEditor( NumberAttributesEditor, newNumberProperty( { minimum: 0, maximum: 10 } ) );

			await pickSeverity( wrapper, label, 'Error' );

			expect( editing.changes ).toEqual( [ [ constraint, 'error' ] ] );
		} );
	} );

	describe( 'emitting updates', () => {
		it( 'emits minimum when valid value is entered', async () => {
			const wrapper = newWrapper();
			const inputs = wrapper.findAllComponents( CdxTextInput );

			await inputs[ 0 ].vm.$emit( 'update:modelValue', '10' );

			expect( wrapper.emitted( 'update:property' ) ).toBeTruthy();
			expect( wrapper.emitted( 'update:property' )?.[ 0 ] ).toEqual( [ { minimum: 10 } ] );
		} );

		it( 'emits maximum when valid value is entered', async () => {
			const wrapper = newWrapper();
			const inputs = wrapper.findAllComponents( CdxTextInput );

			await inputs[ 1 ].vm.$emit( 'update:modelValue', '50' );

			expect( wrapper.emitted( 'update:property' ) ).toBeTruthy();
			expect( wrapper.emitted( 'update:property' )?.[ 0 ] ).toEqual( [ { maximum: 50 } ] );
		} );

		it.each( [
			[ 'minimum', '.number-attributes__minimum' ],
			[ 'maximum', '.number-attributes__maximum' ],
		] as const )( 'emits undefined when the %s is cleared', async ( attribute, field ) => {
			const wrapper = newWrapper( { property: newNumberProperty( { minimum: 10, maximum: 50 } ) } );

			await wrapper.find( `${ field } input` ).setValue( '' );

			expect( wrapper.emitted( 'update:property' ) ).toEqual( [ [ { [ attribute ]: undefined } ] ] );
		} );
	} );

	// The browser reads the field's text as the number 0, which is no less a value than any other.
	it.each( [
		[ 'minimum', '.number-attributes__minimum' ],
		[ 'maximum', '.number-attributes__maximum' ],
	] as const )( 'takes a %s of 0', async ( attribute, field ) => {
		const wrapper = newWrapper( { property: newNumberProperty( {} ) } );

		await wrapper.find( `${ field } input` ).setValue( '0' );

		expect( wrapper.emitted( 'update:property' ) ).toEqual( [ [ { [ attribute ]: 0 } ] ] );
	} );

	// Any report counts as an edit, which enables the save.
	describe( 'Text that cannot be parsed', () => {
		const property = newNumberProperty( { minimum: 1, maximum: 100 } );
		const fields = [
			[ 'minimum', '.number-attributes__minimum' ],
			[ 'maximum', '.number-attributes__maximum' ],
		] as const;

		it.each( fields )( 'reports nothing for the %s while its text cannot be parsed', async ( _, field ) => {
			const wrapper = newWrapper( { property } );

			await reportUnparseableNumber( wrapper.find( `${ field } input` ) );

			expect( wrapper.emitted( 'update:property' ) ).toBeUndefined();
		} );

		it.each( fields )( 'shows that it cannot read the %s', async ( _, field ) => {
			const wrapper = newWrapper( { property } );

			await reportUnparseableNumber( wrapper.find( `${ field } input` ) );

			expect( fieldPropsAt( wrapper, field ) ).toMatchObject( {
				status: 'error',
				messages: { error: 'neowiki-field-invalid-number' },
			} );
		} );

		it( 'shows that it cannot read the minimum in place of a range error', async () => {
			const wrapper = newWrapper( { property: newNumberProperty( { maximum: 5 } ) } );
			await wrapper.find( '.number-attributes__minimum input' ).setValue( '8' );

			await reportUnparseableNumber( wrapper.find( '.number-attributes__minimum input' ) );

			expect( getMinimumFieldProps( wrapper ).messages ).toEqual( { error: 'neowiki-field-invalid-number' } );
		} );

		it.each( fields )( 'holds the save while it cannot read the %s', async ( _, field ) => {
			const wrapper = newWrapper( { property } );

			await reportUnparseableNumber( wrapper.find( `${ field } input` ) );

			expect( unparseableAttributeMessage( wrapper ) ).toBe( 'neowiki-field-invalid-number' );
		} );

		it( 'refuses a maximum below the minimum it kept', async () => {
			const wrapper = newWrapper( { property: newNumberProperty( { minimum: 5 } ) } );
			await reportUnparseableNumber( wrapper.find( '.number-attributes__minimum input' ) );

			await wrapper.find( '.number-attributes__maximum input' ).setValue( '3' );

			expect( getMaximumFieldProps( wrapper ).status ).toBe( 'error' );
			expect( wrapper.emitted( 'update:property' ) ).toBeUndefined();
		} );

		it( 'refuses a minimum above the maximum it kept', async () => {
			const wrapper = newWrapper( { property: newNumberProperty( { maximum: 5 } ) } );
			await reportUnparseableNumber( wrapper.find( '.number-attributes__maximum input' ) );

			await wrapper.find( '.number-attributes__minimum input' ).setValue( '8' );

			expect( getMinimumFieldProps( wrapper ).status ).toBe( 'error' );
			expect( wrapper.emitted( 'update:property' ) ).toBeUndefined();
		} );
	} );
} );
