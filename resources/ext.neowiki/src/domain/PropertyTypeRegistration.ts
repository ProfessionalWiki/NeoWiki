import type { Component } from 'vue';
import type { Icon } from '@wikimedia/codex-icons';
import type { PropertyDefinition } from '@/domain/PropertyDefinition';
import type { Value, ValueType } from '@/domain/Value';

/**
 * Plain-object shape a frontend extension passes to the neowiki.registration hook.
 * Wrapped internally by PropertyTypeAdapter into a BasePropertyType.
 */
export interface PropertyTypeRegistration {
	typeName: string;
	valueType: ValueType;
	displayAttributeNames: string[];
	createPropertyDefinitionFromJson: ( base: PropertyDefinition, json: unknown ) => PropertyDefinition;
	getExampleValue: ( property: PropertyDefinition ) => Value;
	/**
	 * The type's own Constraints that the definition sets, named as in the Schema JSON: those a value can violate. The
	 * Schema editor offers a severity for each, and gives each the wiki's initial severity once it is set. A type
	 * without it has none.
	 */
	activeConstraints?: ( property: PropertyDefinition ) => string[];
	displayComponent: Component;
	inputComponent: Component;
	attributesEditor: Component;
	/** Sets the type's Display Attributes, the Schema's own and a Layout's; a type without one offers none to set. */
	displayAttributesEditor?: Component;
	/**
	 * A value as one line of plain text, as in the name of a Subject; null for a value that reads as no text. A type
	 * without one reads as the text its value holds.
	 */
	valueText?: ( property: PropertyDefinition, value: Value ) => string | null;
	label: string;
	icon: Icon;
}
