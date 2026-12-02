import { describe, expect, it } from 'vitest';
import { newNumberProperty } from '@/domain/propertyTypes/Number';
import { displayAttributesOf, withoutDisplayAttributes } from '@/components/SchemaEditor/displayAttributeEditing.ts';

describe( 'displayAttributesOf', () => {
	it( 'takes the Display Attributes the property sets, and nothing else', () => {
		const property = newNumberProperty( { precision: 2, minimum: 1 } );

		expect( displayAttributesOf( property, [ 'precision' ] ) ).toStrictEqual( { precision: 2 } );
	} );
} );

describe( 'withoutDisplayAttributes', () => {
	it( 'drops the Display Attributes and keeps every other field', () => {
		const property = newNumberProperty( { name: 'Score', required: true, precision: 2, minimum: 1 } );

		expect( withoutDisplayAttributes( property, [ 'precision' ] ) )
			.toEqual( newNumberProperty( { name: 'Score', required: true, minimum: 1 } ) );
	} );
} );
