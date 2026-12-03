import { computed, ComputedRef, Ref, ref, watch } from 'vue';
import type { DateTextReading } from '@/domain/propertyTypes/dateText.ts';

interface DateText {
	text: Ref<string>;
	reading: ComputedRef<DateTextReading>;
	currentIso: ComputedRef<string | undefined>;
	otherIso: ComputedRef<string | undefined>;
	lastReadIso: Ref<string | undefined>;
	readsAsHeld: ComputedRef<boolean>;
	onText: ( value: string ) => void;
	swap: () => void;
	showStoredForm: () => void;
}

/**
 * The text of a date field and the form it is stored as. A slashed date that reads two ways reads
 * as the first, and `swap` takes the other one, `otherIso`. Each change goes to `report`,
 * undefined for empty text, but text that cannot be read reports nothing, so the stored form
 * stays: `lastReadIso` is the last one read. A `modelValue` coming in rewrites the text as
 * `display` writes it, unless the text already reads as it, so what was typed is kept.
 * `readsAsHeld` is false while the text reads as another form than the value the field holds, as
 * a value received in a form the field does not write can (`984`, read as `0984`): until the text
 * changes, the field neither claims nor shows that other form, and `showStoredForm` leaves it.
 */
export function useDateText(
	modelValue: Readonly<Ref<string | undefined>>,
	read: ( text: string ) => DateTextReading,
	display: ( iso: string ) => string,
	report: ( iso: string | undefined ) => void,
): DateText {
	const text = ref( '' );
	const swapped = ref( false );
	const lastReadIso = ref<string | undefined>( undefined );

	const reading = computed<DateTextReading>( () => read( text.value ) );

	const currentIso = computed<string | undefined>( () => {
		if ( reading.value.kind !== 'date' ) {
			return undefined;
		}

		return swapped.value && reading.value.alternative !== undefined ? reading.value.alternative : reading.value.iso;
	} );

	const otherIso = computed<string | undefined>( () => {
		if ( reading.value.kind !== 'date' || reading.value.alternative === undefined ) {
			return undefined;
		}

		return swapped.value ? reading.value.iso : reading.value.alternative;
	} );

	const readsAsHeld = computed<boolean>( () =>
		currentIso.value !== undefined && currentIso.value === lastReadIso.value,
	);

	function receive( iso: string | undefined ): void {
		lastReadIso.value = iso;

		if ( iso !== currentIso.value ) {
			text.value = iso === undefined ? '' : display( iso );
			swapped.value = false;
		}
	}

	receive( modelValue.value );

	watch( modelValue, receive );

	function onText( value: string ): void {
		text.value = value;
		swapped.value = false;
		reportCurrent();
	}

	function swap(): void {
		swapped.value = !swapped.value;
		reportCurrent();
	}

	function reportCurrent(): void {
		if ( reading.value.kind === 'unreadable' ) {
			return;
		}

		lastReadIso.value = currentIso.value;
		report( currentIso.value );
	}

	function showStoredForm(): void {
		if ( readsAsHeld.value ) {
			text.value = display( currentIso.value! );
		}
	}

	return { text, reading, currentIso, otherIso, lastReadIso, readsAsHeld, onText, swap, showStoredForm };
}
