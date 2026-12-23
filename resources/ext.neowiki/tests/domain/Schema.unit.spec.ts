import { describe, expect, it } from 'vitest';
import { PropertyDefinitionList } from '@/domain/PropertyDefinitionList';
import { newTextProperty, TextType } from '@/domain/propertyTypes/Text';
import { newSchema } from '@/TestHelpers';
import { newNumberProperty, NumberType } from '@/domain/propertyTypes/Number';
import { Statement } from '@/domain/Statement';
import { StatementList } from '@/domain/StatementList';
import { PropertyName } from '@/domain/PropertyDefinition';
import { newStringValue } from '@/domain/Value';

describe( 'Schema', () => {

	describe( 'getPropertyDefinition', () => {

		const schema = newSchema( {
			properties: new PropertyDefinitionList( [
				newTextProperty( { name: 'Wrong' } ),
				newTextProperty( { name: 'MyText' } ),
				newTextProperty( { name: 'AlsoWrong' } ),
			] ),
		} );

		it( 'returns undefined for unknown property', () => {
			expect( schema.getPropertyDefinition( '404' ) ).toBeUndefined();
		} );

		it( 'returns known property definition', () => {
			const property = schema.getPropertyDefinition( 'MyText' );

			expect( property ).toStrictEqual( newTextProperty( { name: 'MyText' } ) );
		} );

	} );

	describe( 'withName', () => {

		it( 'returns a new Schema with the updated name', () => {
			const originalSchema = newSchema();

			const updatedSchema = originalSchema.withName( 'Updated Schema' );

			expect( updatedSchema.getName() ).toBe( 'Updated Schema' );
			expect( updatedSchema.getDescription() ).toBe( originalSchema.getDescription() );
			expect( updatedSchema.getPropertyDefinitions() ).toEqual( originalSchema.getPropertyDefinitions() );
			expect( updatedSchema ).not.toBe( originalSchema );
		} );

	} );

	describe( 'withDescription', () => {

		it( 'returns a new Schema with the updated description', () => {
			const originalSchema = newSchema();

			const updatedSchema = originalSchema.withDescription( 'Updated description' );

			expect( updatedSchema.getDescription() ).toBe( 'Updated description' );
			expect( updatedSchema.getName() ).toBe( originalSchema.getName() );
			expect( updatedSchema.getPropertyDefinitions() ).toEqual( originalSchema.getPropertyDefinitions() );
			expect( updatedSchema ).not.toBe( originalSchema );
		} );

	} );

	describe( 'withLabels', () => {

		it( 'returns a new Schema with the labels, the rest unchanged', () => {
			const originalSchema = newSchema( {
				properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Founded' } ) ] ),
				labels: { en: 'Company' },
			} );

			const updatedSchema = originalSchema.withLabels( { de: 'Unternehmen' } );

			expect( updatedSchema.getLabels() ).toEqual( { de: 'Unternehmen' } );
			expect( updatedSchema.withLabels( { en: 'Company' } ) ).toEqual( originalSchema );
		} );

	} );

	describe( 'withSubjectsAreDependent', () => {

		it( 'returns a new Schema declaring its Subjects dependent, the rest unchanged', () => {
			const originalSchema = newSchema( {
				properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Date' } ) ] ),
			} );

			const updatedSchema = originalSchema.withSubjectsAreDependent( true );

			expect( updatedSchema.subjectsAreDependent() ).toBe( true );
			expect( updatedSchema.withSubjectsAreDependent( false ) ).toEqual( originalSchema );
		} );

	} );

	describe( 'withSubjectsAreControlled', () => {

		it( 'returns a new Schema declaring its Subjects controlled, the rest unchanged', () => {
			const originalSchema = newSchema( {
				properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Authority URI' } ) ] ),
			} );

			const updatedSchema = originalSchema.withSubjectsAreControlled( true );

			expect( updatedSchema.subjectsAreControlled() ).toBe( true );
			expect( updatedSchema.withSubjectsAreControlled( false ) ).toEqual( originalSchema );
		} );

	} );

	describe( 'withAddedPropertyDefinition', () => {

		it( 'adds a Property Definition when Schema has no properties', () => {
			const originalSchema = newSchema();

			const addedProperty = newTextProperty();

			const updatedSchema = originalSchema.withAddedPropertyDefinition( addedProperty );

			expect( updatedSchema.getPropertyDefinitions().asRecord() ).toEqual( {
				[ addedProperty.name.toString() ]: addedProperty,
			} );
		} );

		it( 'adds a Property Definition when Schema has properties', () => {
			const existingProperty = newTextProperty();

			const originalSchema = newSchema( {
				properties: new PropertyDefinitionList( [ existingProperty ] ),
			} );

			const addedProperty = newNumberProperty();

			const updatedSchema = originalSchema.withAddedPropertyDefinition( addedProperty );

			expect( updatedSchema.getPropertyDefinitions().asRecord() ).toEqual( {
				[ existingProperty.name.toString() ]: existingProperty,
				[ addedProperty.name.toString() ]: addedProperty,
			} );
		} );

		it( 'keeps the labels of the Schema', () => {
			const updatedSchema = newSchema( { labels: { de: 'Unternehmen' } } ).withAddedPropertyDefinition( newTextProperty() );

			expect( updatedSchema.getLabels() ).toEqual( { de: 'Unternehmen' } );
		} );

	} );

	describe( 'withRemovedPropertyDefinition', () => {

		it( 'removes a Property Definition', () => {
			const property1 = newTextProperty();
			const property2 = newNumberProperty();

			const originalSchema = newSchema( {
				properties: new PropertyDefinitionList( [ property1, property2 ] ),
			} );

			const updatedSchema = originalSchema.withRemovedPropertyDefinition( property1.name );

			expect( updatedSchema.getPropertyDefinitions().asRecord() ).toEqual( {
				[ property2.name.toString() ]: property2,
			} );
		} );

		it( 'keeps the labels of the Schema', () => {
			const property = newTextProperty();
			const originalSchema = newSchema( { properties: new PropertyDefinitionList( [ property ] ), labels: { de: 'Unternehmen' } } );

			expect( originalSchema.withRemovedPropertyDefinition( property.name ).getLabels() ).toEqual( { de: 'Unternehmen' } );
		} );

	} );

	describe( 'withReorderedPropertyDefinitions', () => {

		it( 'keeps the labels of the Schema', () => {
			const first = newTextProperty( { name: 'First' } );
			const second = newTextProperty( { name: 'Second' } );
			const originalSchema = newSchema( { properties: new PropertyDefinitionList( [ first, second ] ), labels: { de: 'Unternehmen' } } );

			expect( originalSchema.withReorderedPropertyDefinitions( [ second.name, first.name ] ).getLabels() )
				.toEqual( { de: 'Unternehmen' } );
		} );

	} );

	describe( 'subjectsAreDependent', () => {

		const schemaOfDependentSubjects = newSchema( {
			properties: new PropertyDefinitionList( [ newTextProperty( { name: 'foo' } ), newNumberProperty( { name: 'bar' } ) ] ),
			subjectsAreDependent: true,
		} );

		it.each( [
			[ 'withName', () => schemaOfDependentSubjects.withName( 'Renamed' ) ],
			[ 'withDescription', () => schemaOfDependentSubjects.withDescription( 'Described' ) ],
			[ 'withAddedPropertyDefinition', () => schemaOfDependentSubjects.withAddedPropertyDefinition( newTextProperty( { name: 'baz' } ) ) ],
			[ 'withReorderedPropertyDefinitions', () => schemaOfDependentSubjects.withReorderedPropertyDefinitions( [ new PropertyName( 'bar' ), new PropertyName( 'foo' ) ] ) ],
			[ 'withRemovedPropertyDefinition', () => schemaOfDependentSubjects.withRemovedPropertyDefinition( new PropertyName( 'foo' ) ) ],
		] )( '%s keeps the declaration that the subjects are dependent', ( _, derive ) => {
			expect( derive().subjectsAreDependent() ).toBe( true );
		} );

	} );

	describe( 'subjectsAreControlled', () => {

		const schemaOfControlledSubjects = newSchema( {
			properties: new PropertyDefinitionList( [ newTextProperty( { name: 'foo' } ), newNumberProperty( { name: 'bar' } ) ] ),
			subjectsAreControlled: true,
		} );

		it.each( [
			[ 'withName', () => schemaOfControlledSubjects.withName( 'Renamed' ) ],
			[ 'withDescription', () => schemaOfControlledSubjects.withDescription( 'Described' ) ],
			[ 'withLabels', () => schemaOfControlledSubjects.withLabels( { de: 'Geschlecht' } ) ],
			[ 'withSubjectsAreDependent', () => schemaOfControlledSubjects.withSubjectsAreDependent( false ) ],
			[ 'withAddedPropertyDefinition', () => schemaOfControlledSubjects.withAddedPropertyDefinition( newTextProperty( { name: 'baz' } ) ) ],
			[ 'withReorderedPropertyDefinitions', () => schemaOfControlledSubjects.withReorderedPropertyDefinitions( [ new PropertyName( 'bar' ), new PropertyName( 'foo' ) ] ) ],
			[ 'withRemovedPropertyDefinition', () => schemaOfControlledSubjects.withRemovedPropertyDefinition( new PropertyName( 'foo' ) ) ],
		] )( '%s keeps the declaration that the subjects are controlled', ( _, derive ) => {
			expect( derive().subjectsAreControlled() ).toBe( true );
		} );

	} );

	describe( 'statementsFrom', () => {

		it( 'returns an empty StatementList when the Schema has no Property Definitions', () => {
			const schema = newSchema();

			const result = schema.statementsFrom( new StatementList( [] ) );

			expect( [ ...result ] ).toEqual( [] );
		} );

		it( 'creates an empty Statement for each Property Definition when no existing Statements are given', () => {
			const schema = newSchema( {
				properties: new PropertyDefinitionList( [
					newTextProperty( { name: 'foo' } ),
					newNumberProperty( { name: 'bar' } ),
				] ),
			} );

			const result = schema.statementsFrom( new StatementList( [] ) );

			expect( [ ...result ] ).toEqual( [
				new Statement( new PropertyName( 'foo' ), TextType.typeName, undefined ),
				new Statement( new PropertyName( 'bar' ), NumberType.typeName, undefined ),
			] );
		} );

		it( 'preserves an existing Statement whose Property is in the Schema', () => {
			const fooStatement = new Statement(
				new PropertyName( 'foo' ),
				TextType.typeName,
				newStringValue( 'hello' ),
			);
			const schema = newSchema( {
				properties: new PropertyDefinitionList( [
					newTextProperty( { name: 'before' } ),
					newTextProperty( { name: 'foo' } ),
					newTextProperty( { name: 'after' } ),
				] ),
			} );

			const result = schema.statementsFrom( new StatementList( [ fooStatement ] ) );

			expect( result.get( new PropertyName( 'foo' ) ) ).toBe( fooStatement );
		} );

		it( 'drops existing Statements whose Property is not in the Schema', () => {
			const orphan = new Statement(
				new PropertyName( 'orphan' ),
				TextType.typeName,
				newStringValue( 'x' ),
			);
			const schema = newSchema( {
				properties: new PropertyDefinitionList( [ newTextProperty( { name: 'foo' } ) ] ),
			} );

			const result = schema.statementsFrom( new StatementList( [ orphan ] ) );

			expect( result.has( new PropertyName( 'orphan' ) ) ).toBe( false );
			expect( result.has( new PropertyName( 'foo' ) ) ).toBe( true );
		} );

		it( 'orders Statements by Schema order, regardless of input order', () => {
			const aStatement = new Statement( new PropertyName( 'a' ), TextType.typeName, newStringValue( 'A' ) );
			const cStatement = new Statement( new PropertyName( 'c' ), TextType.typeName, newStringValue( 'C' ) );
			const schema = newSchema( {
				properties: new PropertyDefinitionList( [
					newTextProperty( { name: 'a' } ),
					newTextProperty( { name: 'b' } ),
					newTextProperty( { name: 'c' } ),
				] ),
			} );

			const result = schema.statementsFrom( new StatementList( [ cStatement, aStatement ] ) );

			expect( [ ...result ].map( ( s ) => s.propertyName.toString() ) ).toEqual( [ 'a', 'b', 'c' ] );
		} );

		it( 'preserves the writer\'s Property Type from the existing Statement, not the Schema\'s current type', () => {
			const existing = new Statement(
				new PropertyName( 'foo' ),
				TextType.typeName,
				newStringValue( 'hello' ),
			);
			const schema = newSchema( {
				properties: new PropertyDefinitionList( [ newNumberProperty( { name: 'foo' } ) ] ),
			} );

			const result = schema.statementsFrom( new StatementList( [ existing ] ) );

			expect( result.get( new PropertyName( 'foo' ) ).propertyType ).toBe( TextType.typeName );
		} );

	} );

	describe( 'statementsAfterEdit', () => {

		const schema = newSchema( {
			properties: new PropertyDefinitionList( [ newTextProperty( { name: 'foo' } ) ] ),
		} );

		function statementOf( propertyName: string, text: string ): Statement {
			return new Statement( new PropertyName( propertyName ), TextType.typeName, newStringValue( text ) );
		}

		it( 'keeps the existing Statements whose Property the Schema does not declare, beside the edited ones', () => {
			const result = schema.statementsAfterEdit(
				new StatementList( [ statementOf( 'foo', 'before' ), statementOf( 'orphan', 'x' ) ] ),
				new StatementList( [ statementOf( 'foo', 'after' ) ] ),
			);

			expect( result.get( new PropertyName( 'foo' ) ) ).toEqual( statementOf( 'foo', 'after' ) );
			expect( result.get( new PropertyName( 'orphan' ) ) ).toEqual( statementOf( 'orphan', 'x' ) );
		} );

		it( 'leaves out a declared Property the edit left without a Statement', () => {
			const result = schema.statementsAfterEdit(
				new StatementList( [ statementOf( 'foo', 'before' ) ] ),
				new StatementList( [] ),
			);

			expect( result.has( new PropertyName( 'foo' ) ) ).toBe( false );
		} );

	} );

	describe( 'readableStatements', () => {

		it( 'leaves out the Statements of an undeclared Property and of one that now has another type', () => {
			const schema = newSchema( {
				properties: new PropertyDefinitionList( [
					newNumberProperty( { name: 'retyped' } ),
					newTextProperty( { name: 'kept' } ),
				] ),
			} );
			const kept = new Statement( new PropertyName( 'kept' ), TextType.typeName, newStringValue( 'a' ) );

			const result = schema.readableStatements( new StatementList( [
				new Statement( new PropertyName( 'retyped' ), TextType.typeName, newStringValue( 'b' ) ),
				kept,
				new Statement( new PropertyName( 'removed' ), TextType.typeName, newStringValue( 'c' ) ),
			] ) );

			expect( [ ...result ] ).toEqual( [ kept ] );
		} );

	} );

	describe( 'blankStatements', () => {

		it( 'creates an empty Statement for each Property Definition', () => {
			const schema = newSchema( {
				properties: new PropertyDefinitionList( [
					newTextProperty( { name: 'foo' } ),
					newNumberProperty( { name: 'bar' } ),
				] ),
			} );

			const result = schema.blankStatements();

			expect( [ ...result ] ).toEqual( [
				new Statement( new PropertyName( 'foo' ), TextType.typeName, undefined ),
				new Statement( new PropertyName( 'bar' ), NumberType.typeName, undefined ),
			] );
		} );

	} );

} );
