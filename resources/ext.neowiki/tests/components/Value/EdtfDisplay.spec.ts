import { flushPromises, VueWrapper } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import EdtfDisplay from '@/components/Value/EdtfDisplay.vue';
import { newStringValue } from '@/domain/Value';
import { EdtfShowAs, newEdtfProperty } from '@/domain/propertyTypes/Edtf';
import type { EdtfHumanizer } from '@/domain/EdtfHumanizer';
import { EdtfReadings } from '@/presentation/EdtfReadings';
import { Service } from '@/NeoWikiServices';
import { createTestWrapper } from '../../VueTestHelpers.ts';

class SpyHumanizer implements EdtfHumanizer {

	public readonly asked: string[] = [];

	public async humanize( values: string[] ): Promise<Map<string, string | null>> {
		this.asked.push( ...values );
		return new Map( values.map( ( value ) => [ value, value === '1850~' ? 'Circa 1850' : null ] ) );
	}

}

describe( 'EdtfDisplay', () => {

	async function display( showAs?: EdtfShowAs, humanizer = new SpyHumanizer() ): Promise<VueWrapper> {
		const wrapper = createTestWrapper(
			EdtfDisplay,
			{ value: newStringValue( '1850~', '1984' ), property: newEdtfProperty( { showAs } ) },
			{ [ Service.EdtfReadings ]: new EdtfReadings( humanizer, 'en' ) },
		);

		await flushPromises();

		return wrapper;
	}

	const readings = ( wrapper: VueWrapper ): string[] =>
		wrapper.findAll( '.ext-neowiki-edtf-value__reading' ).map( ( reading ) => reading.text() );

	it( 'shows each value in words, or as stored where it has no reading', async () => {
		expect( ( await display() ).text() ).toBe( 'Circa 1850, 1984' );
	} );

	it( 'shows each value as stored where the property shows the date as EDTF', async () => {
		expect( ( await display( 'edtf' ) ).text() ).toBe( '1850~, 1984' );
	} );

	it( 'asks for no reading where the property shows the date as EDTF', async () => {
		const humanizer = new SpyHumanizer();

		await display( 'edtf', humanizer );

		expect( humanizer.asked ).toEqual( [] );
	} );

	it( 'shows each value as stored with its reading under it where the property shows both', async () => {
		const wrapper = await display( 'edtfAndWords' );

		expect( wrapper.text() ).toMatch( /^1850~\s*Circa 1850\s*1984$/ );
		expect( readings( wrapper ) ).toEqual( [ 'Circa 1850' ] );
	} );

} );
