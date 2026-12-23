import { describe, expect, it } from 'vitest';
import { NeoWikiExtension } from '@/NeoWikiExtension';
import { registerBuiltInAttributesEditors } from '@/presentation/builtInAttributesEditors';
import { NumberType } from '@/domain/propertyTypes/Number';

describe( 'registerBuiltInAttributesEditors', () => {

	it( 'gives each of NeoWiki\'s own Property Types its attributes editor', () => {
		const registry = new NeoWikiExtension().getTypeSpecificComponentRegistry();

		registerBuiltInAttributesEditors( registry );

		expect( () => registry.getPropertyTypes().forEach( ( type ) => registry.getAttributesEditor( type ) ) ).not.toThrow();
	} );

	it( 'gives the number type its Display Attributes editor', () => {
		const registry = new NeoWikiExtension().getTypeSpecificComponentRegistry();

		registerBuiltInAttributesEditors( registry );

		expect( registry.getDisplayAttributesEditor( NumberType.typeName ) ).toBeDefined();
	} );

} );
