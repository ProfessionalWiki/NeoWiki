import { beforeAll, describe, expect, it } from 'vitest';
import { Neo } from '@/Neo';
import { SchemaDeserializer } from '@/persistence/SchemaDeserializer';
import { SchemaSerializer } from '@/persistence/SchemaSerializer';
import { OPTIONAL_PROPERTY_TYPES } from '@/presentation/optionalPropertyTypes';
import { newFrontendRegistrar } from '../presentation/newFrontendRegistrar';
import { readReleaseContent, releaseContentPages } from './releaseContent';

/**
 * The Schema as the frontend writes back what it read.
 */
function writtenBack( release: string, schemaName: string ): Record<string, any> {
	return new SchemaSerializer().schemaToJson(
		new SchemaDeserializer().deserialize( schemaName, readReleaseContent( release, 'Schema', schemaName ) ),
	);
}

/**
 * The stored fields of a Schema or property definition as the frontend writes them back: a Constraint with the default
 * severity as its bare value, a bare text default as a list, and labels under lowercase language tags.
 */
function asTheFrontendWritesIt( stored: Record<string, unknown> ): Record<string, unknown> {
	return Object.fromEntries( Object.entries( stored ).map( ( [ key, value ]: [ string, any ] ) => {
		if ( key === 'default' && typeof value === 'string' ) {
			return [ key, [ value ] ];
		}

		if ( key === 'labels' ) {
			return [ key, Object.fromEntries( Object.entries( value ).map( ( [ language, label ] ) => [ language.toLowerCase(), label ] ) ) ];
		}

		return [ key, value?.severity === 'warning' ? value.value ?? true : value ];
	} ) );
}

const properties = releaseContentPages( 'Schema' ).flatMap( ( { release, page } ) =>
	Object.keys( readReleaseContent( release, 'Schema', page ).propertyDefinitions ).map(
		( property ) => ( { release, page, property } ),
	),
);

describe( 'Schemas as releases stored them', () => {

	// The frontend can read what was stored with an optional Property Type only while that type is on.
	beforeAll( () => {
		const registrar = newFrontendRegistrar( { propertyTypes: Neo.getInstance().getPropertyTypeRegistry() } );
		OPTIONAL_PROPERTY_TYPES.forEach( ( type ) => registrar.registerPropertyType( type ) );
	} );

	it.each( releaseContentPages( 'Schema' ) )( 'reads $page ($release) as stored', ( { release, page } ) => {
		const { propertyDefinitions: storedProperties, ...stored } = readReleaseContent( release, 'Schema', page );
		const { propertyDefinitions: writtenProperties, ...written } = writtenBack( release, page );

		expect( Object.keys( writtenProperties ) ).toEqual( Object.keys( storedProperties ) );
		expect( written ).toEqual( asTheFrontendWritesIt( { description: '', ...stored } ) );
	} );

	it.each( properties )( 'reads $page ($release): $property as stored', ( { release, page, property } ) => {
		const stored = readReleaseContent( release, 'Schema', page ).propertyDefinitions[ property ];

		expect( Neo.getInstance().getPropertyTypeRegistry().hasType( stored.type ) ).toBe( true );
		expect( writtenBack( release, page ).propertyDefinitions[ property ] ).toMatchObject( asTheFrontendWritesIt( stored ) );
	} );

} );
