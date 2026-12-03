import { enableAutoUnmount, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CdxRadio } from '@wikimedia/codex';
import EdtfDisplayAttributesEditor from '@/components/DisplayAttributes/EdtfDisplayAttributesEditor.vue';
import type { DisplayAttributesEditorProps } from '@/components/DisplayAttributes/DisplayAttributesEditorContract.ts';
import { type EdtfProperty, newEdtfProperty } from '@/domain/propertyTypes/Edtf.ts';
import { createTestWrapper, setupMwMock } from '../../VueTestHelpers.ts';

enableAutoUnmount( afterEach );

describe( 'EdtfDisplayAttributesEditor', () => {
	beforeEach( () => {
		setupMwMock( { functions: [ 'config', 'message' ] } );
	} );

	function newWrapper( props: Partial<DisplayAttributesEditorProps<EdtfProperty>> = {} ): VueWrapper {
		return createTestWrapper( EdtfDisplayAttributesEditor, {
			property: newEdtfProperty(),
			displayAttributes: {},
			...props,
		} );
	}

	const radios = ( wrapper: VueWrapper ): VueWrapper[] => wrapper.findAllComponents( CdxRadio );

	const checked = ( wrapper: VueWrapper ): string =>
		radios( wrapper ).find( ( radio ) => radio.find( 'input' ).element.checked )!.find( 'input' ).element.value;

	const lastEmitted = ( wrapper: VueWrapper ): unknown => {
		const events = wrapper.emitted( 'update:displayAttributes' )!;
		return events[ events.length - 1 ][ 0 ];
	};

	it( 'offers to show the date in words, as EDTF, or as both', () => {
		expect( radios( newWrapper() ).map( ( radio ) => radio.text() ) ).toEqual( [
			'neowiki-display-attribute-edtf-show-as-words',
			'neowiki-display-attribute-edtf-show-as-edtf',
			'neowiki-display-attribute-edtf-show-as-edtf-and-words',
		] );
	} );

	it( 'shows the date in words where nothing sets how it shows', () => {
		expect( checked( newWrapper() ) ).toBe( 'words' );
	} );

	it( 'shows the date as the property does where the Display Attributes set nothing', () => {
		expect( checked( newWrapper( { property: newEdtfProperty( { showAs: 'edtf' } ) } ) ) ).toBe( 'edtf' );
	} );

	it( 'shows the date as the Display Attributes set it', () => {
		const wrapper = newWrapper( {
			property: newEdtfProperty( { showAs: 'edtf' } ),
			displayAttributes: { showAs: 'edtfAndWords' },
		} );

		expect( checked( wrapper ) ).toBe( 'edtfAndWords' );
	} );

	it( 'sets the way chosen', async () => {
		const wrapper = newWrapper();

		await radios( wrapper )[ 2 ].find( 'input' ).setValue( true );

		expect( lastEmitted( wrapper ) ).toStrictEqual( { showAs: 'edtfAndWords' } );
	} );

	it( 'sets nothing for the way the property shows the date already, so it goes on following it', async () => {
		const wrapper = newWrapper( {
			property: newEdtfProperty( { showAs: 'edtf' } ),
			displayAttributes: { showAs: 'words' },
		} );

		await radios( wrapper )[ 1 ].find( 'input' ).setValue( true );

		expect( lastEmitted( wrapper ) ).toStrictEqual( { showAs: undefined } );
	} );

	it( 'sets nothing for words where the property names no way, as words is the default', async () => {
		const wrapper = newWrapper( { displayAttributes: { showAs: 'edtf' } } );

		await radios( wrapper )[ 0 ].find( 'input' ).setValue( true );

		expect( lastEmitted( wrapper ) ).toStrictEqual( { showAs: undefined } );
	} );

} );
