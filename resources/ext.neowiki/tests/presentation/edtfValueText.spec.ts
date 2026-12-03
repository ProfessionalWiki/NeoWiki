import { describe, expect, it } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { edtfValueText } from '@/presentation/edtfValueText';
import { EdtfReadings } from '@/presentation/EdtfReadings';
import type { EdtfHumanizer } from '@/domain/EdtfHumanizer';
import { newStringValue } from '@/domain/Value';

const humanizer: EdtfHumanizer = {
	humanize: async ( values ) => new Map( values.map( ( value ) => [ value, value === '1850~' ? 'Circa 1850' : null ] ) ),
};

describe( 'edtfValueText', () => {

	it( 'reads each part as its reading, or as written where it has none', async () => {
		const readings = new EdtfReadings( humanizer, 'en' );
		readings.readingOf( '1850~' );
		readings.readingOf( '1984' );
		await flushPromises();

		expect( edtfValueText( readings, newStringValue( '1850~', ' ', '1984' ) ) ).toBe( 'Circa 1850, 1984' );
	} );

	it( 'reads a value without a part that holds text as no text', () => {
		expect( edtfValueText( new EdtfReadings( humanizer, 'en' ), newStringValue( ' ' ) ) ).toBeNull();
	} );

} );
