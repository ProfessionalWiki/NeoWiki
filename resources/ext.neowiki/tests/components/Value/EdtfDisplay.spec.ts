import { flushPromises } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import EdtfDisplay from '@/components/Value/EdtfDisplay.vue';
import { newStringValue } from '@/domain/Value';
import { newEdtfProperty } from '@/domain/propertyTypes/Edtf';
import type { EdtfHumanizer } from '@/domain/EdtfHumanizer';
import { EdtfReadings } from '@/presentation/EdtfReadings';
import { Service } from '@/NeoWikiServices';
import { createTestWrapper } from '../../VueTestHelpers.ts';

const humanizer: EdtfHumanizer = {
	humanize: async ( values ) => new Map( values.map( ( value ) => [ value, value === '1850~' ? 'Circa 1850' : null ] ) ),
};

describe( 'EdtfDisplay', () => {

	it( 'shows each value with its reading after it, where it has one', async () => {
		const wrapper = createTestWrapper(
			EdtfDisplay,
			{ value: newStringValue( '1850~', '1984' ), property: newEdtfProperty() },
			{ [ Service.EdtfReadings ]: new EdtfReadings( humanizer, 'en' ) },
		);

		await flushPromises();

		expect( wrapper.text() ).toBe( '1850~ (Circa 1850), 1984' );
	} );

} );
