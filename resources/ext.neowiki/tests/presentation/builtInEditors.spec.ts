import { describe, expect, it } from 'vitest';
import { NeoWikiExtension } from '@/NeoWikiExtension';
import { registerBuiltInEditors } from '@/presentation/builtInEditors';
import MonolingualTextInput from '@/components/Value/MonolingualTextInput.vue';
import MonolingualTextAttributesEditor from '@/components/SchemaEditor/Property/MonolingualTextAttributesEditor.vue';
import NumberDisplayAttributesEditor from '@/components/DisplayAttributes/NumberDisplayAttributesEditor.vue';
import { MonolingualTextType } from '@/domain/propertyTypes/MonolingualText';
import { NumberType } from '@/domain/propertyTypes/Number';

describe( 'registerBuiltInEditors', () => {

	it( 'gives NeoWiki\'s own Property Types their editor and attributes editor', () => {
		const registry = new NeoWikiExtension().getTypeSpecificComponentRegistry();

		registerBuiltInEditors( registry );

		expect( registry.getValueEditingComponent( MonolingualTextType.typeName ) ).toBe( MonolingualTextInput );
		expect( registry.getAttributesEditor( MonolingualTextType.typeName ) ).toBe( MonolingualTextAttributesEditor );
	} );

	it( 'gives NeoWiki\'s own Property Types their Display Attributes editor', () => {
		const registry = new NeoWikiExtension().getTypeSpecificComponentRegistry();

		registerBuiltInEditors( registry );

		expect( registry.getDisplayAttributesEditor( NumberType.typeName ) ).toBe( NumberDisplayAttributesEditor );
	} );

} );
