import { describe, expect, it } from 'vitest';
import { readEdtfText } from '@/domain/propertyTypes/edtfText';
import { newDateFormat } from '@/TestHelpers';

describe( 'readEdtfText', () => {

	it( 'reads a date written in words as the EDTF it is stored as', () => {
		expect( readEdtfText( '15 June 1984', newDateFormat() ) ).toEqual( { kind: 'date', iso: '1984-06-15' } );
	} );

	it( 'reads a date written in the user\'s language', () => {
		expect( readEdtfText( '15. Juni 1984', newDateFormat( { language: 'de' } ) ) ).toEqual( { kind: 'date', iso: '1984-06-15' } );
	} );

	it( 'keeps the other reading of a slashed date', () => {
		expect( readEdtfText( '06/07/1984', newDateFormat() ) ).toEqual( { kind: 'date', iso: '1984-07-06', alternative: '1984-06-07' } );
	} );

	it( 'takes any other text as the EDTF it is stored as, without the space around it', () => {
		expect( readEdtfText( ' 1984?/2004~ ', newDateFormat() ) ).toEqual( { kind: 'date', iso: '1984?/2004~' } );
	} );

	it( 'takes text that is not a calendar date as EDTF, such as a season', () => {
		expect( readEdtfText( '2001-21', newDateFormat() ) ).toEqual( { kind: 'date', iso: '2001-21' } );
	} );

	it( 'reads empty text as empty', () => {
		expect( readEdtfText( '  ', newDateFormat() ) ).toEqual( { kind: 'empty' } );
	} );

} );
