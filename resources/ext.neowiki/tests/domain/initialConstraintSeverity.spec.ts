import { describe, expect, it } from 'vitest';
import { activeConstraints, withSeveritiesAfterChange } from '@/domain/initialConstraintSeverity';
import { PropertyName, type PropertyDefinition } from '@/domain/PropertyDefinition';
import { BasePropertyType, PropertyTypeRegistry } from '@/domain/PropertyType';
import { newStringValue, type StringValue, ValueType } from '@/domain/Value';
import type { Severity } from '@/domain/Severity';
import { DateType, newDateProperty } from '@/domain/propertyTypes/Date';
import { MonolingualTextType, newMonolingualTextProperty } from '@/domain/propertyTypes/MonolingualText';
import { newNumberProperty, NumberType } from '@/domain/propertyTypes/Number';
import { newSelectProperty, SelectType } from '@/domain/propertyTypes/Select';
import { newTextProperty, TextType } from '@/domain/propertyTypes/Text';

const OPTION = { id: 'o1', label: 'Open' };

interface PaletteProperty extends PropertyDefinition {
	readonly colors: string[];
}

class PaletteType extends BasePropertyType<PaletteProperty, StringValue> {

	public static readonly valueType = ValueType.String;

	public static readonly typeName = 'palette';

	public getDisplayAttributeNames(): string[] {
		return [];
	}

	public createPropertyDefinitionFromJson( base: PropertyDefinition ): PaletteProperty {
		return { ...base, colors: [] };
	}

	public getExampleValue(): StringValue {
		return newStringValue( '#ff5733' );
	}

	public getActiveConstraints( property: PaletteProperty ): string[] {
		return property.colors.length > 0 ? [ 'colors' ] : [];
	}

}

function newPaletteProperty( colors: string[] ): PaletteProperty {
	return { name: new PropertyName( 'Palette' ), type: PaletteType.typeName, description: '', required: false, colors };
}

const registry = new PropertyTypeRegistry();
[ new DateType(), new MonolingualTextType(), new NumberType(), new SelectType(), new TextType(), new PaletteType() ]
	.forEach( ( type ) => registry.registerType( type ) );

describe( 'activeConstraints', () => {
	it.each( [
		[ 'a required value', newNumberProperty( { required: true } ), [ 'required' ] ],
		[ 'number bounds', newNumberProperty( { minimum: 0, maximum: 10 } ), [ 'minimum', 'maximum' ] ],
		[
			'unique values and lengths of text',
			newTextProperty( { multiple: true, uniqueItems: true, minLength: 1, maxLength: 9 } ),
			[ 'uniqueItems', 'minLength', 'maxLength' ],
		],
		[ 'no single value for text, which does not check it', newTextProperty( { multiple: false, uniqueItems: false } ), [] ],
		[ 'a single value and the options of a select', newSelectProperty( { multiple: false, options: [ OPTION ] } ), [ 'multiple', 'options' ] ],
		[ 'nothing for a select that allows multiple values and has no options', newSelectProperty( { multiple: true } ), [] ],
		[
			'one text per language',
			newMonolingualTextProperty( { multiple: true, uniqueLanguages: true } ),
			[ 'uniqueLanguages' ],
		],
		[
			'no one text per language for a property that takes one text',
			newMonolingualTextProperty( { multiple: false, uniqueLanguages: true } ),
			[ 'multiple' ],
		],
		[ 'the full date a date property asks for when it leaves its precision out', newDateProperty(), [ 'minPrecision' ] ],
		[ 'date bounds', newDateProperty( { minimum: '1900', maximum: '2000', minPrecision: 'year' } ), [ 'minimum', 'maximum' ] ],
		[
			'lengths of text with language',
			newMonolingualTextProperty( { multiple: true, uniqueLanguages: false, minLength: 1, maxLength: 9 } ),
			[ 'minLength', 'maxLength' ],
		],
		[ 'no precision for a date property that takes a year', newDateProperty( { minPrecision: 'year' } ), [] ],
	] )( 'has %s active', ( _, property: PropertyDefinition, constraints: string[] ) => {
		expect( new Set( activeConstraints( property, registry ) ) ).toEqual( new Set( constraints ) );
	} );

	it( 'has the Constraints that the type of an extension sets active', () => {
		const property = { ...newPaletteProperty( [ '#ff5733' ] ), required: true };

		expect( new Set( activeConstraints( property, registry ) ) ).toEqual( new Set( [ 'required', 'colors' ] ) );
	} );

	it( 'has only a required value active for a type that no extension registers', () => {
		const property = { ...newPaletteProperty( [ '#ff5733' ] ), required: true, type: 'unregistered' };

		expect( activeConstraints( property, registry ) ).toEqual( [ 'required' ] );
	} );
} );

