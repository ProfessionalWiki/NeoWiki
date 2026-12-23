import { beforeEach, describe, expect, it } from 'vitest';
import { markRaw } from 'vue';
import { valueText } from '@/presentation/valueText';
import { newTextProperty } from '@/domain/propertyTypes/Text';
import { newNumberProperty } from '@/domain/propertyTypes/Number';
import { newBooleanProperty } from '@/domain/propertyTypes/Boolean';
import { newSelectProperty } from '@/domain/propertyTypes/Select';
import { newDateProperty } from '@/domain/propertyTypes/Date';
import { newDateTimeProperty } from '@/domain/propertyTypes/DateTime';
import { newMonolingualTextProperty } from '@/domain/propertyTypes/MonolingualText';
import { newRelationProperty } from '@/domain/propertyTypes/Relation';
import {
	newBooleanValue,
	newMonolingualTextValue,
	newNumberValue,
	newRelation,
	newStringValue,
	RelationValue,
	ValueType,
} from '@/domain/Value';
import { setupMwMock } from '../VueTestHelpers';
import { NeoWikiExtension } from '@/NeoWikiExtension';

describe( 'valueText', () => {

	beforeEach( () => {
		setupMwMock();
	} );

	it( 'reads the parts of a text value one after the other, blank ones left out', () => {
		expect( valueText( newTextProperty(), newStringValue( 'Pablo', ' ', 'Ruiz' ) ) ).toBe( 'Pablo, Ruiz' );
	} );

	it( 'reads a number with the precision of its property', () => {
		expect( valueText( newNumberProperty( { precision: 2 } ), newNumberValue( 2024 ) ) ).toBe( '2024.00' );
	} );

	it( 'reads a number as entered when the precision of its property is out of range', () => {
		expect( valueText( newNumberProperty( { precision: 101 } ), newNumberValue( 2024.5 ) ) ).toBe( '2024.5' );
	} );

	it( 'reads a yes-or-no value as a word', () => {
		expect( valueText( newBooleanProperty(), newBooleanValue( true ) ) ).toBe( 'neowiki-boolean-true' );
	} );

	it( 'reads the label of the option chosen, not its id', () => {
		const property = newSelectProperty( { options: [ { id: 'o1', label: 'Birth name' }, { id: 'o2', label: 'Pseudonym' } ] } );

		expect( valueText( property, newStringValue( 'o2' ) ) ).toBe( 'Pseudonym' );
	} );

	it( 'reads a date in the wiki\'s date format', () => {
		expect( valueText( newDateProperty(), newStringValue( '1881-10-25' ) ) ).toBe( '25 October 1881' );
	} );

	it( 'reads a date and time in the wiki\'s format for them', () => {
		expect( valueText( newDateTimeProperty(), newStringValue( new Date( 1881, 9, 25, 14, 30 ).toISOString() ) ) )
			.toMatch( /^14:30, 25 October 1881 / );
	} );

	it( 'reads the texts of a monolingual text value', () => {
		const value = newMonolingualTextValue( [ { language: 'en', text: 'Guernica' }, { language: 'es', text: 'Guernica (Picasso)' } ] );

		expect( valueText( newMonolingualTextProperty(), value ) ).toBe( 'Guernica, Guernica (Picasso)' );
	} );

	it( 'reads a value of a type that reads its own values the way that type does', () => {
		const stub = markRaw( { render: (): null => null } );
		NeoWikiExtension.getInstance().getTypeSpecificComponentRegistry().registerType( 'shout', {
			valueDisplayComponent: stub,
			inputComponent: stub,
			attributesEditor: stub,
			label: 'shout',
			icon: 'icon' as any,
			valueText: ( _property, value ) => value.type === ValueType.String ? value.parts.join( ' ' ).toUpperCase() : null,
		} );

		expect( valueText( { ...newTextProperty(), type: 'shout' }, newStringValue( 'Pablo', 'Ruiz' ) ) ).toBe( 'PABLO RUIZ' );
	} );

	it( 'reads a relation as no text', () => {
		expect( valueText( newRelationProperty(), new RelationValue( [ newRelation( undefined, 's1aaaaaaaaaaaa1' ) ] ) ) ).toBeNull();
	} );

	it( 'reads a value without a part that holds text as none', () => {
		expect( valueText( newTextProperty(), newStringValue( ' ' ) ) ).toBeNull();
	} );

} );
