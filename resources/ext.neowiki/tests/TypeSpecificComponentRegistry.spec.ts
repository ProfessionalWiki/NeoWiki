import { describe, expect, it } from 'vitest';
import { TypeSpecificComponentRegistry, TypeSpecificStuff } from '@/TypeSpecificComponentRegistry.ts';

describe( 'TypeSpecificComponentRegistry', () => {

	const registerComponent = (
		registry: TypeSpecificComponentRegistry,
		type: string,
		stuff: Partial<TypeSpecificStuff> = {},
	): void => {
		const mockComponent = {} as any;

		const defaultStuff: TypeSpecificStuff = {
			valueDisplayComponent: mockComponent,
			valueEditor: mockComponent,
			attributesEditor: mockComponent,
			label: 'Default Label',
			icon: 'Default Icon',
		};

		registry.registerType( type, { ...defaultStuff, ...stuff } );
	};

	describe( 'getPropertyTypes', () => {

		it( 'returns an empty array when no types are registered', () => {
			const registry = new TypeSpecificComponentRegistry();

			expect( registry.getPropertyTypes() ).toEqual( [] );
		} );

		it( 'returns all registered types', () => {
			const registry = new TypeSpecificComponentRegistry();

			registerComponent( registry, 'string' );
			registerComponent( registry, 'number' );
			registerComponent( registry, 'boolean' );

			expect( registry.getPropertyTypes() ).toEqual( [ 'string', 'number', 'boolean' ] );
		} );

	} );

	describe( 'getLabelsAndIcons', () => {

		it( 'returns an empty array when no types are registered', () => {
			const registry = new TypeSpecificComponentRegistry();

			const labelsAndIcons = registry.getLabelsAndIcons();

			expect( labelsAndIcons ).toEqual( [] );
		} );

		it( 'returns labels and icons for all registered types', () => {
			const registry = new TypeSpecificComponentRegistry();

			registerComponent( registry, 'string', { label: 'String', icon: 'string-icon' } );
			registerComponent( registry, 'number', { label: 'Number', icon: 'number-icon' } );
			registerComponent( registry, 'boolean', { label: 'Boolean', icon: 'boolean-icon' } );

			expect( registry.getLabelsAndIcons() ).toStrictEqual( [
				{ value: 'string', label: 'String', icon: 'string-icon' },
				{ value: 'number', label: 'Number', icon: 'number-icon' },
				{ value: 'boolean', label: 'Boolean', icon: 'boolean-icon' },
			] );
		} );

	} );

	describe( 'getValueDisplayComponent', () => {
		it( 'returns the correct value display component for a registered type', () => {
			const registry = new TypeSpecificComponentRegistry();
			registerComponent( registry, 'url', { valueDisplayComponent: { name: 'UrlWrong' } } );
			registerComponent( registry, 'string', { valueDisplayComponent: { name: 'StringRight' } } );
			registerComponent( registry, 'number', { valueDisplayComponent: { name: 'NumberWrong' } } );

			const result = registry.getValueDisplayComponent( 'string' );
			expect( result ).toStrictEqual( { name: 'StringRight' } );
		} );

		it( 'throws an error for an unregistered type', () => {
			const registry = new TypeSpecificComponentRegistry();
			expect( () => registry.getValueDisplayComponent( 'unregistered' ) )
				.toThrow( 'Unknown property type: unregistered' );
		} );
	} );

	describe( 'getValueEditingComponent', () => {
		it( 'returns the correct value editing component for a registered type', () => {
			const registry = new TypeSpecificComponentRegistry();
			registerComponent( registry, 'url', { valueEditor: { name: 'UrlWrong' } } );
			registerComponent( registry, 'string', { valueEditor: { name: 'StringRight' } } );
			registerComponent( registry, 'number', { valueEditor: { name: 'NumberWrong' } } );

			const result = registry.getValueEditingComponent( 'string' );
			expect( result ).toStrictEqual( { name: 'StringRight' } );
		} );

		it( 'throws an error for an unregistered type', () => {
			const registry = new TypeSpecificComponentRegistry();
			expect( () => registry.getValueEditingComponent( 'unregistered' ) )
				.toThrow( 'Unknown property type: unregistered' );
		} );
	} );

	describe( 'getAttributesEditor', () => {
		it( 'returns the correct attributes editor component for a registered type', () => {
			const registry = new TypeSpecificComponentRegistry();
			registerComponent( registry, 'url', { attributesEditor: { name: 'UrlWrong' } } );
			registerComponent( registry, 'string', { attributesEditor: { name: 'StringRight' } } );
			registerComponent( registry, 'number', { attributesEditor: { name: 'NumberWrong' } } );

			const result = registry.getAttributesEditor( 'string' );
			expect( result ).toStrictEqual( { name: 'StringRight' } );
		} );

		it( 'throws an error for an unregistered type', () => {
			const registry = new TypeSpecificComponentRegistry();
			expect( () => registry.getAttributesEditor( 'unregistered' ) )
				.toThrow( 'Unknown property type: unregistered' );
		} );
	} );

	describe( 'registerEditingComponents', () => {
		function registerWithoutEditingComponents( registry: TypeSpecificComponentRegistry, type: string ): void {
			registry.registerType( type, { valueDisplayComponent: {}, label: 'Text', icon: 'Icon' } );
		}

		// As when an extension registers a type under the name of one of NeoWiki's own, whose editing components load later.
		it( 'keeps the editing components a type was registered with', () => {
			const registry = new TypeSpecificComponentRegistry();
			registerWithoutEditingComponents( registry, 'text' );
			registerComponent( registry, 'text', { valueEditor: { name: 'ExtensionInput' } } );

			registry.registerEditingComponents( 'text', { valueEditor: { name: 'TextInput' }, attributesEditor: { name: 'TextAttributes' } } );

			expect( registry.getValueEditingComponent( 'text' ) ).toStrictEqual( { name: 'ExtensionInput' } );
		} );

		it( 'gives a type registered without editing components each one registered for it later', () => {
			const registry = new TypeSpecificComponentRegistry();
			registerWithoutEditingComponents( registry, 'text' );

			registry.registerEditingComponents( 'text', { valueEditor: { name: 'TextInput' } } );
			registry.registerEditingComponents( 'text', { attributesEditor: { name: 'TextAttributes' } } );

			expect( registry.getValueEditingComponent( 'text' ) ).toStrictEqual( { name: 'TextInput' } );
			expect( registry.getAttributesEditor( 'text' ) ).toStrictEqual( { name: 'TextAttributes' } );
		} );

		it( 'adds no editing component to a type registered with its own', () => {
			const registry = new TypeSpecificComponentRegistry();
			registerComponent( registry, 'number' );

			registry.registerEditingComponents( 'number', { displayAttributesEditor: { name: 'NumberDisplay' } } );

			expect( registry.getDisplayAttributesEditor( 'number' ) ).toBeUndefined();
		} );

		it( 'refuses to give the input of a type whose editing components are not registered', () => {
			const registry = new TypeSpecificComponentRegistry();
			registerWithoutEditingComponents( registry, 'text' );

			expect( () => registry.getValueEditingComponent( 'text' ) ).toThrow( 'text' );
		} );

		it( 'refuses to give the attributes editor of a type only its input is registered for', () => {
			const registry = new TypeSpecificComponentRegistry();
			registerWithoutEditingComponents( registry, 'text' );
			registry.registerEditingComponents( 'text', { valueEditor: { name: 'TextInput' } } );

			expect( () => registry.getAttributesEditor( 'text' ) ).toThrow( 'text' );
		} );
	} );

	describe( 'getDisplayAttributesEditor', () => {
		it( 'returns the Display Attributes editor of a registered type', () => {
			const registry = new TypeSpecificComponentRegistry();
			registerComponent( registry, 'url', { displayAttributesEditor: { name: 'UrlWrong' } } );
			registerComponent( registry, 'number', { displayAttributesEditor: { name: 'NumberRight' } } );
			registerComponent( registry, 'date', { displayAttributesEditor: { name: 'DateWrong' } } );

			expect( registry.getDisplayAttributesEditor( 'number' ) ).toStrictEqual( { name: 'NumberRight' } );
		} );

		it( 'returns none for a type without Display Attributes to edit', () => {
			const registry = new TypeSpecificComponentRegistry();
			registerComponent( registry, 'text' );

			expect( registry.getDisplayAttributesEditor( 'text' ) ).toBeUndefined();
		} );
	} );

	describe( 'getLabel', () => {
		it( 'returns the label for a registered type', () => {
			const registry = new TypeSpecificComponentRegistry();
			registerComponent( registry, 'url', { label: 'UrlWrong' } );
			registerComponent( registry, 'string', { label: 'StringRight' } );
			registerComponent( registry, 'number', { label: 'NumberWrong' } );

			const result = registry.getLabel( 'string' );
			expect( result ).toEqual( 'StringRight' );
		} );

		it( 'throws an error for an unregistered type', () => {
			const registry = new TypeSpecificComponentRegistry();
			expect( () => registry.getLabel( 'unregistered' ) )
				.toThrow( 'Unknown property type: unregistered' );
		} );
	} );

	describe( 'unregistered-type fallback', () => {

		const fallback: TypeSpecificStuff = {
			valueDisplayComponent: { name: 'UnknownDisplay' } as any,
			valueEditor: { name: 'UnknownEditor' } as any,
			attributesEditor: { name: 'UnknownAttributes' } as any,
			label: 'fallback-label',
			icon: 'fallback-icon',
		};

		function newRegistryWithFallback(): TypeSpecificComponentRegistry {
			const registry = new TypeSpecificComponentRegistry();
			registerComponent( registry, 'string', { valueDisplayComponent: { name: 'StringDisplay' } as any } );
			registry.setUnregisteredTypeFallback( fallback );
			return registry;
		}

		it( 'returns the fallback components for an unregistered type', () => {
			const registry = newRegistryWithFallback();

			expect( registry.getValueDisplayComponent( 'color' ) ).toBe( fallback.valueDisplayComponent );
			expect( registry.getValueEditingComponent( 'color' ) ).toBe( fallback.valueEditor );
			expect( registry.getAttributesEditor( 'color' ) ).toBe( fallback.attributesEditor );
			expect( registry.getLabel( 'color' ) ).toBe( 'fallback-label' );
			expect( registry.getIcon( 'color' ) ).toBe( 'fallback-icon' );
		} );

		it( 'still returns the registered component for a known type', () => {
			const registry = newRegistryWithFallback();

			expect( registry.getValueDisplayComponent( 'string' ) ).toStrictEqual( { name: 'StringDisplay' } );
		} );

		it( 'does not list the fallback among the selectable types', () => {
			const registry = newRegistryWithFallback();

			expect( registry.getPropertyTypes() ).toEqual( [ 'string' ] );
			expect( registry.getLabelsAndIcons().map( ( entry ) => entry.value ) ).toEqual( [ 'string' ] );
		} );

	} );

} );
