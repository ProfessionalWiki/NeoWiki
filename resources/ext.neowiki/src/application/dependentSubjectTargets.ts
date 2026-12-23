import type { PropertyName } from '@/domain/PropertyDefinition';
import type { Schema } from '@/domain/Schema';
import type { SchemaLookup } from '@/application/SchemaLookup';
import { localTargetSchemaNames, propertiesTargetingDependentSubjects, relationProperties } from '@/domain/propertyTypes/Relation';

/**
 * Reads only the Schemas the given one targets. Leaves out a property none of whose target Schemas exist, and
 * rejects when a read fails.
 */
export async function readPropertiesTargetingDependentSubjects(
	schema: Schema,
	schemaLookup: Pick<SchemaLookup, 'findSchema'>,
): Promise<PropertyName[]> {
	const targetNames = [ ...new Set( relationProperties( schema ).flatMap( localTargetSchemaNames ) ) ];
	const targets = await Promise.all( targetNames.map( ( name ) => schemaLookup.findSchema( name ) ) );
	const dependence = new Map( targetNames.map( ( name, index ) => [ name, targets[ index ]?.subjectsAreDependent() ] ) );

	return propertiesTargetingDependentSubjects( schema, ( name ) => dependence.get( name ) )
		.map( ( property ) => property.name );
}
