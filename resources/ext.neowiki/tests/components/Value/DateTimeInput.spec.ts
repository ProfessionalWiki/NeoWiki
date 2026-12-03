import { VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CdxField, CdxTextInput } from '@wikimedia/codex';
import { newStringValue, StringValue, ValueType } from '@/domain/Value';
import DateTimeInput from '@/components/Value/DateTimeInput.vue';
import { newDateTimeProperty, DateTimeProperty } from '@/domain/propertyTypes/DateTime';
import { ValueInputExposes, ValueInputProps } from '@/components/Value/ValueInputContract.ts';
import { createTestWrapper, reportPartlyClearedDate, servicesWithTypeNamedIcons, offeredInfo, fieldDescription } from '../../VueTestHelpers.ts';
import { toLocalInputValue } from '@/domain/propertyTypes/dateTimeConversion';

describe( 'DateTimeInput', () => {
	beforeEach( () => {
		vi.stubGlobal( 'mw', {
			message: vi.fn( ( str: string ) => ( {
				text: () => str,
				parse: () => str,
			} ) ),
		} );
	} );

	function newWrapper( props: Partial<ValueInputProps<DateTimeProperty>> = {}, services: Record<string, unknown> = {} ): VueWrapper {
		return createTestWrapper( DateTimeInput, {
			modelValue: undefined,
			label: 'Test Label',
			property: newDateTimeProperty( {} ),
			...props,
		}, services );
	}

	function findMessageCall( key: string ): unknown[] | undefined {
		const calls = ( mw.message as ReturnType<typeof vi.fn> ).mock.calls as unknown[][];
		return calls.find( ( call ) => call[ 0 ] === key );
	}

	it( 'renders a CdxTextInput with datetime-local input-type', () => {
		const wrapper = newWrapper();

		expect( wrapper.findComponent( CdxField ).exists() ).toBe( true );
		expect( wrapper.find( 'input[type="datetime-local"]' ).exists() ).toBe( true );

		const textInput = wrapper.findComponent( CdxTextInput );
		expect( textInput.exists() ).toBe( true );
		expect( textInput.props( 'inputType' ) ).toBe( 'datetime-local' );
		expect( wrapper.text() ).toContain( 'Test Label' );
	} );

	it( 'starts the field with the icon of the property\'s type', () => {
		const wrapper = newWrapper( { property: { ...newDateTimeProperty( {} ), type: 'reviewedAt' } }, servicesWithTypeNamedIcons() );

		expect( wrapper.findComponent( CdxTextInput ).props( 'startIcon' ) ).toBe( 'reviewedAt icon' );
	} );

	it( 'displays ISO modelValue as the host-local wall-clock in the input', () => {
		const iso = '2025-06-15T14:00:00Z';
		const wrapper = newWrapper( { modelValue: newStringValue( iso ) } );

		expect( wrapper.find( 'input' ).element.value ).toBe( toLocalInputValue( iso ) );
	} );

	it( 'displays empty input when modelValue is undefined', () => {
		const wrapper = newWrapper( { modelValue: undefined } );

		expect( wrapper.find( 'input' ).element.value ).toBe( '' );
	} );

	it( 'passes minimum and maximum as host-local wall-clock on the input min/max attrs', () => {
		const minimum = '2020-01-01T00:00:00Z';
		const maximum = '2030-12-31T23:59:59Z';
		const wrapper = newWrapper( {
			property: newDateTimeProperty( { minimum, maximum } ),
		} );

		expect( wrapper.find( 'input' ).attributes( 'min' ) ).toBe( toLocalInputValue( minimum ) );
		expect( wrapper.find( 'input' ).attributes( 'max' ) ).toBe( toLocalInputValue( maximum ) );
	} );

	it( 'does not flag an empty required datetime before the user has picked a value', () => {
		const wrapper = newWrapper( {
			modelValue: undefined,
			property: newDateTimeProperty( { required: true } ),
		} );

		expect( wrapper.findComponent( CdxField ).props( 'status' ) ).toBe( 'default' );
		expect( wrapper.findComponent( CdxField ).props( 'messages' ) ).toEqual( {} );
	} );

	it( 'still surfaces a server-sourced required violation on the datetime field', () => {
		// A valid value is supplied so live validation cannot itself emit
		// 'required'; the surfaced error therefore proves the server path.
		const wrapper = newWrapper( {
			modelValue: newStringValue( '2025-06-15T14:00:00Z' ),
			property: newDateTimeProperty( { name: 'Foo', required: true } ),
			serverViolations: [
				{ propertyName: 'Foo', code: 'required', args: [], severity: 'error', valuePartIndex: null },
			],
		} );

		expect( wrapper.findComponent( CdxField ).props( 'status' ) ).toBe( 'error' );
		expect( wrapper.findComponent( CdxField ).props( 'messages' ) ).toHaveProperty( 'error', 'neowiki-field-required' );
	} );

	it( 'emits update:modelValue as a UTC ISO representing the typed local instant', async () => {
		const wrapper = newWrapper();
		const local = '2025-06-15T14:00';
		const expectedIso = new Date( local ).toISOString();

		await wrapper.find( 'input' ).setValue( local );

		const events = wrapper.emitted( 'update:modelValue' );
		expect( events?.[ 0 ] ).toEqual( [ newStringValue( expectedIso ) ] );
	} );

	it( 'emits undefined when input is cleared', async () => {
		const wrapper = newWrapper( {
			modelValue: newStringValue( '2025-06-15T14:00:00Z' ),
		} );

		await wrapper.find( 'input' ).setValue( '' );

		const events = wrapper.emitted( 'update:modelValue' );
		expect( events?.[ 0 ] ).toEqual( [ undefined ] );
	} );

	describe( 'getCurrentValue', () => {
		it.each( [
			[ 'a value, seconds and offset included', '2025-06-15T23:30:45+05:00' ],
			[ 'a value it cannot show', 'not a date' ],
		] )( 'returns %s, left as it is, as stored', ( _, stored ) => {
			const wrapper = newWrapper( { modelValue: newStringValue( stored ) } );

			expect( ( wrapper.vm as unknown as ValueInputExposes ).getCurrentValue() ).toEqual( newStringValue( stored ) );
		} );

		it( 'returns a value typed back to the minute it showed as stored', async () => {
			const wrapper = newWrapper( { modelValue: newStringValue( '2025-06-15T23:30:45+05:00' ) } );
			const shown = wrapper.find( 'input' ).element.value;

			await wrapper.find( 'input' ).setValue( '2030-01-01T10:00' );
			await wrapper.find( 'input' ).setValue( shown );

			expect( ( wrapper.vm as unknown as ValueInputExposes ).getCurrentValue() )
				.toEqual( newStringValue( '2025-06-15T23:30:45+05:00' ) );
		} );

		it.each( [
			[ 'a stored value', '2025-06-15T14:00:00Z' ],
			[ 'a stored value it cannot show', 'not a date' ],
		] )( 'returns undefined once %s is typed over and cleared', async ( _, stored ) => {
			const wrapper = newWrapper( { modelValue: newStringValue( stored ) } );

			await wrapper.find( 'input' ).setValue( '2030-01-01T10:00' );
			await wrapper.find( 'input' ).setValue( '' );

			expect( ( wrapper.vm as unknown as ValueInputExposes ).getCurrentValue() ).toBeUndefined();
		} );

		it( 'returns the typed local instant as the corresponding UTC ISO', async () => {
			const wrapper = newWrapper();
			const local = '2030-03-20T09:15';
			const expectedIso = new Date( local ).toISOString();

			await wrapper.find( 'input' ).setValue( local );

			expect( ( wrapper.vm as unknown as ValueInputExposes ).getCurrentValue() )
				.toEqual( newStringValue( expectedIso ) );
		} );
	} );

	it( 'round-trips an ISO modelValue through the full input event flow preserving the instant', async () => {
		// Driving the input via its own displayed value asserts that the
		// display→emit path is a no-op on the instant, independent of host TZ.
		const iso = '2025-06-15T14:00:00Z';
		const wrapper = newWrapper( { modelValue: newStringValue( iso ) } );

		const localValue = wrapper.find( 'input' ).element.value;
		await wrapper.find( 'input' ).setValue( localValue );

		const events = wrapper.emitted( 'update:modelValue' );
		const firstEvent = events?.[ 0 ]?.[ 0 ] as StringValue | undefined;
		if ( firstEvent === undefined || firstEvent.type !== ValueType.String ) {
			throw new Error( 'expected an emitted string value' );
		}

		expect( new Date( firstEvent.parts[ 0 ] ).getTime() ).toBe( new Date( iso ).getTime() );
	} );

	describe( 'Server violations', () => {
		it( 'shows a field-level server violation as the field error', () => {
			const wrapper = newWrapper( {
				property: newDateTimeProperty( { name: 'Foo' } ),
				serverViolations: [
					{ propertyName: 'Foo', code: 'type-mismatch', args: [ 'dateTime', 'string' ], severity: 'error', valuePartIndex: null },
				],
			} );

			expect( wrapper.findComponent( CdxField ).props( 'status' ) ).toBe( 'error' );
			expect( wrapper.findComponent( CdxField ).props( 'messages' ) ).toHaveProperty( 'error', 'neowiki-field-type-mismatch' );
		} );

		it( 'shows a warning violation with the warning status', () => {
			const wrapper = newWrapper( {
				property: newDateTimeProperty( { name: 'Foo' } ),
				serverViolations: [
					{ propertyName: 'Foo', code: 'required', args: [], severity: 'warning', valuePartIndex: null },
				],
			} );

			expect( wrapper.findComponent( CdxField ).props( 'status' ) ).toBe( 'warning' );
			expect( wrapper.findComponent( CdxField ).props( 'messages' ) ).toHaveProperty( 'warning', 'neowiki-field-required' );
		} );

		it( 'emits clear-server-violation when the user edits the field', async () => {
			const wrapper = newWrapper( {
				property: newDateTimeProperty( { name: 'Foo' } ),
				serverViolations: [
					{ propertyName: 'Foo', code: 'type-mismatch', args: [ 'dateTime', 'string' ], severity: 'error', valuePartIndex: null },
				],
			} );

			await wrapper.find( 'input' ).setValue( '2025-06-15T14:00' );

			expect( wrapper.emitted( 'clear-server-violation' )![ 0 ] ).toEqual( [
				{ propertyName: 'Foo', valuePartIndex: null },
			] );
		} );

		it( 'passes the server-violation minimum bound to mw.message as a host-local formatted string, not the raw UTC ISO', () => {
			const minimum = '2025-01-01T00:00:00Z';
			newWrapper( {
				property: newDateTimeProperty( { name: 'Foo' } ),
				serverViolations: [
					{ propertyName: 'Foo', code: 'min-value', args: [ minimum ], severity: 'error', valuePartIndex: null },
				],
			} );

			const minCall = findMessageCall( 'neowiki-field-min-value' );
			expect( minCall?.[ 1 ] ).not.toBe( minimum );
			expect( minCall?.[ 1 ] ).not.toMatch( /Z$/ );
		} );
	} );

	// Any report counts as an edit, which enables the save.
	describe( 'Clearing the date and time part by part', () => {
		const dateTime = newStringValue( '2025-06-15T14:00:00.000Z' );

		it( 'reports nothing while some parts remain', async () => {
			const wrapper = newWrapper( { modelValue: dateTime } );

			await reportPartlyClearedDate( wrapper.find( 'input' ) );

			expect( wrapper.emitted( 'update:modelValue' ) ).toBeUndefined();
		} );

		it( 'shows that it cannot read the date and time while some parts remain', async () => {
			const wrapper = newWrapper( { modelValue: dateTime } );

			await reportPartlyClearedDate( wrapper.find( 'input' ) );

			expect( wrapper.findComponent( CdxField ).props() ).toMatchObject( {
				status: 'error',
				messages: { error: 'neowiki-field-invalid-datetime' },
			} );
		} );

		it( 'returns the last date and time it could read as the current value while some parts remain', async () => {
			const wrapper = newWrapper( { modelValue: dateTime } );
			const local = '2030-03-20T09:15';
			await wrapper.find( 'input' ).setValue( local );

			await reportPartlyClearedDate( wrapper.find( 'input' ) );

			expect( ( wrapper.vm as unknown as ValueInputExposes ).getCurrentValue() )
				.toEqual( newStringValue( new Date( local ).toISOString() ) );
		} );
	} );

	it( 'offers the property\'s description behind an info button named after the field', () => {
		const wrapper = newWrapper( { label: 'Opens', property: newDateTimeProperty( { description: 'When the doors open' } ) } );

		expect( offeredInfo( wrapper ) ).toEqual( [ { name: 'neowiki-info-button-labelOpens', text: 'When the doors open' } ] );
	} );

	it( 'gives its field the property\'s description too, for screen readers', () => {
		const wrapper = newWrapper( { label: 'Opens', property: newDateTimeProperty( { description: 'When the doors open' } ) } );

		expect( fieldDescription( wrapper ) ).toContain( 'When the doors open' );
	} );

	it( 'offers no info button for a property without a description', () => {
		const wrapper = newWrapper( { property: newDateTimeProperty( {} ) } );

		expect( offeredInfo( wrapper ) ).toEqual( [] );
	} );

} );
