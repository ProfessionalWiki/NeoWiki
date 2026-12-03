import { describe, expect, it } from 'vitest';
import { type EdtfProperty, EdtfType, newEdtfProperty, showAsOf } from '@/domain/propertyTypes/Edtf';

describe( 'EdtfType', () => {

	const edtfType = new EdtfType();

	it( 'reads how the date shows from the Property Definition', () => {
		expect( edtfType.createPropertyDefinitionFromJson( newEdtfProperty(), { showAs: 'edtfAndWords' } ).showAs ).toBe( 'edtfAndWords' );
	} );

	it( 'shows the date in words where the property names no way to show it', () => {
		expect( showAsOf( newEdtfProperty() ) ).toBe( 'words' );
	} );

	it( 'shows the date in words where the property names a way NeoWiki does not know', () => {
		expect( showAsOf( { showAs: 'reading' } as unknown as EdtfProperty ) ).toBe( 'words' );
	} );

	it( 'makes how the date shows a Display Attribute', () => {
		expect( edtfType.getDisplayAttributeNames() ).toEqual( [ 'showAs' ] );
	} );

} );
