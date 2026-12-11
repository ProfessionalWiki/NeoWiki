import { describe, expect, it } from 'vitest';
import { markRaw } from 'vue';
import { PropertyTypeAdapter } from '@/presentation/PropertyTypeAdapter';
import type { PropertyTypeRegistration } from '@/domain/PropertyTypeRegistration';
import { ValueType, newStringValue } from '@/domain/Value';
import { type PropertyDefinition, PropertyName } from '@/domain/PropertyDefinition';

function minimalRegistration( overrides: Partial<PropertyTypeRegistration> = {} ): PropertyTypeRegistration {
	const stub = markRaw( { render: () => null } );
	return {
		typeName: 'faketype',
		valueType: ValueType.String,
		displayAttributeNames: [ 'color' ],
		createPropertyDefinitionFromJson: ( base ) => base,
		getExampleValue: () => newStringValue( 'x' ),
		displayComponent: stub,
		inputComponent: stub,
		attributesEditor: stub,
		label: 'faketype-label',
		icon: 'fakeicon' as any,
		...overrides,
	};
}

function newDefinition( description: string ): PropertyDefinition {
	return { name: new PropertyName( 'P' ), type: 'faketype', description, required: false };
}

describe( 'PropertyTypeAdapter', () => {
	it( 'exposes typeName from the registration', () => {
		const adapter = new PropertyTypeAdapter( minimalRegistration( { typeName: 'mytype' } ) );
		expect( adapter.getTypeName() ).toBe( 'mytype' );
	} );

	it( 'exposes valueType from the registration', () => {
		const adapter = new PropertyTypeAdapter( minimalRegistration( { valueType: ValueType.Number } ) );
		expect( adapter.getValueType() ).toBe( ValueType.Number );
	} );

	it( 'delegates getDisplayAttributeNames to the registration', () => {
		const adapter = new PropertyTypeAdapter( minimalRegistration( { displayAttributeNames: [ 'size' ] } ) );
		expect( adapter.getDisplayAttributeNames() ).toEqual( [ 'size' ] );
	} );

	it( 'takes the active Constraints of a definition from the registration', () => {
		const adapter = new PropertyTypeAdapter( minimalRegistration( {
			activeConstraints: ( property ) => [ property.description ],
		} ) );

		expect( adapter.getActiveConstraints( newDefinition( 'palette' ) ) ).toEqual( [ 'palette' ] );
	} );

	it( 'has no active Constraints for a registration that declares none', () => {
		const adapter = new PropertyTypeAdapter( minimalRegistration() );

		expect( adapter.getActiveConstraints( newDefinition( 'palette' ) ) ).toEqual( [] );
	} );
} );
