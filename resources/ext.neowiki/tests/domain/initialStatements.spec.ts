import { describe, expect, it } from 'vitest';
import { initialStatements } from '@/domain/initialStatements.ts';
import type { PropertyDefinition } from '@/domain/PropertyDefinition.ts';
import { PropertyName } from '@/domain/PropertyDefinition.ts';
import { PropertyDefinitionList } from '@/domain/PropertyDefinitionList.ts';
import { newBooleanProperty } from '@/domain/propertyTypes/Boolean.ts';
import { newMonolingualTextProperty } from '@/domain/propertyTypes/MonolingualText.ts';
import { newNumberProperty } from '@/domain/propertyTypes/Number.ts';
import { newRelationProperty } from '@/domain/propertyTypes/Relation.ts';
import { newTextProperty } from '@/domain/propertyTypes/Text.ts';
import {
	newBooleanValue,
	newMonolingualTextValue,
	newNumberValue,
	newRelation,
	newStringValue,
	newUnregisteredTypeValue,
	RelationValue,
	type Value,
} from '@/domain/Value.ts';
import { newSchema } from '@/TestHelpers.ts';

const VIENNA_ID = 's1viennaAAAAAA1';
const PARIS_ID = 's1parisAAAAAAA1';

function initialValues(
	properties: PropertyDefinition[],
	subjectsAreDependent: ( schemaName: string ) => boolean | undefined = () => undefined,
): Record<string, Value | undefined> {
	return initialStatements(
		newSchema( { properties: new PropertyDefinitionList( properties ) } ),
		subjectsAreDependent,
	).asPropertyValueRecord();
}

describe( 'initialStatements', () => {

	it( 'holds the initial value of each property that has one', () => {
		expect( initialValues( [
			newTextProperty( { name: 'Condition', default: newStringValue( 'Good' ) } ),
			newTextProperty( { name: 'Medium' } ),
			newNumberProperty( { name: 'Progress', default: newNumberValue( 7 ) } ),
		] ) ).toEqual( { Condition: newStringValue( 'Good' ), Progress: newNumberValue( 7 ) } );
	} );

	it( 'holds zero and false', () => {
		expect( initialValues( [
			newNumberProperty( { name: 'Fee', default: newNumberValue( 0 ) } ),
			newBooleanProperty( { name: 'Open', default: newBooleanValue( false ) } ),
		] ) ).toEqual( { Fee: newNumberValue( 0 ), Open: newBooleanValue( false ) } );
	} );

	it( 'leaves out the initial value of a type no extension registers', () => {
		expect( initialValues( [ {
			name: new PropertyName( 'Shade' ),
			type: 'shade',
			description: '',
			required: false,
			default: newUnregisteredTypeValue( 'shade', 'dark' ),
		} ] ) ).toEqual( {} );
	} );

	it( 'keeps every value of a property that allows several', () => {
		const tags = newStringValue( 'one', 'two' );
		const cities = new RelationValue( [ newRelation( undefined, VIENNA_ID ), newRelation( undefined, PARIS_ID ) ] );

		expect( initialValues( [
			newTextProperty( { name: 'Tags', multiple: true, default: tags } ),
			newRelationProperty( { name: 'Cities', multiple: true, default: cities } ),
		] ) ).toEqual( { Tags: tags, Cities: cities } );
	} );

	it.each( [
		[
			'text',
			newTextProperty( { name: 'P', multiple: false, default: newStringValue( 'one', 'two' ) } ),
			newStringValue( 'one' ),
		],
		[
			'relation',
			newRelationProperty( { name: 'P', multiple: false, default: new RelationValue( [
				newRelation( undefined, VIENNA_ID ),
				newRelation( undefined, PARIS_ID ),
			] ) } ),
			new RelationValue( [ newRelation( undefined, VIENNA_ID ) ] ),
		],
	] )( 'holds only the first of several values where a %s property allows one', ( _type, property, expected ) => {
		expect( initialValues( [ property ] ) ).toEqual( { P: expected } );
	} );

	it( 'keeps every monolingual text, as the field shows them all even where the property allows one', () => {
		const texts = newMonolingualTextValue( [ { text: 'one', language: 'en' }, { text: 'zwei', language: 'de' } ] );

		expect( initialValues( [ newMonolingualTextProperty( { name: 'Motto', multiple: false, default: texts } ) ] ) )
			.toEqual( { Motto: texts } );
	} );

	it( 'gives a relation no ID, which every new Subject would share', () => {
		expect( initialValues( [
			newRelationProperty( { name: 'City', default: new RelationValue( [ newRelation( 'r1sharedAAAAAA1', VIENNA_ID ) ] ) } ),
		] ) ).toEqual( { City: new RelationValue( [ newRelation( undefined, VIENNA_ID ) ] ) } );
	} );

	it( 'leaves out the initial value of a relation whose targets are Dependent Subjects', () => {
		const vienna = new RelationValue( [ newRelation( undefined, VIENNA_ID ) ] );

		expect( initialValues(
			[
				newRelationProperty( { name: 'Birth', targetSchemas: [ 'Birth' ], default: vienna } ),
				newRelationProperty( { name: 'City', targetSchemas: [ 'City' ], default: vienna } ),
			],
			( schemaName ) => schemaName === 'Birth',
		) ).toEqual( { City: vienna } );
	} );

} );
