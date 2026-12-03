import type { InjectionKey } from 'vue';
import type { Value } from '@/domain/Value';
import type { PropertyDefinition } from '@/domain/PropertyDefinition';
import type { SubjectViolation } from '@/domain/SubjectViolation';
import type { SubjectId } from '@/domain/SubjectId';

export interface ValueInputProps<T extends PropertyDefinition> {
	modelValue: Value | undefined;
	label?: string;
	property: T;
	/**
	 * Violations for this field, pre-filtered by the parent to ones whose
	 * propertyName matches this property. Usually the backend's; a host may
	 * also pass ones it finds in input it cannot store. Absent means none.
	 */
	serverViolations?: readonly SubjectViolation[];
}

export type ValueInputEmits = {
	/**
	 * Not emitted for text the widget cannot turn into a Value, such as "-" in a number field:
	 * reporting it as empty would erase the stored value. A widget of several parts still reports
	 * the parts it can read.
	 */
	'update:modelValue': [ Value | undefined ];
	/**
	 * Emitted when the user edits a field that had a backend violation, so
	 * the parent can drop the matching serverViolations entry and the red
	 * border clears before the next save.
	 */
	'clear-server-violation': [ { propertyName: string; valuePartIndex: number | null } ];
	/**
	 * Emitted only by relation inputs, and only where the host provides
	 * RelationTargetEditingKey.
	 */
	'edit-relation-target': [ SubjectId ];
};

export interface ValueInputExposes {
	getCurrentValue(): Value | undefined;
	/**
	 * The message the widget is showing because it holds text it cannot turn
	 * into a Value, or null when it holds none. Number, date and date and time
	 * inputs reach this state: text like "5foo", a date the field cannot read,
	 * or a date and time with a part cleared, stays on screen while
	 * getCurrentValue() returns the last value the widget could
	 * read. So does a text without a language, which getCurrentValue() leaves
	 * out. Callers hold the save while any input reports a message, and surface
	 * that same message, rather than saving a value the field does not show.
	 * Inputs whose widget cannot reach such a state omit this.
	 */
	unparseableInputMessage?(): string | null;
	/**
	 * Puts the text in the field as if the user typed it there. Offered by inputs
	 * whose field takes typed text.
	 */
	enterText?( text: string ): void;
}

export type ValueInputEmitFunction = {
	( event: 'update:modelValue', value: Value | undefined ): void;
	( event: 'clear-server-violation', payload: { propertyName: string; valuePartIndex: number | null } ): void;
};

/**
 * Provided as true by hosts that can open a relation target for in-place editing.
 * RelationInput then renders a per-target edit affordance.
 */
export const RelationTargetEditingKey: InjectionKey<boolean> = Symbol( 'NeoWikiRelationTargetEditing' );
