import type { InjectionKey } from 'vue';
import { activeConstraints } from '@/domain/initialConstraintSeverity';
import type { PropertyDefinition } from '@/domain/PropertyDefinition';
import type { PropertyTypeRegistry } from '@/domain/PropertyType';
import type { Severity } from '@/domain/Severity';

/**
 * How the property editor lets the Constraint controls inside it, in any type's attributes editor, show and change
 * the severity of the Constraint they set. Constraints are named as in the Schema JSON.
 */
export interface ConstraintSeverityEditing {

	/** Whether the definition sets the Constraint: only then does it have a severity to pick. */
	isActive( constraint: string ): boolean;

	/** Absent means the default severity, warning. */
	severityOf( constraint: string ): Severity | undefined;

	changeSeverity( constraint: string, severity: Severity ): void;

}

export const ConstraintSeverityEditingKey: InjectionKey<ConstraintSeverityEditing> = Symbol( 'NeoWikiConstraintSeverityEditing' );

/**
 * Severity editing of the definition `property` returns, read again on every call so that the controls follow the
 * definition as it changes.
 */
export function constraintSeverityEditing(
	property: () => PropertyDefinition,
	registry: PropertyTypeRegistry,
	changeSeverity: ( constraint: string, severity: Severity ) => void,
): ConstraintSeverityEditing {
	return {
		isActive: ( constraint ) => activeConstraints( property(), registry ).includes( constraint ),
		severityOf: ( constraint ) => property().constraintSeverities?.[ constraint ],
		changeSeverity,
	};
}
