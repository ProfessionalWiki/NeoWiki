import { VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import ConstraintSeverityInput from '@/components/SchemaEditor/Property/ConstraintSeverityInput.vue';
import type { PropertyDefinition } from '@/domain/PropertyDefinition';
import { newNumberProperty } from '@/domain/propertyTypes/Number';
import {
	createTestWrapper,
	offeredSeverities,
	pickSeverity,
	providingSeverityEditing,
	type RecordedSeverityEditing,
	setupMwMock,
	severityEditingOf,
	shownSeverity,
} from '../../../VueTestHelpers.ts';

describe( 'ConstraintSeverityInput', () => {
	beforeEach( () => {
		setupMwMock();
	} );

	function newWrapper( editing: RecordedSeverityEditing ): VueWrapper {
		return createTestWrapper(
			ConstraintSeverityInput,
			{ constraint: 'minimum', label: 'Minimum' },
			providingSeverityEditing( editing ),
		);
	}

	function withMinimumSeverity( property: PropertyDefinition ): PropertyDefinition {
		return { ...property, constraintSeverities: { minimum: 'error' } };
	}

	it( 'offers no severity while the definition does not set the Constraint', () => {
		const wrapper = newWrapper( severityEditingOf( newNumberProperty( { maximum: 10 } ) ) );

		expect( offeredSeverities( wrapper ) ).toEqual( [] );
	} );

	it( 'names the severity after the Constraint\'s label', () => {
		const wrapper = newWrapper( severityEditingOf( newNumberProperty( { minimum: 0 } ) ) );

		expect( offeredSeverities( wrapper ).map( ( offered ) => offered.constraint ) ).toEqual( [ 'Minimum' ] );
	} );

	it( 'shows the Constraint\'s current severity', () => {
		const wrapper = newWrapper( severityEditingOf( withMinimumSeverity( newNumberProperty( { minimum: 0, maximum: 10 } ) ) ) );

		expect( shownSeverity( wrapper, 'Minimum' ) ).toBe( 'Error' );
	} );

	it( 'changes the severity of its own Constraint', async () => {
		const editing = severityEditingOf( newNumberProperty( { minimum: 0, maximum: 10 } ) );
		const wrapper = newWrapper( editing );

		await pickSeverity( wrapper, 'Minimum', 'Error' );

		expect( editing.changes ).toEqual( [ [ 'minimum', 'error' ] ] );
	} );
} );