describe( 'withSeveritiesAfterChange', () => {
	function severityOf( property: PropertyDefinition, constraint: string ): Severity {
		return property.constraintSeverities?.[ constraint ] ?? 'warning';
	}

	function changed<T extends PropertyDefinition>( property: T, change: Partial<T>, initialSeverity: Severity ): T {
		return withSeveritiesAfterChange( { ...property, ...change }, activeConstraints( property, registry ), initialSeverity, registry );
	}

	function withSeverities<T extends PropertyDefinition>( property: T, severities: Record<string, Severity> ): T {
		return { ...property, constraintSeverities: severities };
	}

	it( 'gives a Constraint the change makes active the initial severity', () => {
		const property = withSeveritiesAfterChange( newNumberProperty( { minimum: 0 } ), [], 'error', registry );

		expect( severityOf( property, 'minimum' ) ).toBe( 'error' );
	} );

	it( 'gives a Constraint of an extension type the initial severity once the change makes it active', () => {
		const property = changed( newPaletteProperty( [] ), { colors: [ '#ff5733' ] }, 'error' );

		expect( severityOf( property, 'colors' ) ).toBe( 'error' );
	} );

	it( 'leaves a Constraint that was active at the severity it has', () => {
		const property = withSeveritiesAfterChange( newNumberProperty( { minimum: 5 } ), [ 'minimum' ], 'error', registry );

		expect( severityOf( property, 'minimum' ) ).toBe( 'warning' );
	} );

	it( 'gives no Constraint a severity on a wiki that gives new Constraints a warning', () => {
		const property = newDateProperty( { minimum: '1990' } );

		expect( withSeveritiesAfterChange( property, [], 'warning', registry ) ).toEqual( property );
	} );

	it( 'brings the single value back at the severity it had once multiple values are allowed and disallowed again', () => {
		const singleAgain = changed( changed( newSelectProperty( { multiple: false } ), { multiple: true }, 'error' ), { multiple: false }, 'error' );

		expect( severityOf( singleAgain, 'multiple' ) ).toBe( 'warning' );
	} );

	it( 'brings an emptied bound back at the severity it had once a bound is entered again', () => {
		const boundedAgain = changed( changed( newNumberProperty( { minimum: 5 } ), { minimum: undefined }, 'error' ), { minimum: 7 }, 'error' );

		expect( severityOf( boundedAgain, 'minimum' ) ).toBe( 'warning' );
	} );

	it( 'keeps the error of an emptied bound once a bound is entered again', () => {
		const bounded = { ...newNumberProperty( { minimum: 5 } ), constraintSeverities: { minimum: 'error' as const } };
		const boundedAgain = changed( changed( bounded, { minimum: undefined }, 'error' ), { minimum: 7 }, 'error' );

		expect( severityOf( boundedAgain, 'minimum' ) ).toBe( 'error' );
	} );

	it( 'gives a Constraint unticked and ticked again the initial severity', () => {
		const ticked = changed( changed( newNumberProperty( { required: true } ), { required: false }, 'error' ), { required: true }, 'error' );

		expect( severityOf( ticked, 'required' ) ).toBe( 'error' );
	} );

	it( 'keeps the minimum detail a date property asks for when its precision gets a severity', () => {
		const property = changed( newDateProperty( { minPrecision: 'year' } ), { minPrecision: 'month' }, 'error' );

		expect( property ).toMatchObject( { minPrecision: 'month', constraintSeverities: { minPrecision: 'error' } } );
	} );
	describe( 'when a Constraint switches off', () => {
		it( 'drops the severity of a Constraint that is unticked, keeping the others', () => {
			const property = withSeverities( newTextProperty( { multiple: true, uniqueItems: true, minLength: 2 } ), { uniqueItems: 'error', minLength: 'error' } );

			expect( changed( property, { uniqueItems: false }, 'warning' ).constraintSeverities ).toEqual( { minLength: 'error' } );
		} );

		it( 'drops the severity of a list that is emptied', () => {
			const property = withSeverities( newSelectProperty( { options: [ OPTION ] } ), { options: 'error' } );

			expect( changed( property, { options: [] }, 'warning' ).constraintSeverities ).toBeUndefined();
		} );

		it( 'drops the severity of the minimum detail once a year is enough', () => {
			const property = withSeverities( newDateProperty( { minPrecision: 'day' } ), { minPrecision: 'error' } );

			expect( changed( property, { minPrecision: 'year' }, 'warning' ).constraintSeverities ).toBeUndefined();
		} );

		it( 'keeps the severity of a bound that is cleared, since a bound being typed reads as cleared', () => {
			const property = withSeverities( newNumberProperty( { minimum: 0 } ), { minimum: 'error' } );

			expect( changed( property, { minimum: undefined }, 'warning' ).constraintSeverities ).toEqual( { minimum: 'error' } );
		} );

		it( 'keeps the severity of the single value once multiple values are allowed', () => {
			const property = withSeverities( newSelectProperty( { multiple: false } ), { multiple: 'error' } );

			expect( changed( property, { multiple: true }, 'warning' ).constraintSeverities ).toEqual( { multiple: 'error' } );
		} );

		it( 'keeps the severity of one value per language when another option for the number of values is picked', () => {
			const property = withSeverities( newMonolingualTextProperty( { multiple: true, uniqueLanguages: true } ), { uniqueLanguages: 'error' } );

			expect( changed( property, { multiple: false, uniqueLanguages: false }, 'warning' ).constraintSeverities ).toEqual( { uniqueLanguages: 'error' } );
		} );
	} );
} );
