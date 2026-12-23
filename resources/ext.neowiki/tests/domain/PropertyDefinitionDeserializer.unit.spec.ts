import { expect, it } from 'vitest';
import { PropertyDefinitionDeserializer } from '@/domain/PropertyDefinition';
import { newBooleanValue, newNumberValue, newStringValue, newUnregisteredTypeValue } from '@/domain/Value';
import { TextProperty, TextType } from '@/domain/propertyTypes/Text';
import { NumberProperty, NumberType } from '@/domain/propertyTypes/Number';
import { RelationProperty, RelationType } from '@/domain/propertyTypes/Relation';
import { SelectProperty } from '@/domain/propertyTypes/Select';
import { Neo } from '@/Neo';

const serializer = new PropertyDefinitionDeserializer( Neo.getInstance().getPropertyTypeRegistry(), Neo.getInstance().getValueDeserializer() );

it( 'creates a property definition with defaults omitted', () => {
	const json = {
		type: 'number',
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json );

	expect( property.description ).toBe( '' );
	expect( property.required ).toBe( false );

	expect( property.name.toString() ).toBe( 'test' );
} );

it( 'creates a property definition with defaults specified', () => {
	const json = {
		type: 'number',
		description: 'Foo',
		required: true,
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json );

	expect( property.description ).toBe( 'Foo' );
	expect( property.required ).toBe( true );
} );

it( 'creates a string property definition', () => {
	const json = {
		type: 'text',
		multiple: true,
		uniqueItems: false,
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json ) as TextProperty;

	expect( property.type ).toBe( TextType.typeName );

	expect( property.multiple ).toBe( true );
	expect( property.uniqueItems ).toBe( false );
} );

it( 'creates a number property definition with defaults', () => {
	const json = {
		type: 'number',
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json ) as NumberProperty;

	expect( property.type ).toBe( NumberType.typeName );

	expect( property.minimum ).toBe( undefined );
	expect( property.maximum ).toBe( undefined );
	expect( property.precision ).toBe( undefined );
} );

it( 'creates a number property definition with all fields', () => {
	const json = {
		type: 'number',
		minimum: 42,
		maximum: 1337,
		precision: 2,
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json ) as NumberProperty;

	expect( property.type ).toBe( NumberType.typeName );

	expect( property.minimum ).toBe( 42 );
	expect( property.maximum ).toBe( 1337 );
	expect( property.precision ).toBe( 2 );
} );

it( 'creates a relation property definition with defaults', () => {
	const json = {
		type: 'relation',
		targetSchemas: [ 'Company', { source: 'otherwiki', name: 'Group' } ],
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json ) as RelationProperty;

	expect( property.type ).toBe( RelationType.typeName );

	expect( property.targetSchemas ).toEqual( [ 'Company', { source: 'otherwiki', name: 'Group' } ] );
	expect( property.multiple ).toBe( false );
} );

// What switching a property's type to Relation hands the editing components of the new type.
it( 'creates a relation property definition without target schemas from JSON naming none', () => {
	const property = serializer.propertyDefinitionFromJson( 'test', { type: 'relation' } ) as RelationProperty;

	expect( property.targetSchemas ).toEqual( [] );
} );

it( 'creates a relation property definition with one target schema from JSON holding a single targetSchema', () => {
	const property = serializer.propertyDefinitionFromJson( 'test', { type: 'relation', targetSchema: 'Company' } ) as RelationProperty;

	expect( property.targetSchemas ).toEqual( [ 'Company' ] );
} );

it( 'creates a relation property definition with all fields', () => {
	const json = {
		type: 'relation',
		targetSchemas: [ 'Company' ],
		multiple: true,
		uniqueItems: false,
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json ) as RelationProperty;

	expect( property.multiple ).toBe( true );
} );

it( 'degrades gracefully to a placeholder definition for an unregistered type', () => {
	const json = {
		type: 'color',
		description: 'Brand colour',
		required: true,
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json );

	expect( property.type ).toBe( 'color' );
	expect( property.name.toString() ).toBe( 'test' );
	expect( property.description ).toBe( 'Brand colour' );
	expect( property.required ).toBe( true );
} );

it( 'preserves the raw default value of an unregistered type', () => {
	const json = {
		type: 'color',
		default: { hex: '#ff0000' },
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json );

	expect( property.default ).toEqual( newUnregisteredTypeValue( 'color', { hex: '#ff0000' } ) );
} );

it( 'preserves the type-specific keys of an unregistered type so they survive a re-save', () => {
	const json = {
		type: 'color',
		palette: 'warm',
		minimum: 0,
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json ) as unknown as Record<string, unknown>;

	expect( property.palette ).toBe( 'warm' );
	expect( property.minimum ).toBe( 0 );
} );

it( 'creates definitions without default value', () => {
	const property = serializer.propertyDefinitionFromJson(
		'test',
		{
			type: 'text',
		},
	);

	expect( property.default ).toBeUndefined();
} );

it( 'creates definitions with default value', () => {
	const property = serializer.propertyDefinitionFromJson(
		'test',
		{
			type: 'text',
			default: 'foo',
		},
	);

	expect( property.default ).toEqual( newStringValue( 'foo' ) );
} );

