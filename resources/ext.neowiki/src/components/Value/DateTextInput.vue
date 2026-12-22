<template>
	<TextInputWithFooter
		class="ext-neowiki-date-text-input"
		:model-value="text"
		:icon="props.icon"
		@update:model-value="onText"
		@focusin="onFocusIn"
		@focusout="onFocusOut"
	>
		<template
			v-if="canPick"
			#end
		>
			<input
				ref="native"
				class="ext-neowiki-date-text-input__native"
				type="date"
				tabindex="-1"
				aria-hidden="true"
				:value="fullDate"
				:min="props.min"
				:max="props.max"
				@change="onPicked"
			>
			<CdxButton
				class="ext-neowiki-date-text-input__pick"
				weight="quiet"
				:aria-label="pickLabel"
				@click="openPicker"
			>
				<CdxIcon :icon="props.icon" />
			</CdxButton>
		</template>
		<template
			v-if="footer !== null"
			#footer
		>
			<StoredAs
				v-if="footer === 'stored'"
				:stored="currentIso ?? ''"
				:alternative="otherIso"
				@take-alternative="swap"
			/>
			<span v-else>{{ props.hint }}</span>
		</template>
	</TextInputWithFooter>
</template>

<script setup lang="ts">
import { computed, ref, toRef } from 'vue';
import { CdxButton, CdxIcon } from '@wikimedia/codex';
import TextInputWithFooter from '@/components/common/TextInputWithFooter.vue';
import StoredAs from '@/components/Value/StoredAs.vue';
import { dateTextOf, readDateText } from '@/domain/propertyTypes/dateText.ts';
import { userDateFormat } from '@/presentation/userDateFormat.ts';
import { useDateText } from '@/composables/useDateText.ts';
import { useFieldEditing } from '@/composables/useFieldEditing.ts';
import type { Icon } from '@wikimedia/codex-icons';

/**
 * A text field that reads a date the way people write it and holds it as `YYYY`, `YYYY-MM` or
 * `YYYY-MM-DD`: `modelValue` is that form, undefined while the text is empty. Text that cannot
 * be read changes no value: `unreadableMessage` says why, and `lastReadIso` is the last date the
 * field could read. `errorMessage` is that message held back while the field is being edited,
 * as half-typed text is unreadable a few times on the way to a date. `hint` is what the property
 * asks for. With `picker`, a button opens the browser's calendar, which gives full dates only,
 * from `min` to `max`. `icon` marks the field and that button.
 */
const props = withDefaults(
	defineProps<{ modelValue: string | undefined; icon: Icon; hint?: string; picker?: boolean; min?: string; max?: string }>(),
	{ hint: '', picker: false, min: undefined, max: undefined }
);

const emit = defineEmits<{
	'update:modelValue': [ string | undefined ];
}>();

const dateFormat = userDateFormat();

const { text, reading, currentIso, otherIso, lastReadIso, readsAsHeld, onText, swap, showStoredForm } = useDateText(
	toRef( props, 'modelValue' ),
	( typed: string ) => readDateText( typed, dateFormat ),
	( iso: string ) => dateTextOf( iso, dateFormat ),
	( iso: string | undefined ) => emit( 'update:modelValue', iso )
);

const { editing, onFocusIn, onFocusOut } = useFieldEditing( showStoredForm );

const pickLabel = mw.message( 'neowiki-date-input-pick' ).text();

const footer = computed<'stored' | 'hint' | null>( () => {
	if ( !editing.value ) {
		return null;
	}

	if ( readsAsHeld.value ) {
		return 'stored';
	}

	return reading.value.kind === 'empty' && props.hint !== '' ? 'hint' : null;
} );

const unreadableMessage = computed<string | null>( () => {
	const r = reading.value;

	if ( r.kind !== 'unreadable' ) {
		return null;
	}

	switch ( r.problem ) {
		case 'invalid-day':
			return mw.message( 'neowiki-field-invalid-day', String( r.daysInMonth ) ).text();
		case 'invalid-month':
			return mw.message( 'neowiki-field-invalid-month' ).text();
		case 'year-zero':
			return mw.message( 'neowiki-field-year-zero' ).text();
		default:
			return mw.message( 'neowiki-field-unreadable-date', text.value.trim() ).text();
	}
} );

const canPick = computed<boolean>( () =>
	props.picker && 'showPicker' in HTMLInputElement.prototype
);
const native = ref<HTMLInputElement | null>( null );

const fullDate = computed<string>( () =>
	currentIso.value !== undefined && currentIso.value.length === 'YYYY-MM-DD'.length ? currentIso.value : ''
);

function openPicker(): void {
	try {
		native.value?.showPicker();
	} catch {
		// Refused outside a user gesture, or by a browser that has the method but not the picker.
	}
}

function onPicked( event: Event ): void {
	onText( ( event.target as HTMLInputElement ).value );
}

defineExpose( {
	enterText: onText,
	lastReadIso: (): string | undefined => lastReadIso.value,
	unreadableMessage: (): string | null => unreadableMessage.value,
	errorMessage: (): string | null => editing.value ? null : unreadableMessage.value
} );
</script>

<style lang="less">
.ext-neowiki-date-text-input {
	/* Positioned so it paints over the field: Codex gives `.cdx-text-input` `position: relative`,
		and a positioned box paints above an unpositioned sibling whatever the source order. */
	&__pick {
		position: relative;
		justify-self: end;
	}

	/* Under the button, so that the calendar the browser opens hangs from the button rather
		than from the start of the field. */
	&__native {
		justify-self: end;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}
}
</style>
