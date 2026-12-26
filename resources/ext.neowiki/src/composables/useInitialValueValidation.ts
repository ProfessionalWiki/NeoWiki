import { type Ref, watch } from 'vue';
import type { PropertyDefinition } from '@/domain/PropertyDefinition.ts';
import { PropertyDefinitionList } from '@/domain/PropertyDefinitionList.ts';
import { Schema } from '@/domain/Schema.ts';
import type { SubjectViolation } from '@/domain/SubjectViolation.ts';
import { initialValue } from '@/domain/initialStatements.ts';
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { useSubjectValidation } from '@/composables/useSubjectValidation.ts';

export interface UseInitialValueValidationReturn {
	violations: Ref<SubjectViolation[]>;
	validateIfChanged: () => void;
	clearViolation: ( cleared: { propertyName: string; valuePartIndex: number | null } ) => void;
}

/**
 * The violations of a property's initial value, looked up at once and again as its definition changes.
 */
export function useInitialValueValidation( property: Ref<PropertyDefinition> ): UseInitialValueValidationReturn {
	const schemaRepository = NeoWikiServices.getSchemaRepository();

	let changedSinceValidation = false;

	const { violations, revalidate, flush, reset } = useSubjectValidation(
		() => {
			changedSinceValidation = false;
			return schemaRepository.validateInitialValues( schemaOfOnly( property.value ) );
		},
		{ debounceMs: NeoWikiExtension.getInstance().getValidationDebounceMs() },
	);

	function hasInitialValue(): boolean {
		return initialValue( property.value ) !== undefined;
	}

	if ( hasInitialValue() ) {
		flush();
	}

	function onChange(): void {
		changedSinceValidation = hasInitialValue();

		if ( changedSinceValidation ) {
			revalidate();
		} else {
			reset();
		}
	}

	watch( property, onChange, { deep: true } );

	function validateIfChanged(): void {
		if ( changedSinceValidation ) {
			flush();
		}
	}

	// An input clears on every edit, also one that leaves the value as it was and so does not change the property.
	function clearViolation( cleared: { propertyName: string; valuePartIndex: number | null } ): void {
		violations.value = violations.value.filter( ( violation ) => !(
			violation.propertyName === cleared.propertyName && violation.valuePartIndex === cleared.valuePartIndex
		) );
		onChange();
	}

	return { violations, validateIfChanged, clearViolation };
}

// The other properties have no say in it, and one the wiki cannot read would keep it from answering.
function schemaOfOnly( property: PropertyDefinition ): Schema {
	return new Schema(
		'',
		'',
		new PropertyDefinitionList( [ { ...property, default: initialValue( property ) } ] ),
		false,
		false,
		undefined,
	);
}
