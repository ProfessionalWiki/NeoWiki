import { propertiesTargetingDependentSubjects } from '@/domain/propertyTypes/Relation';
import type { PropertyDefinition } from '@/domain/PropertyDefinition';
import type { Schema } from '@/domain/Schema';
import { Statement } from '@/domain/Statement';
import { StatementList } from '@/domain/StatementList';
import { newRelation, RelationValue, type Value, ValueType } from '@/domain/Value';

/**
 * What a new Subject of the Schema starts with: the initial values its editor lets the user change. The Schema can
 * hold others, set before the property changed or its type lost its extension.
 */
export function initialStatements(
	schema: Schema,
	subjectsAreDependent: ( schemaName: string ) => boolean | undefined,
): StatementList {
	const targetingDependentSubjects: PropertyDefinition[] = propertiesTargetingDependentSubjects( schema, subjectsAreDependent );

	return new StatementList(
		[ ...schema.getPropertyDefinitions() ]
			.filter( ( property ) => !targetingDependentSubjects.includes( property ) )
			.map( ( property ) => new Statement( property.name, property.type, initialValue( property ) ) ),
	).withNonEmptyValues();
}

/** What a new Subject starts with for the property. */
export function initialValue( property: PropertyDefinition ): Value | undefined {
	const value = property.default;
	const shownCount = ( property as { multiple?: boolean } ).multiple === false ? 1 : undefined;

	switch ( value?.type ) {
		case ValueType.UnregisteredType:
			return undefined;
		case ValueType.String:
			return { ...value, parts: value.parts.slice( 0, shownCount ) };
		case ValueType.Relation:
			// An ID identifies one Relation, so each Subject's gets its own on save.
			return new RelationValue(
				value.relations.slice( 0, shownCount ).map( ( relation ) => newRelation( undefined, relation.target ) ),
			);
		default:
			return value;
	}
}
