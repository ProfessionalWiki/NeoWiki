import { describe, expect, it } from 'vitest';
import { markRaw } from 'vue';
import { OPTIONAL_PROPERTY_TYPES, registerEnabledPropertyTypes } from '@/presentation/optionalPropertyTypes';
import { FrontendRegistrar } from '@/presentation/FrontendRegistrar';
import { TypeSpecificComponentRegistry } from '@/TypeSpecificComponentRegistry';
import { PropertyTypeRegistry } from '@/domain/PropertyType';
import { ViewTypeRegistry } from '@/ViewTypeRegistry';
import type { PropertyTypeRegistration } from '@/domain/PropertyTypeRegistration';
import { ValueType, newStringValue } from '@/domain/Value';
import { newEdtfProperty } from '@/domain/propertyTypes/Edtf';
import { setupMwMock } from '../VueTestHelpers';

function registration( typeName: string ): PropertyTypeRegistration {
	const stub = markRaw( { render: (): null => null } );
	return {
		typeName,
		valueType: ValueType.String,
		displayAttributeNames: [],
		createPropertyDefinitionFromJson: ( base ) => base,
		getExampleValue: () => newStringValue( 'x' ),
		displayComponent: stub,
		inputComponent: stub,
		attributesEditor: stub,
		label: `label-${ typeName }`,
		icon: 'icon' as any,
	};
}

function registerEdtf(): { componentRegistry: TypeSpecificComponentRegistry; typeRegistry: PropertyTypeRegistry } {
	setupMwMock( { config: { wgNeoWikiEnabledPropertyTypes: [ 'edtf' ] } } );
	const componentRegistry = new TypeSpecificComponentRegistry();
	const typeRegistry = new PropertyTypeRegistry();

	registerEnabledPropertyTypes( new FrontendRegistrar( componentRegistry, typeRegistry, new ViewTypeRegistry(), [], [] ), OPTIONAL_PROPERTY_TYPES );

	return { componentRegistry, typeRegistry };
}

function typeNamesRegisteredFrom( optionalTypes: readonly PropertyTypeRegistration[] ): string[] {
	const typeRegistry = new PropertyTypeRegistry();

	registerEnabledPropertyTypes(
		new FrontendRegistrar( new TypeSpecificComponentRegistry(), typeRegistry, new ViewTypeRegistry(), [], [] ),
		optionalTypes,
	);

	return typeRegistry.getTypeNames();
}

describe( 'registerEnabledPropertyTypes', () => {
	it( 'registers an optional Property Type the wiki turns on', () => {
		setupMwMock( { config: { wgNeoWikiEnabledPropertyTypes: [ 'color' ] } } );

		expect( typeNamesRegisteredFrom( [ registration( 'shape' ), registration( 'color' ) ] ) ).toEqual( [ 'color' ] );
	} );

	it( 'registers EDTF date where the wiki turns it on', () => {
		expect( registerEdtf().typeRegistry.getTypeNames() ).toContain( 'edtf' );
	} );

	it( 'lets EDTF date read its values as text, as in the names of Subjects', () => {
		expect( registerEdtf().componentRegistry.getValueText( 'edtf' ) ).toBeTypeOf( 'function' );
	} );

	it( 'lets EDTF date read how it shows from a Property Definition', () => {
		expect( registerEdtf().typeRegistry.getType( 'edtf' ).createPropertyDefinitionFromJson( newEdtfProperty(), { showAs: 'edtf' } ) )
			.toHaveProperty( 'showAs', 'edtf' );
	} );

	it( 'lets Schemas and Layouts choose how EDTF date shows', () => {
		expect( registerEdtf().componentRegistry.getDisplayAttributesEditor( 'edtf' ) ).toBeDefined();
	} );

	it( 'registers no optional Property Type on a page that does not say which are on', () => {
		setupMwMock();

		expect( typeNamesRegisteredFrom( [ registration( 'color' ) ] ) ).toEqual( [] );
	} );
} );
