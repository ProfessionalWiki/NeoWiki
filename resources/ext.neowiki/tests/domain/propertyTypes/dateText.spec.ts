import { describe, expect, it } from 'vitest';
import { dateTextOf, DateTextReading, formatDateForDisplay, readDateText } from '@/domain/propertyTypes/dateText';
import { newDateFormat } from '@/TestHelpers';

// On a wiki that displays dates otherwise, so that these texts are read and not recognized as the displayed form.
const read = ( text: string, language = 'en' ): DateTextReading =>
	readDateText( text, newDateFormat( { language, day: 'Y-m-d', month: 'Y-m' } ) );

describe( 'readDateText', () => {

	it( 'reads nothing from whitespace', () => {
		expect( read( '  ' ) ).toEqual( { kind: 'empty' } );
	} );

	it.each( [
		[ 'a year', '1984', '1984' ],
		[ 'a year and month', '1984-06', '1984-06' ],
		[ 'a full date', '1984-06-15', '1984-06-15' ],
		[ 'a short year', '984', '0984' ],
		[ 'unpadded ISO parts', '1984-6-5', '1984-06-05' ],
		[ 'year first with slashes', '1984/06/15', '1984-06-15' ],
		[ 'year first with dots', '1984.06.15', '1984-06-15' ],
		[ 'day first with dots', '15.6.1984', '1984-06-15' ],
		[ 'month and year with a slash', '6/1984', '1984-06' ],
		[ 'a month name and year', 'June 1984', '1984-06' ],
		[ 'an abbreviated month name', 'Jun 1984', '1984-06' ],
		[ 'a month name in any case', 'JUNE 1984', '1984-06' ],
		[ 'day, month name, year', '15 June 1984', '1984-06-15' ],
		[ 'month name, day, year', 'June 15, 1984', '1984-06-15' ],
		[ 'month name, day, year without the comma', 'Jun 15 1984', '1984-06-15' ],
		[ 'surrounding whitespace', '  1984-06  ', '1984-06' ],
		[ 'Arabic-Indic digits', '٢٠٢٠-٠٦', '2020-06' ],
		[ 'Persian digits', '۱۹۸۴', '1984' ],
		[ 'fullwidth digits', '２０２０', '2020' ],
		[ 'Bengali digits', '১৯৮৪-০৬', '1984-06' ],
		[ 'a day with its ordinal', '15th June 1984', '1984-06-15' ],
		[ 'month name, ordinal day, year', 'June 1st, 1984', '1984-06-01' ],
		[ 'the four-letter September', '15 Sept 1984', '1984-09-15' ],
		[ 'the day of the month', 'the 15th of June 1984', '1984-06-15' ],
		[ 'a spreadsheet form with dashes', '15-Jun-1984', '1984-06-15' ],
		[ 'a spreadsheet form with dots', '15.jun.1984', '1984-06-15' ],
		[ 'a month and year with a dot', '6.1984', '1984-06' ],
		[ 'a dashed day-first date', '15-06-1984', '1984-06-15' ],
		[ 'an invisible mark pasted along', '1984-06-15\u200e', '1984-06-15' ],
	] )( 'reads %s', ( _description: string, text: string, iso: string ) => {
		expect( read( text ) ).toEqual( { kind: 'date', iso } );
	} );

	it.each( [
		[ 'German, with a dotted day', '15. Juni 1984', 'de', '1984-06-15' ],
		[ 'Spanish, with its fillers', '15 de junio de 1984', 'es', '1984-06-15' ],
		[ 'Polish, with the month inflected', '15 czerwca 1984', 'pl', '1984-06-15' ],
		[ 'Russian, with its year marker', '15 июня 1984 г.', 'ru', '1984-06-15' ],
		[ 'Hungarian, year first with dots', '1984. jún. 15.', 'hu', '1984-06-15' ],
		[ 'Vietnamese, whose month name holds a number', '15 thg 6, 1984', 'vi', '1984-06-15' ],
		[ 'Hebrew, with the month prefixed', '15 ביוני 1984', 'he', '1984-06-15' ],
		[ 'Japanese', '1984年6月15日', 'ja', '1984-06-15' ],
		[ 'Korean, with spaces', '1984년 6월', 'ko', '1984-06' ],
		[ 'Czech, numeric with spaces', '15. 6. 1984', 'cs', '1984-06-15' ],
		[ 'French, with the ordinal first', '1er juin 1984', 'fr', '1984-06-01' ],
		[ 'Dutch, with an ordinal day', '2e juni 1984', 'nl', '1984-06-02' ],
		[ 'Russian, a year with its marker', '1984 г.', 'ru', '1984' ],
		[ 'Bulgarian, numeric with the year marker', '15.06.1984 г.', 'bg', '1984-06-15' ],
		[ 'Latvian, a year with its marker', '1984. g.', 'lv', '1984' ],
		[ 'Turkish, in upper case', '15 HAZİRAN 1984', 'tr', '1984-06-15' ],
		[ 'Greek, with the month in the nominative', 'Ιούνιος 1984', 'el', '1984-06' ],
		[ 'Urdu, with the Arabic comma', '15 جون، 1984', 'ur', '1984-06-15' ],
		[ 'Hindi, in Devanagari digits', '१५ जून १९८४', 'hi', '1984-06-15' ],
		[ 'Thai, with its dotted abbreviation', '15 มิ.ย. 1984', 'th', '1984-06-15' ],
		[ 'Russian, a month name ending in the year marker\'s letter', '1984 авг.', 'ru', '1984-08' ],
		[ 'Catalan, with a typed apostrophe', '15 d\'abril de 1984', 'ca', '1984-04-15' ],
		[ 'German, with the umlaut as a separate mark', '15. Ma\u0308rz 1984', 'de', '1984-03-15' ],
	] )( 'reads %s', ( _description: string, text: string, language: string, iso: string ) => {
		expect( read( text, language ) ).toEqual( { kind: 'date', iso } );
	} );

	describe( 'reads back what the display writes', () => {
		const languages = [
			'en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'sv', 'fi', 'cs', 'pl', 'hu', 'ru', 'uk', 'el', 'tr',
			'he', 'ar', 'fa', 'hi', 'th', 'vi', 'id', 'ja', 'zh', 'ko', 'lv', 'ca', 'gd',
		];
		const isos = [ '1984', '1984-01', '1984-06', '1984-06-15', '1984-08-15', '0984-02-29', '2000-12' ];

		it.each( languages.flatMap( ( language ) => isos.map( ( iso ) => [ language, iso ] ) ) )(
			'in %s, %s',
			( language: string, iso: string ) => {
				expect( read( formatDateForDisplay( iso, newDateFormat( { language } ) ), language ) ).toEqual( { kind: 'date', iso } );
			},
		);
	} );

	it( 'reads a month name in the reader\'s language', () => {
		expect( read( 'juin 1984', 'fr' ) ).toEqual( { kind: 'date', iso: '1984-06' } );
	} );

	it( 'reads an English month name whatever the reader\'s language', () => {
		expect( read( 'June 1984', 'fr' ) ).toEqual( { kind: 'date', iso: '1984-06' } );
	} );

	it( 'reads a slashed date day first and offers the month-first reading', () => {
		expect( read( '06/07/1984' ) ).toEqual( { kind: 'date', iso: '1984-07-06', alternative: '1984-06-07' } );
	} );

	it( 'cannot read a two-digit year in the form the wiki displays dates in', () => {
		expect( readDateText( '15 June 84', newDateFormat( { day: 'j F Y' } ) ) ).toEqual( { kind: 'unreadable', problem: 'not-a-date' } );
	} );

	it( 'offers no alternative when only one reading is a date', () => {
		expect( read( '15/06/1984' ) ).toEqual( { kind: 'date', iso: '1984-06-15' } );
	} );

	it( 'reads a slashed date month first when the day cannot be a month', () => {
		expect( read( '06/15/1984' ) ).toEqual( { kind: 'date', iso: '1984-06-15' } );
	} );

	it( 'offers no alternative when both readings are the same day', () => {
		expect( read( '06/06/1984' ) ).toEqual( { kind: 'date', iso: '1984-06-06' } );
	} );

	it.each( [
		[ 'words', 'next tuesday' ],
		[ 'a two-digit year, whose century is a guess', '84' ],
		[ 'a negative year', '-0044' ],
		[ 'a five-digit year', '19840' ],
		[ 'a time', '1984-06-15T10:00' ],
		[ 'a month name alone', 'June' ],
		[ 'two days', 'June 15/16 1984' ],
		[ 'two years', 'June 1984 1985' ],
		[ 'two month names', 'June or July 1984' ],
		[ 'a qualifier', 'circa June 1984' ],
		[ 'an era', '15 March 1044 BC' ],
	] )( 'cannot read %s', ( _description: string, text: string ) => {
		expect( read( text ) ).toEqual( { kind: 'unreadable', problem: 'not-a-date' } );
	} );

	it( 'cannot read a weekday that English abbreviates as a month', () => {
		expect( read( 'mar. 12 juin 1984', 'fr' ) ).toEqual( { kind: 'unreadable', problem: 'not-a-date' } );
	} );

	it( 'cannot read a number it does not know the form of, rather than lose the day', () => {
		expect( read( '15ème juin 1984', 'fr' ) ).toEqual( { kind: 'unreadable', problem: 'not-a-date' } );
	} );

	it( 'cannot read a long run of dots and dashes before a year marker, without stalling', () => {
		expect( read( '.-'.repeat( 50000 ) + 'a г.', 'ru' ) ).toEqual( { kind: 'unreadable', problem: 'not-a-date' } );
	} );

	it( 'cannot read a long list of years, without stalling', () => {
		expect( read( 'in ' + '1984, '.repeat( 5000 ) ) ).toEqual( { kind: 'unreadable', problem: 'not-a-date' } );
	} );

	it( 'rejects year zero', () => {
		expect( read( '0000-06' ) ).toEqual( { kind: 'unreadable', problem: 'year-zero' } );
	} );

	it.each( [ '1984-13', '13/13/1984', '1984-00' ] )( 'rejects the month in %s', ( text: string ) => {
		expect( read( text ) ).toEqual( { kind: 'unreadable', problem: 'invalid-month' } );
	} );

	it( 'rejects a day before the first', () => {
		expect( read( '0.6.1984' ) ).toEqual( { kind: 'unreadable', problem: 'invalid-day', daysInMonth: 30 } );
	} );

	it( 'rejects a day the month does not have, saying how many it has', () => {
		expect( read( '30.2.1985' ) ).toEqual( { kind: 'unreadable', problem: 'invalid-day', daysInMonth: 28 } );
	} );

	it( 'accepts the leap day of a leap year', () => {
		expect( read( '29.2.1984' ) ).toEqual( { kind: 'date', iso: '1984-02-29' } );
	} );

} );

