import { DOMWrapper, flushPromises, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CdxTextInput } from '@wikimedia/codex';
import EdtfInput from '@/components/Value/EdtfInput.vue';
import { newStringValue } from '@/domain/Value';
import { EdtfProperty, newEdtfProperty } from '@/domain/propertyTypes/Edtf';
import type { EdtfHumanizer } from '@/domain/EdtfHumanizer';
import { EdtfReadings } from '@/presentation/EdtfReadings';
import { Service } from '@/NeoWikiServices';
import { ValueInputExposes, ValueInputProps } from '@/components/Value/ValueInputContract.ts';
import { accessibleName, createTestWrapper, servicesWithTypeNamedIcons, setupMwMock } from '../../VueTestHelpers.ts';

const READINGS: Record<string, string> = {
	'1850~': 'Circa 1850',
	'1984-06-15': 'June 15th, 1984',
};

const INVALID_EDTF = { propertyName: 'Created', code: 'invalid-edtf', args: [], severity: 'error', valuePartIndex: null } as const;

class FakeHumanizer implements EdtfHumanizer {

	public readonly asked: string[] = [];

	public async humanize( values: string[] ): Promise<Map<string, string | null>> {
		this.asked.push( ...values );
		return new Map( values.map( ( value ) => [ value, READINGS[ value ] ?? null ] ) );
	}

}

