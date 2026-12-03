import { describe, expect, it } from 'vitest';
import { computed } from 'vue';
import { flushPromises } from '@vue/test-utils';
import { EdtfReadings } from '@/presentation/EdtfReadings';
import type { EdtfHumanizer } from '@/domain/EdtfHumanizer';

class SpyHumanizer implements EdtfHumanizer {

	public readonly requests: string[][] = [];

	public async humanize( values: string[], language: string ): Promise<Map<string, string | null>> {
		this.requests.push( values );
		return new Map( values.map( ( value ) => [ value, `${ value } in ${ language }` ] ) );
	}

}

class FailingHumanizer implements EdtfHumanizer {

	public async humanize(): Promise<Map<string, string | null>> {
		throw new Error( 'Error humanizing EDTF values' );
	}

}

describe( 'EdtfReadings', () => {

	it( 'updates what reads a reading, in the language it was made with, when the reading arrives', async () => {
		const readings = new EdtfReadings( new SpyHumanizer(), 'nl' );
		const shown = computed( () => readings.readingOf( '1850~' ) );
		expect( shown.value ).toBeNull();

		await flushPromises();

		expect( shown.value ).toBe( '1850~ in nl' );
	} );

	it( 'asks for the values read in the same tick in one request', async () => {
		const humanizer = new SpyHumanizer();
		const readings = new EdtfReadings( humanizer, 'en' );

		readings.readingOf( '1850~' );
		readings.readingOf( '1985?' );
		await flushPromises();

		expect( humanizer.requests ).toEqual( [ [ '1850~', '1985?' ] ] );
	} );

	it( 'asks for each value once', async () => {
		const humanizer = new SpyHumanizer();
		const readings = new EdtfReadings( humanizer, 'en' );

		readings.readingOf( '1850~' );
		readings.readingOf( '1850~' );
		await flushPromises();
		readings.readingOf( '1850~' );
		readings.readingOf( '1985?' );
		await flushPromises();

		expect( humanizer.requests ).toEqual( [ [ '1850~' ], [ '1985?' ] ] );
	} );

	it( 'leaves values without a reading when their request fails', async () => {
		const readings = new EdtfReadings( new FailingHumanizer(), 'en' );

		readings.readingOf( '1850~' );
		await flushPromises();

		expect( readings.readingOf( '1850~' ) ).toBeNull();
	} );

} );