it( 'creates definitions with explicitly undefined default value', () => {
	const property = serializer.propertyDefinitionFromJson(
		'test',
		{
			type: 'text',
			default: undefined,
		},
	);

	expect( property.default ).toBeUndefined();
} );

it( 'preserves default: false for a boolean property', () => {
	const property = serializer.propertyDefinitionFromJson(
		'test',
		{
			type: 'boolean',
			default: false,
		},
	);

	expect( property.default ).toEqual( newBooleanValue( false ) );
} );

it( 'preserves default: true for a boolean property', () => {
	const property = serializer.propertyDefinitionFromJson(
		'test',
		{
			type: 'boolean',
			default: true,
		},
	);

	expect( property.default ).toEqual( newBooleanValue( true ) );
} );

it( 'preserves default: 0 for a number property', () => {
	const property = serializer.propertyDefinitionFromJson(
		'test',
		{
			type: 'number',
			default: 0,
		},
	);

	expect( property.default ).toEqual( newNumberValue( 0 ) );
} );

it( 'unwraps object-form Constraints and records their severities', () => {
	const json = {
		type: 'number',
		required: { severity: 'error' },
		minimum: 0,
		maximum: { value: 100, severity: 'error' },
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json ) as NumberProperty;

	expect( property.required ).toBe( true );
	expect( property.minimum ).toBe( 0 );
	expect( property.maximum ).toBe( 100 );
	expect( property.constraintSeverities ).toEqual( { required: 'error', maximum: 'error' } );
} );

it( 'records a warning annotation so it survives a round-trip', () => {
	const json = {
		type: 'text',
		uniqueItems: { severity: 'error' },
		minLength: { value: 2, severity: 'warning' },
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json ) as TextProperty;

	expect( property.uniqueItems ).toBe( true );
	expect( property.minLength ).toBe( 2 );
	expect( property.constraintSeverities ).toEqual( { uniqueItems: 'error', minLength: 'warning' } );
} );

it( 'unwraps an object-form options Constraint to its array', () => {
	const options = [ { id: 'a', label: 'A' }, { id: 'b', label: 'B' } ];
	const json = {
		type: 'select',
		options: { value: options, severity: 'error' },
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json ) as SelectProperty;

	expect( property.options ).toEqual( options );
	expect( property.constraintSeverities ).toEqual( { options: 'error' } );
} );

it( 'drops a severity on a Display Attribute but keeps its value', () => {
	const json = {
		type: 'number',
		precision: { value: 2, severity: 'error' },
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json ) as NumberProperty;

	expect( property.precision ).toBe( 2 );
	expect( property.constraintSeverities ).toBeUndefined();
} );

it( 'omits the severity map when no Constraint carries one', () => {
	const property = serializer.propertyDefinitionFromJson( 'test', { type: 'number', maximum: 100 } );

	expect( property.constraintSeverities ).toBeUndefined();
} );

it( 'unwraps object-form keys of an unregistered type and keeps their severities', () => {
	const json = {
		type: 'color',
		palette: { value: 'warm', severity: 'error' },
	};

	const property = serializer.propertyDefinitionFromJson( 'test', json );

	expect( ( property as unknown as Record<string, unknown> ).palette ).toBe( 'warm' );
	expect( property.constraintSeverities ).toEqual( { palette: 'error' } );
} );

it( 'treats default: null as no default', () => {
	const property = serializer.propertyDefinitionFromJson(
		'test',
		{
			type: 'boolean',
			default: null,
		},
	);

	expect( property.default ).toBeUndefined();
} );

it( 'reads the labels by language', () => {
	const property = serializer.propertyDefinitionFromJson(
		'Birth date',
		{ type: 'date', labels: { en: 'Date of birth', de: 'Geburtsdatum' } },
	);

	expect( property.labels ).toEqual( { en: 'Date of birth', de: 'Geburtsdatum' } );
} );

it( 'lowercases the language tags of labels', () => {
	const property = serializer.propertyDefinitionFromJson( 'Birth date', { type: 'date', labels: { 'pt-BR': 'Data de nascimento' } } );

	expect( property.labels ).toEqual( { 'pt-br': 'Data de nascimento' } );
} );

it( 'trims labels and drops the empty ones', () => {
	const property = serializer.propertyDefinitionFromJson(
		'Birth date',
		{ type: 'date', labels: { de: ' Geburtsdatum ', en: ' ', nl: '' } },
	);

	expect( property.labels ).toEqual( { de: 'Geburtsdatum' } );
} );

it( 'never reads the labels as a Constraint severity', () => {
	const property = serializer.propertyDefinitionFromJson( 'Birth date', { type: 'date', labels: { severity: 'error' } } );

	expect( property.labels ).toEqual( { severity: 'error' } );
} );

it( 'gives a definition whose labels are all empty none', () => {
	const property = serializer.propertyDefinitionFromJson( 'Birth date', { type: 'date', labels: { en: '' } } );

	expect( property.labels ).toBeUndefined();
} );

it( 'gives a definition of an unregistered type whose labels are all empty none', () => {
	const property = serializer.propertyDefinitionFromJson( 'Hue', { type: 'color', labels: { en: ' ' } } );

	expect( property.labels ).toBeUndefined();
} );