describe( 'dateTextOf', () => {

	it( 'is the display form when that reads back as the date', () => {
		expect( dateTextOf( '1984-06-15', newDateFormat( { language: 'de' } ) ) ).toBe( '15. Juni 1984' );
	} );

	it( 'is the display form where the wiki writes words the browser does not', () => {
		expect( dateTextOf( '1984-06-15', newDateFormat( { day: 'Y F j"id"' } ) ) ).toBe( '1984 June 15id' );
	} );

	it( 'is the display form of a month too', () => {
		expect( dateTextOf( '1984-12', newDateFormat( { month: 'Y-"nî" n-"goe̍h"' } ) ) ).toBe( '1984-nî 12-goe̍h' );
	} );

	it( 'is the stored form when the display form reads two ways', () => {
		expect( dateTextOf( '1984-07-06', newDateFormat( { day: 'd/m/Y' } ) ) ).toBe( '1984-07-06' );
	} );

} );

describe( 'formatDateForDisplay', () => {

	it.each( [ 'not-a-date', '' ] )( 'returns the raw input "%s", which it cannot parse', ( text: string ) => {
		expect( formatDateForDisplay( text, newDateFormat( { day: 'j F Y' } ) ) ).toBe( text );
	} );

	describe( 'in the wiki\'s date format', () => {
		it.each( [
			[ 'ISO 8601', 'xnY-xnm-xnd', '2010-12-01' ],
			[ 'quoted words', '"ngày" j "tháng" n "năm" Y', 'ngày 1 tháng 12 năm 2010' ],
			[ 'other scripts and a right-to-left mark', '\u200fj F Y میلادی', '\u200f1 December 2010 میلادی' ],
		] )( 'writes %s', ( _description: string, format: string, text: string ) => {
			expect( formatDateForDisplay( '2010-12-01', newDateFormat( { day: format } ) ) ).toBe( text );
		} );

		it( 'writes the month by its name, in the genitive or abbreviated, as the format asks', () => {
			const monthNames = { names: Array( 12 ).fill( 'декабрь' ), genitive: Array( 12 ).fill( 'декабря' ), abbrev: Array( 12 ).fill( 'дек' ) };

			expect( formatDateForDisplay( '2010-12-01', newDateFormat( { day: 'F, xg, M', monthNames } ) ) ).toBe( 'декабрь, декабря, дек' );
		} );

		it( 'writes a month in the format for months', () => {
			expect( formatDateForDisplay( '2010-12', newDateFormat( { day: 'd.m.Y', month: 'm.Y' } ) ) ).toBe( '12.2010' );
		} );

		it( 'writes its numbers in the digits of the language, but for those the format wants plain', () => {
			const convertNumber = ( digit: number ): string => '٠١٢٣٤٥٦٧٨٩'[ digit ];

			expect( formatDateForDisplay( '2010-12-01', newDateFormat( { day: 'xnY-m-d', convertNumber } ) ) ).toBe( '2010-١٢-٠١' );
		} );

		it.each( [
			[ 'the digits of the language', 'F Y', '١٩٨٤' ],
			[ 'plain digits where the format wants them', 'xnY-xnm', '1984' ],
		] )( 'writes a year alone as the format for months does, in %s', ( _description: string, month: string, text: string ) => {
			const convertNumber = ( digit: number ): string => '٠١٢٣٤٥٦٧٨٩'[ digit ];

			expect( formatDateForDisplay( '1984', newDateFormat( { month, convertNumber } ) ) ).toBe( text );
		} );

		it.each( [
			[ 'without its leading zero', 'j F Y', '5 June 984' ],
			[ 'in four digits beside a two-digit month', 'Y-m-d', '0984-06-05' ],
		] )( 'writes a year before 1000 %s', ( _description: string, format: string, text: string ) => {
			expect( formatDateForDisplay( '0984-06-05', newDateFormat( { day: format } ) ) ).toBe( text );
		} );
	} );

	describe( 'in the reader\'s language, as the browser writes it', () => {
		it.each( [
			[ 'has a weekday', 'l, j F Y' ],
			[ 'is in another calendar', 'j F xkY' ],
		] )( 'writes a date where the wiki\'s format %s', ( _description: string, format: string ) => {
			expect( formatDateForDisplay( '1984-06-15', newDateFormat( { language: 'de', day: format } ) ) ).toBe( '15. Juni 1984' );
		} );

		it( 'writes a year of the Gregorian calendar in a language whose default calendar is another', () => {
			expect( formatDateForDisplay( '1984', newDateFormat( { language: 'fa' } ) ) ).toBe( '۱۹۸۴' );
		} );

		it( 'falls back to English for a wiki language Intl does not know', () => {
			expect( formatDateForDisplay( '1984-06', newDateFormat( { language: 'not-a-language-tag-!' } ) ) ).toBe( 'Jun 1984' );
		} );
	} );

} );
