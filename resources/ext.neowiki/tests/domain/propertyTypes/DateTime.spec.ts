import { describe, expect, it } from 'vitest';
import {
	newDateTimeProperty,
	DateTimeType,
	formatDateTimeForDisplay,
	parseStrictDateTime,
} from '@/domain/propertyTypes/DateTime';
import { PropertyName } from '@/domain/PropertyDefinition';
import { newDateFormat } from '@/TestHelpers';
import { newStringValue } from '@/domain/Value';

describe( 'DateTimeType', () => {

	it( 'returns no display attributes', () => {
		expect( new DateTimeType().getDisplayAttributeNames() ).toEqual( [] );
	} );

} );

describe( 'newDateTimeProperty', () => {

	it( 'creates property with default values when no options provided', () => {
		const property = newDateTimeProperty();

		expect( property.name ).toEqual( new PropertyName( 'DateTime' ) );
		expect( property.type ).toBe( DateTimeType.typeName );
		expect( property.description ).toBe( '' );
		expect( property.required ).toBe( false );
		expect( property.default ).toBeUndefined();
		expect( property.minimum ).toBeUndefined();
		expect( property.maximum ).toBeUndefined();
	} );

	it( 'creates property with custom name', () => {
		const property = newDateTimeProperty( { name: 'BirthDate' } );

		expect( property.name ).toEqual( new PropertyName( 'BirthDate' ) );
	} );

	it( 'creates property with all optional fields', () => {
		const property = newDateTimeProperty( {
			name: 'EventDate',
			description: 'When the event occurred',
			required: true,
			default: newStringValue( '2026-01-01T00:00:00Z' ),
			minimum: '2020-01-01T00:00:00Z',
			maximum: '2030-12-31T23:59:59Z',
		} );

		expect( property.name ).toEqual( new PropertyName( 'EventDate' ) );
		expect( property.description ).toBe( 'When the event occurred' );
		expect( property.required ).toBe( true );
		expect( property.minimum ).toBe( '2020-01-01T00:00:00Z' );
		expect( property.maximum ).toBe( '2030-12-31T23:59:59Z' );
	} );

} );

describe( 'createPropertyDefinitionFromJson', () => {
	const dateTimeType = new DateTimeType();

	it( 'normalizes null minimum and maximum to undefined', () => {
		// The PHP serializer emits these as null when unset; null must not leak into the string|undefined fields.
		const property = dateTimeType.createPropertyDefinitionFromJson(
			{ name: new PropertyName( 'DateTime' ), type: 'dateTime', description: '', required: false },
			{ type: 'dateTime', minimum: null, maximum: null },
		);

		expect( property.minimum ).toBeUndefined();
		expect( property.maximum ).toBeUndefined();
	} );
} );

describe( 'parseStrictDateTime', () => {

	it( 'returns a millisecond timestamp for a valid ISO with Z offset', () => {
		const result = parseStrictDateTime( '2025-06-15T12:00:00Z' );

		expect( result ).toBe( Date.parse( '2025-06-15T12:00:00Z' ) );
	} );

	it( 'returns a millisecond timestamp for a valid ISO with explicit numeric offset', () => {
		const result = parseStrictDateTime( '2025-06-15T23:30:00+05:00' );

		expect( result ).toBe( Date.parse( '2025-06-15T23:30:00+05:00' ) );
	} );

	it( 'returns null for a calendar-overflow date that Date silently rolls over', () => {
		expect( parseStrictDateTime( '2025-02-30T00:00:00Z' ) ).toBeNull();
	} );

	it( 'returns null for an ISO without an explicit offset or Z', () => {
		expect( parseStrictDateTime( '2025-06-15T12:00:00' ) ).toBeNull();
	} );

	it( 'returns null for completely malformed input', () => {
		expect( parseStrictDateTime( 'not-a-date' ) ).toBeNull();
	} );

} );

describe( 'formatDateTimeForDisplay', () => {

	it.each( [ 'not-a-date', '' ] )( 'returns the raw input "%s", which it cannot parse', ( text: string ) => {
		expect( formatDateTimeForDisplay( text, newDateFormat( { dateTime: 'H:i, j F Y' } ) ) ).toBe( text );
	} );

	it.each( [
		[ 'on a summer evening, already the next day in UTC', '2025-06-16T01:05:07Z', 'xnY-xnm-xnd"T"xnH:xni:xns', '2025-06-15T21:05:07 (EDT)' ],
		[ 'on a winter morning', '2025-01-15T14:05:07Z', 'H:i, j F Y', '09:05, 15 January 2025 (EST)' ],
		[ 'with the hour in one digit', '2025-01-15T14:05:07Z', 'G:i, j F Y', '9:05, 15 January 2025 (EST)' ],
	] )( 'writes the reader\'s time in the wiki\'s format, then its time zone, %s', ( _description: string, iso: string, format: string, text: string ) => {
		expect( formatDateTimeForDisplay( iso, newDateFormat( { dateTime: format } ) ) ).toBe( text );
	} );

	it( 'writes the Gregorian year in the reader\'s language where the wiki\'s format is in another calendar', () => {
		expect( formatDateTimeForDisplay( '2025-06-16T01:05:07Z', newDateFormat( { language: 'th', dateTime: 'H:i, j F xkY' } ) ) )
			.toBe( '15 มิ.ย. 2025 21:05 (GMT-4)' );
	} );

} );
