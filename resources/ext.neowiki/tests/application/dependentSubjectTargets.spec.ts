import { describe, expect, it } from 'vitest';
import { readPropertiesTargetingDependentSubjects } from '@/application/dependentSubjectTargets.ts';
import { InMemorySchemaLookup } from '@/application/SchemaLookup.ts';
import type { Schema } from '@/domain/Schema.ts';
import { PropertyDefinitionList } from '@/domain/PropertyDefinitionList.ts';
import { newRelationProperty } from '@/domain/propertyTypes/Relation.ts';
import { newTextProperty } from '@/domain/propertyTypes/Text.ts';
import { newSchema } from '@/TestHelpers.ts';

const museum = newSchema( {
	title: 'Museum',
	properties: new PropertyDefinitionList( [
		newTextProperty( { name: 'Website' } ),
		newRelationProperty( { name: 'City', targetSchemas: [ 'City' ] } ),
		newRelationProperty( { name: 'Attendance figures', targetSchemas: [ 'Attendance' ] } ),
		newRelationProperty( { name: 'Record visits', targetSchemas: [ 'Attendance' ] } ),
		newRelationProperty( { name: 'Rooms', targetSchemas: [ 'Room' ] } ),
	] ),
} );
const attendance = newSchema( { title: 'Attendance', subjectsAreDependent: true } );
const city = newSchema( { title: 'City' } );
const person = newSchema( { title: 'Person' } );

class RecordingSchemaLookup extends InMemorySchemaLookup {

	public readonly readNames: string[] = [];

	public override async findSchema( schemaName: string ): Promise<Schema | null> {
		this.readNames.push( schemaName );
		return super.findSchema( schemaName );
	}

}

describe( 'readPropertiesTargetingDependentSubjects', () => {

	it( 'names the properties whose target Schemas have Dependent Subjects', async () => {
		const names = await readPropertiesTargetingDependentSubjects( museum, new InMemorySchemaLookup( [ attendance, city ] ) );

		expect( names.map( String ) ).toEqual( [ 'Attendance figures', 'Record visits' ] );
	} );

	it( 'names a property by the first of its target Schemas that exists', async () => {
		const schema = newSchema( { properties: new PropertyDefinitionList( [
			newRelationProperty( { name: 'Visits', targetSchemas: [ 'Room', 'Attendance' ] } ),
		] ) } );

		const names = await readPropertiesTargetingDependentSubjects( schema, new InMemorySchemaLookup( [ attendance ] ) );

		expect( names.map( String ) ).toEqual( [ 'Visits' ] );
	} );

	it( 'rejects when a target Schema cannot be read', async () => {
		const schemaLookup = { findSchema: () => Promise.reject( new Error( 'Network down' ) ) };

		await expect( readPropertiesTargetingDependentSubjects( museum, schemaLookup ) ).rejects.toThrow( 'Network down' );
	} );

	it( 'reads each target Schema once, and no other', async () => {
		const schemaLookup = new RecordingSchemaLookup( [ person, attendance, city ] );

		await readPropertiesTargetingDependentSubjects( museum, schemaLookup );

		expect( schemaLookup.readNames.sort() ).toEqual( [ 'Attendance', 'City', 'Room' ] );
	} );

} );
