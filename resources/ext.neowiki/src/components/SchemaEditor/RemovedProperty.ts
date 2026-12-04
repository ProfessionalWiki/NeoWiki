import type { PropertyDefinition, PropertyName } from '@/domain/PropertyDefinition.ts';
import type { PropertyDefinitionList } from '@/domain/PropertyDefinitionList.ts';

/**
 * A property removed in the Schema editor. Its row stays where it was, offering Undo, until the Schema is saved.
 */
export interface RemovedProperty {
	readonly definition: PropertyDefinition;
	/** Where its row is among the property rows, the removed ones included. */
	readonly position: number;
	/** The name the property was saved with, or null for one added since. */
	readonly savedName: string | null;
	/** Whether the user had left the property, so that its problems showed. */
	readonly touched: boolean;
}

/** A property as the list shows it: one of the Schema's, or a removed one. */
export interface ListedProperty {
	readonly definition: PropertyDefinition;
	readonly removal: RemovedProperty | null;
}

/**
 * The property rows in order, each removed property's at its position. A removed property's row is left out while a
 * property of the Schema has its name, and keeps its position for when that name is free again.
 */
export function shownPropertyRows( properties: PropertyDefinitionList, removedProperties: readonly RemovedProperty[] ): ListedProperty[] {
	return propertyRows( properties, removedProperties ).filter(
		( row ) => row.removal === null || !properties.has( row.definition.name ),
	);
}

/**
 * The removed properties once the Schema's property is removed too, its row staying where it is. It replaces a removed
 * property of the same name, whose row was left out while the name was taken: the rows below that one move up.
 */
export function withRemovedProperty(
	removal: Omit<RemovedProperty, 'position'>,
	properties: PropertyDefinitionList,
	removedProperties: readonly RemovedProperty[],
): RemovedProperty[] {
	const name = removal.definition.name.toString();
	const replaced = removedProperties.find( ( removed ) => removed.definition.name.toString() === name );
	const removals = [
		...removedProperties.filter( ( removed ) => removed !== replaced ),
		{ ...removal, position: positionOf( removal.definition.name, properties, removedProperties ) },
	];

	return removals.map( ( removed ) => replaced !== undefined && removed.position > replaced.position ?
		{ ...removed, position: removed.position - 1 } :
		removed );
}

function positionOf( name: PropertyName, properties: PropertyDefinitionList, removedProperties: readonly RemovedProperty[] ): number {
	return propertyRows( properties, removedProperties ).findIndex(
		( row ) => row.removal === null && row.definition.name.toString() === name.toString(),
	);
}

/** The names of the Schema's properties in order, with the restored property's where its row is. */
export function namesWithRestored(
	restored: RemovedProperty,
	properties: PropertyDefinitionList,
	removedProperties: readonly RemovedProperty[],
): PropertyName[] {
	return propertyRows( properties, removedProperties )
		.filter( ( row ) => row.removal === null || row.removal === restored )
		.map( ( row ) => row.definition.name );
}

function propertyRows( properties: PropertyDefinitionList, removedProperties: readonly RemovedProperty[] ): ListedProperty[] {
	const rows: ListedProperty[] = [];
	const remaining = [ ...properties ];

	for ( const removal of [ ...removedProperties ].sort( ( a, b ) => a.position - b.position ) ) {
		while ( rows.length < removal.position ) {
			rows.push( { definition: remaining.shift()!, removal: null } );
		}

		rows.push( { definition: removal.definition, removal } );
	}

	return [ ...rows, ...remaining.map( ( definition ) => ( { definition, removal: null } ) ) ];
}
