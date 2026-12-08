import { describe, expect, it } from 'vitest';
import {
	namesWithRestored,
	shownPropertyRows,
	withRemovedProperty,
	type RemovedProperty,
} from '@/components/SchemaEditor/RemovedProperty.ts';
import { PropertyDefinitionList } from '@/domain/PropertyDefinitionList.ts';
import { PropertyName } from '@/domain/PropertyDefinition.ts';
import { newTextProperty } from '@/domain/propertyTypes/Text.ts';

function properties( ...names: string[] ): PropertyDefinitionList {
	return new PropertyDefinitionList( names.map( ( name ) => newTextProperty( { name } ) ) );
}

function removed( name: string, position: number ): RemovedProperty {
	return { definition: newTextProperty( { name } ), position, savedName: null, touched: false };
}

// Each row as the list shows it: a removed property's name in brackets.
function shownRows( schemaProperties: PropertyDefinitionList, removedProperties: RemovedProperty[] ): string[] {
	return shownPropertyRows( schemaProperties, removedProperties ).map( ( row ) =>
		row.removal === null ? row.definition.name.toString() : `[${ row.definition.name.toString() }]`,
	);
}

describe( 'shownPropertyRows', () => {

	it( 'shows a removed property\'s row at its position', () => {
		expect( shownRows( properties( 'Alpha', 'Gamma' ), [ removed( 'Beta', 1 ) ] ) )
			.toEqual( [ 'Alpha', '[Beta]', 'Gamma' ] );
	} );

	it( 'shows each removed property\'s row at its own position, whatever order they were removed in', () => {
		expect( shownRows( properties( 'Beta', 'Delta' ), [ removed( 'Gamma', 2 ), removed( 'Alpha', 0 ) ] ) )
			.toEqual( [ '[Alpha]', 'Beta', '[Gamma]', 'Delta' ] );
	} );

	it( 'leaves out a removed property\'s row while a property of the Schema has its name', () => {
		expect( shownRows( properties( 'Alpha', 'Gamma', 'Beta' ), [ removed( 'Beta', 1 ) ] ) )
			.toEqual( [ 'Alpha', 'Gamma', 'Beta' ] );
	} );

	it( 'keeps the rows after a left-out removed property where they were', () => {
		expect( shownRows( properties( 'Alpha', 'Gamma', 'Beta' ), [ removed( 'Beta', 1 ), removed( 'Delta', 3 ) ] ) )
			.toEqual( [ 'Alpha', 'Gamma', '[Delta]', 'Beta' ] );
	} );

} );

describe( 'withRemovedProperty', () => {

	// The rows shown once the Schema's property with the name is removed.
	function rowsRemoving( name: string, schemaProperties: PropertyDefinitionList, removedProperties: RemovedProperty[] ): string[] {
		const propertyName = new PropertyName( name );
		const removal = { definition: schemaProperties.get( propertyName ), savedName: null, touched: false };

		return shownRows(
			schemaProperties.withoutNames( [ propertyName ] ),
			withRemovedProperty( removal, schemaProperties, removedProperties ),
		);
	}

	it( 'leaves the removed property\'s row where its row was, below the removed rows above it', () => {
		expect( rowsRemoving( 'Gamma', properties( 'Beta', 'Gamma' ), [ removed( 'Alpha', 0 ) ] ) )
			.toEqual( [ '[Alpha]', 'Beta', '[Gamma]' ] );
	} );

	it( 'leaves the removed property\'s row below a left-out removed row above it', () => {
		expect( rowsRemoving( 'Gamma', properties( 'Alpha', 'Beta', 'Gamma' ), [ removed( 'Beta', 1 ) ] ) )
			.toEqual( [ 'Alpha', 'Beta', '[Gamma]' ] );
	} );

	it( 'replaces the left-out removed property of the same name, the row going where the property removed now was', () => {
		expect( rowsRemoving( 'Alpha', properties( 'Beta', 'Gamma', 'Alpha' ), [ removed( 'Alpha', 0 ) ] ) )
			.toEqual( [ 'Beta', 'Gamma', '[Alpha]' ] );
	} );

	it( 'keeps the removed rows below a replaced one in their places', () => {
		expect( rowsRemoving( 'Beta', properties( 'Alpha', 'Beta', 'Echo' ), [ removed( 'Beta', 1 ), removed( 'Delta', 3 ) ] ) )
			.toEqual( [ 'Alpha', '[Beta]', '[Delta]', 'Echo' ] );
	} );

} );

describe( 'namesWithRestored', () => {

	it( 'puts the restored property\'s name between the properties around its row', () => {
		const beta = removed( 'Beta', 1 );

		expect( namesWithRestored( beta, properties( 'Alpha', 'Gamma' ), [ beta ] ).map( String ) )
			.toEqual( [ 'Alpha', 'Beta', 'Gamma' ] );
	} );

	it( 'leaves out the other removed properties', () => {
		const gamma = removed( 'Gamma', 2 );

		expect( namesWithRestored( gamma, properties( 'Beta', 'Delta' ), [ removed( 'Alpha', 0 ), gamma ] ).map( String ) )
			.toEqual( [ 'Beta', 'Gamma', 'Delta' ] );
	} );

} );
