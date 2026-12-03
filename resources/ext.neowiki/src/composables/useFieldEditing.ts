import { Ref, ref } from 'vue';
import { useAfterPress } from '@/composables/useAfterPress.ts';

interface FieldEditing {
	editing: Ref<boolean>;
	onFocusIn: () => void;
	onFocusOut: ( event: FocusEvent ) => void;
}

/**
 * Whether a field is being edited: from focus entering it until focus leaves it. Focus moving
 * within it, as to a button in its footer, is still editing. Bind the handlers to the field's
 * `focusin` and `focusout`. `onLeave` runs as the field is left, after a press that took the focus
 * away has ended (see useAfterPress).
 */
export function useFieldEditing( onLeave: () => void ): FieldEditing {
	const editing = ref( false );

	const { afterPress, cancel: stayInField } = useAfterPress( editing );

	function onFocusIn(): void {
		stayInField();
		editing.value = true;
	}

	function onFocusOut( event: FocusEvent ): void {
		const field = event.currentTarget;

		if ( field instanceof Node && event.relatedTarget instanceof Node && field.contains( event.relatedTarget ) ) {
			return;
		}

		afterPress( leave );
	}

	function leave(): void {
		editing.value = false;
		onLeave();
	}

	return { editing, onFocusIn, onFocusOut };
}
