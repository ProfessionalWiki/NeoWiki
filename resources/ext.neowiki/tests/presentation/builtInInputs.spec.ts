import { describe, expect, it } from 'vitest';
import { NeoWikiExtension } from '@/NeoWikiExtension';
import { registerBuiltInInputs } from '@/presentation/builtInInputs';

describe( 'registerBuiltInInputs', () => {

	it( 'gives each of NeoWiki\'s own Property Types its input', () => {
		const registry = new NeoWikiExtension().getTypeSpecificComponentRegistry();

		registerBuiltInInputs( registry );

		expect( () => registry.getPropertyTypes().forEach( ( type ) => registry.getValueEditingComponent( type ) ) ).not.toThrow();
	} );

} );
