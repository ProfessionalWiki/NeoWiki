import { describe, expect, it } from 'vitest';
import { withConstraintSeverity } from '@/domain/PropertyDefinition';
import { newNumberProperty } from '@/domain/propertyTypes/Number';

describe( 'withConstraintSeverity', () => {
	it( 'annotates a Constraint with error', () => {
		const property = newNumberProperty( { minimum: 0 } );

		expect( withConstraintSeverity( property, 'minimum', 'error' ) ).toEqual( {
			constraintSeverities: { minimum: 'error' },
		} );
	} );

	it( 'keeps the other annotations', () => {
		const property = { ...newNumberProperty( { minimum: 0, maximum: 10 } ), constraintSeverities: { maximum: 'error' as const } };

		expect( withConstraintSeverity( property, 'minimum', 'error' ) ).toEqual( {
			constraintSeverities: { maximum: 'error', minimum: 'error' },
		} );
	} );

	it( 'removes the annotation when the Constraint goes back to warning, the default', () => {
		const property = {
			...newNumberProperty( { minimum: 0, maximum: 10 } ),
			constraintSeverities: { minimum: 'error' as const, maximum: 'error' as const },
		};

		expect( withConstraintSeverity( property, 'minimum', 'warning' ) ).toEqual( {
			constraintSeverities: { maximum: 'error' },
		} );
	} );

	it( 'drops the map entirely when its last annotation goes back to warning', () => {
		const property = { ...newNumberProperty( { minimum: 0 } ), constraintSeverities: { minimum: 'error' as const } };

		// toStrictEqual: the explicit undefined key is what clears the old map when the
		// editor spreads this over the property.
		expect( withConstraintSeverity( property, 'minimum', 'warning' ) ).toStrictEqual( {
			constraintSeverities: undefined,
		} );
	} );

	it( 'does not touch the given property', () => {
		const property = { ...newNumberProperty( { minimum: 0 } ), constraintSeverities: { minimum: 'error' as const } };

		withConstraintSeverity( property, 'minimum', 'warning' );

		expect( property.constraintSeverities ).toEqual( { minimum: 'error' } );
	} );
} );
