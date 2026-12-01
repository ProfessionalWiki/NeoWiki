import { describe, expect, it } from 'vitest';
import { inTypeSelectorOrder } from '@/components/SchemaEditor/typeSelectorOrder.ts';
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { OPTIONAL_PROPERTY_TYPES } from '@/presentation/optionalPropertyTypes.ts';

function typesInSelectorOrder( types: string[] ): string[] {
	return inTypeSelectorOrder( types.map( ( value ) => ( { value } ) ) ).map( ( option ) => option.value );
}

function typesNeoWikiRegisters(): string[] {
	return [
		...NeoWikiExtension.getInstance().getTypeSpecificComponentRegistry().getPropertyTypes(),
		...OPTIONAL_PROPERTY_TYPES.map( ( type ) => type.typeName ),
	];
}

describe( 'inTypeSelectorOrder', () => {

	it( 'lists the types of other extensions after NeoWiki\'s own, in the order they registered', () => {
		expect( typesInSelectorOrder( [ 'shape', 'text', 'color', 'number' ] ) ).toEqual( [ 'text', 'number', 'shape', 'color' ] );
	} );

	it( 'lists every Property Type NeoWiki registers before a type another extension registered first', () => {
		const types = typesInSelectorOrder( [ 'color', ...typesNeoWikiRegisters() ] );

		expect( types[ types.length - 1 ] ).toBe( 'color' );
	} );

} );
