import { VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import UrlAttributesEditor from '@/components/SchemaEditor/Property/UrlAttributesEditor.vue';
import { newUrlProperty, UrlProperty } from '@/domain/propertyTypes/Url';
import { AttributesEditorProps } from '@/components/SchemaEditor/Property/AttributesEditorContract.ts';
import { mountAttributesEditor, pickSeverity, setupMwMock } from '../../../VueTestHelpers.ts';

describe( 'UrlAttributesEditor', () => {
	beforeEach( () => {
		setupMwMock();
	} );

	function newWrapper( props: Partial<AttributesEditorProps<UrlProperty>> = {} ): VueWrapper {
		return mountAttributesEditor( UrlAttributesEditor, props.property ?? newUrlProperty( {} ) ).wrapper;
	}

	describe( 'displaying existing values', () => {
		it( 'displays existing multiple and uniqueItems', () => {
			const wrapper = newWrapper( {
				property: newUrlProperty( { multiple: true, uniqueItems: false } ),
			} );
			const checkboxes = wrapper.findAll( 'input[type="checkbox"]' );

			expect( ( checkboxes[ 0 ].element as HTMLInputElement ).checked ).toBe( true );
			expect( ( checkboxes[ 1 ].element as HTMLInputElement ).checked ).toBe( false );
		} );
	} );

	describe( 'conditional display', () => {
		it( 'hides uniqueItems checkbox when multiple is false', () => {
			const wrapper = newWrapper( {
				property: newUrlProperty( { multiple: false } ),
			} );
			const checkboxes = wrapper.findAll( 'input[type="checkbox"]' );

			expect( checkboxes ).toHaveLength( 1 );
		} );

		it( 'shows uniqueItems checkbox when multiple is true', () => {
			const wrapper = newWrapper( {
				property: newUrlProperty( { multiple: true } ),
			} );
			const checkboxes = wrapper.findAll( 'input[type="checkbox"]' );

			expect( checkboxes ).toHaveLength( 2 );
		} );
	} );

	describe( 'emitting updates', () => {
		it( 'emits update when multiple is toggled', async () => {
			const wrapper = newWrapper();

			await wrapper.find( 'input[type="checkbox"]' ).setValue( true );

			expect( wrapper.emitted( 'update:property' ) ).toBeTruthy();
			expect( wrapper.emitted( 'update:property' )?.[ 0 ] ).toEqual( [ { multiple: true } ] );
		} );

		it( 'emits update when uniqueItems is toggled', async () => {
			const wrapper = newWrapper( {
				property: newUrlProperty( { multiple: true, uniqueItems: true } ),
			} );
			const checkboxes = wrapper.findAll( 'input[type="checkbox"]' );

			await checkboxes[ 1 ].setValue( false );

			expect( wrapper.emitted( 'update:property' ) ).toBeTruthy();
			expect( wrapper.emitted( 'update:property' )?.[ 0 ] ).toEqual( [ { uniqueItems: false } ] );
		} );
	} );

	describe( 'Constraint severity', () => {
		it( 'changes the severity of unique values', async () => {
			const { wrapper, editing } = mountAttributesEditor( UrlAttributesEditor, newUrlProperty( { multiple: true, uniqueItems: true } ) );

			await pickSeverity( wrapper, 'neowiki-property-editor-unique-items', 'Error' );

			expect( editing.changes ).toEqual( [ [ 'uniqueItems', 'error' ] ] );
		} );
	} );
} );