describe( 'EdtfInput', () => {

	let humanizer: FakeHumanizer;

	beforeEach( () => {
		vi.useFakeTimers( { toFake: [ 'setTimeout', 'clearTimeout' ] } );
		humanizer = new FakeHumanizer();
		setupMwMock( {
			config: { wgUserLanguage: 'en' },
			messages: {
				'neowiki-date-input-stored-as': ( stored: string ) => `Stored as ${ stored }`,
				'neowiki-date-input-alternative': ( date: string ) => `Not ${ date }?`,
				'neowiki-field-invalid-edtf': () => 'not EDTF',
			},
			functions: [ 'config', 'message', 'language' ],
		} );
	} );

	afterEach( () => {
		vi.useRealTimers();
	} );

	function newWrapper( props: Partial<ValueInputProps<EdtfProperty>> = {} ): VueWrapper {
		return createTestWrapper( EdtfInput, {
			modelValue: undefined,
			label: 'Created',
			property: newEdtfProperty( { name: 'Created' } ),
			...props,
		}, {
			[ Service.EdtfReadings ]: new EdtfReadings( humanizer, 'en' ),
			...servicesWithTypeNamedIcons(),
		} );
	}

	const textInput = ( wrapper: VueWrapper ): DOMWrapper<HTMLInputElement> =>
		wrapper.find<HTMLInputElement>( 'input' );

	const footer = ( wrapper: VueWrapper ): string | null =>
		wrapper.find( '.ext-neowiki-text-input-with-footer__footer' ).exists() ?
			wrapper.find( '.ext-neowiki-text-input-with-footer__footer' ).text() :
			null;

	const edit = ( wrapper: VueWrapper ): Promise<void> => textInput( wrapper ).trigger( 'focusin' );

	async function type( wrapper: VueWrapper, text: string ): Promise<void> {
		await edit( wrapper );
		await textInput( wrapper ).setValue( text );
	}

	const leave = ( wrapper: VueWrapper ): Promise<void> =>
		textInput( wrapper ).trigger( 'focusout', { relatedTarget: document.body } );

	async function pause(): Promise<void> {
		await vi.advanceTimersByTimeAsync( 1000 );
		await flushPromises();
	}

	const lastEmittedValue = ( wrapper: VueWrapper ): unknown => {
		const events = wrapper.emitted( 'update:modelValue' )!;
		return events[ events.length - 1 ][ 0 ];
	};

	const exposed = ( wrapper: VueWrapper ): ValueInputExposes => wrapper.vm as unknown as ValueInputExposes;

	it( 'starts the field with the icon of the EDTF date type', () => {
		expect( newWrapper().findComponent( CdxTextInput ).props( 'startIcon' ) ).toBe( 'edtf icon' );
	} );

	it( 'shows a stored value as stored, with its reading under it', async () => {
		const wrapper = newWrapper( { modelValue: newStringValue( '1850~' ) } );
		await flushPromises();

		expect( textInput( wrapper ).element.value ).toBe( '1850~' );
		expect( footer( wrapper ) ).toBe( 'Circa 1850' );
	} );

	it( 'shows no footer under an empty field being edited', async () => {
		const wrapper = newWrapper();

		await edit( wrapper );

		expect( footer( wrapper ) ).toBeNull();
	} );

	it( 'emits typed EDTF as the value', async () => {
		const wrapper = newWrapper();

		await type( wrapper, '1850~' );

		expect( lastEmittedValue( wrapper ) ).toEqual( newStringValue( '1850~' ) );
	} );

	it( 'reads typed EDTF in words under the field once typing pauses', async () => {
		const wrapper = newWrapper();

		await type( wrapper, '1850~' );
		await pause();

		expect( footer( wrapper ) ).toBe( 'Circa 1850' );
	} );

	it( 'asks for no reading of text that typing has moved on from', async () => {
		const wrapper = newWrapper();
		await edit( wrapper );

		for ( const text of [ '1', '18', '185', '1850', '1850~' ] ) {
			await textInput( wrapper ).setValue( text );
			await vi.advanceTimersByTimeAsync( 200 );
		}
		await pause();

		expect( humanizer.asked ).toEqual( [ '1850~' ] );
	} );

	it( 'shows the EDTF a date written in words is stored as, while the field is edited', async () => {
		const wrapper = newWrapper();

		await type( wrapper, '15 June 1984' );

		expect( footer( wrapper ) ).toBe( 'Stored as 1984-06-15' );
		expect( lastEmittedValue( wrapper ) ).toEqual( newStringValue( '1984-06-15' ) );
	} );

	it( 'shows the stored EDTF in the field once it is left, with its reading under it', async () => {
		const wrapper = newWrapper();

		await type( wrapper, '15 June 1984' );
		await leave( wrapper );
		await pause();

		expect( textInput( wrapper ).element.value ).toBe( '1984-06-15' );
		expect( footer( wrapper ) ).toBe( 'June 15th, 1984' );
	} );

	it( 'shows the wiki\'s violation of the value at the field', () => {
		const wrapper = newWrapper( { modelValue: newStringValue( 'c. 1850' ), serverViolations: [ INVALID_EDTF ] } );

		expect( wrapper.text() ).toContain( 'not EDTF' );
	} );

	it( 'shows no reading under a value without one', async () => {
		const wrapper = newWrapper( { modelValue: newStringValue( 'c. 1850' ) } );
		await flushPromises();

		expect( footer( wrapper ) ).toBeNull();
	} );

	it( 'shows no reading of the previous value while a new one is typed', async () => {
		const wrapper = newWrapper( { modelValue: newStringValue( '1850~' ) } );
		await flushPromises();

		await type( wrapper, '1900' );

		expect( footer( wrapper ) ).toBeNull();
	} );

	it( 'keeps every part of a value the field was not used to change', () => {
		const value = newStringValue( '../1900', '1850~' );

		expect( exposed( newWrapper( { modelValue: value } ) ).getCurrentValue() ).toEqual( value );
	} );

	it( 'reads text entered for it as typed text', async () => {
		const wrapper = newWrapper();

		exposed( wrapper ).enterText!( '15 June 1984' );
		await flushPromises();

		expect( exposed( wrapper ).getCurrentValue() ).toEqual( newStringValue( '1984-06-15' ) );
	} );

	it( 'gives the typed value as the current value before typing pauses', async () => {
		const wrapper = newWrapper( { modelValue: newStringValue( '1850~' ) } );

		await type( wrapper, '15 June 1984' );

		expect( exposed( wrapper ).getCurrentValue() ).toEqual( newStringValue( '1984-06-15' ) );
	} );

	it( 'claims no other stored form for a stored value it would read as one', async () => {
		const wrapper = newWrapper( { modelValue: newStringValue( '12/1985' ) } );

		await edit( wrapper );

		expect( footer( wrapper ) ).toBeNull();
	} );

	it( 'keeps a stored value it would read as another form as stored once the field is left', async () => {
		const wrapper = newWrapper( { modelValue: newStringValue( '12/1985' ) } );

		await edit( wrapper );
		await leave( wrapper );

		expect( textInput( wrapper ).element.value ).toBe( '12/1985' );
	} );

	it( 'takes the other reading of a slashed date', async () => {
		const wrapper = newWrapper();
		await type( wrapper, '06/07/1984' );

		await wrapper.find( '.ext-neowiki-stored-as__alternative' ).trigger( 'click' );

		expect( lastEmittedValue( wrapper ) ).toEqual( newStringValue( '1984-06-07' ) );
	} );

	it( 'drops the wiki\'s violation once the value is edited', async () => {
		const wrapper = newWrapper( { serverViolations: [ INVALID_EDTF ] } );

		await type( wrapper, '1850~' );

		expect( wrapper.emitted( 'clear-server-violation' )![ 0 ] ).toEqual( [
			{ propertyName: 'Created', valuePartIndex: null },
		] );
	} );

	it( 'names the text field by the label', () => {
		expect( accessibleName( textInput( newWrapper() ).element ) ).toBe( 'Created (optional)' );
	} );

	it( 'emits undefined when the field is cleared', async () => {
		const wrapper = newWrapper( { modelValue: newStringValue( '1850~' ) } );

		await type( wrapper, '' );

		expect( lastEmittedValue( wrapper ) ).toBeUndefined();
	} );

} );
