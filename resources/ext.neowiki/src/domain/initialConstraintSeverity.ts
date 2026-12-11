import type { PropertyDefinition } from '@/domain/PropertyDefinition';
import type { PropertyTypeRegistry } from '@/domain/PropertyType';
import type { Severity } from '@/domain/Severity';

/**
 * The names of the Constraints active in the definition: those a value can violate. Required is shared by every type;
 * the others are the ones its type declares. A type no extension registers has only required.
 */
export function activeConstraints( property: PropertyDefinition, registry: PropertyTypeRegistry ): string[] {
	const ownConstraints = registry.hasType( property.type ) ? registry.getType( property.type ).getActiveConstraints( property ) : [];

	return property.required ? [ 'required', ...ownConstraints ] : ownConstraints;
}

/**
 * The definition as the Schema editor leaves it after a change, as against `activeConstraintsBefore`. A Constraint the
 * change switches off loses its severity, unless the severity survives that, and the Constraint set again starts at the
 * default. On a wiki that gives a Constraint `initialSeverity` when it is set, each Constraint the change makes active
 * starts at it unless it has a severity already, and one switched off whose severity survives keeps the severity it
 * has, warning included, so that it comes back at that.
 */
export function withSeveritiesAfterChange<T extends PropertyDefinition>(
	property: T,
	activeConstraintsBefore: readonly string[],
	initialSeverity: Severity,
	registry: PropertyTypeRegistry,
): T {
	const active = activeConstraints( property, registry );
	const switchedOn = active.filter( ( name ) => !activeConstraintsBefore.includes( name ) );
	const switchedOff = activeConstraintsBefore.filter( ( name ) => !active.includes( name ) );
	const severities: Record<string, Severity> = { ...property.constraintSeverities };

	for ( const constraint of switchedOff.filter( ( name ) => !severitySurvivesSwitchingOff( property, name ) ) ) {
		delete severities[ constraint ];
	}

	// Where the initial severity is warning, a Constraint without a severity has it already.
	if ( initialSeverity === 'error' ) {
		for ( const constraint of switchedOn ) {
			severities[ constraint ] ??= initialSeverity;
		}

		for ( const constraint of switchedOff.filter( ( name ) => severitySurvivesSwitchingOff( property, name ) ) ) {
			severities[ constraint ] ??= 'warning';
		}
	}

	return {
		...property,
		constraintSeverities: Object.keys( severities ).length > 0 ? severities : undefined,
	};
}

/**
 * A Constraint whose rule applies while it is false, such as `multiple`, keeps its severity: unticking it sets the rule
 * rather than clearing it. So does `uniqueLanguages`, which turns false whenever another option for the number of
 * values is picked: like the one for `multiple` beside it, its severity survives the author trying the other options.
 *
 * A bound cleared to undefined keeps its severity too: a number input reports interim text such as "1." as empty, so
 * dropping it there would lose the choice while the author is still typing. Serialization drops it if the bound is still
 * empty when saving.
 */
const SEVERITY_SURVIVES_CLEARING = [ 'multiple', 'uniqueLanguages' ];

function severitySurvivesSwitchingOff( property: PropertyDefinition, constraint: string ): boolean {
	return SEVERITY_SURVIVES_CLEARING.includes( constraint ) ||
		( property as unknown as Record<string, unknown> )[ constraint ] === undefined;
}
