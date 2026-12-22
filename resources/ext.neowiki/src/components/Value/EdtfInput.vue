<template>
	<CdxField
		:status="validationStatus"
		:messages="validationMessages"
		:optional="props.property.required === false"
	>
		<template #label>
			{{ label }}
			<InfoButtonSpace v-if="props.property.description" />
		</template>
		<template
			v-if="props.property.description"
			#description
		>
			<InfoButtonText :text="props.property.description" />
		</template>
		<InfoButton
			v-if="props.property.description"
			:field-label="label"
			:text="props.property.description"
		/>
		<TextInputWithFooter
			:model-value="text"
			:icon="typeIcon"
			@update:model-value="onText"
			@focusin="onFocusIn"
			@focusout="onFocusOut"
		>
			<template
				v-if="footer !== null"
				#footer
			>
				<span
					v-if="footer === 'reading'"
					class="ext-neowiki-edtf-input__reading"
				>
					{{ reading }}
				</span>
				<StoredAs
					v-else
					:stored="currentIso ?? ''"
					:alternative="otherIso"
					@take-alternative="swap"
				/>
			</template>
		</TextInputWithFooter>
	</CdxField>
</template>

<script lang="ts">
import type { Value } from '@/domain/Value';
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, toRef, watch } from 'vue';
import { CdxField } from '@wikimedia/codex';
import InfoButton from '@/components/common/InfoButton.vue';
import InfoButtonSpace from '@/components/common/InfoButtonSpace.vue';
import InfoButtonText from '@/components/common/InfoButtonText.vue';
import TextInputWithFooter from '@/components/common/TextInputWithFooter.vue';
import StoredAs from '@/components/Value/StoredAs.vue';
import { newStringValue, StringValue, ValueType } from '@/domain/Value';
import { EdtfProperty } from '@/domain/propertyTypes/Edtf.ts';
import { readEdtfText } from '@/domain/propertyTypes/edtfText.ts';
import { userDateFormat } from '@/presentation/userDateFormat.ts';
import { ValueInputEmits, ValueInputExposes, ValueInputProps } from '@/components/Value/ValueInputContract.ts';
import { useDateText } from '@/composables/useDateText.ts';
import { useFieldEditing } from '@/composables/useFieldEditing.ts';
import { useFieldServerViolation } from '@/composables/useFieldServerViolation.ts';
import { NeoWikiServices } from '@/NeoWikiServices.ts';

const READING_DELAY_MS = 300;

const props = withDefaults(
	defineProps<ValueInputProps<EdtfProperty>>(),
	{
		modelValue: undefined,
		label: ''
	}
);

const emit = defineEmits<ValueInputEmits>();

const componentRegistry = NeoWikiServices.getComponentRegistry();
const typeIcon = computed( () => componentRegistry.getIcon( props.property.type ) );

const edtfReadings = NeoWikiServices.getEdtfReadings();

const dateFormat = userDateFormat();

const { validationMessages, validationStatus, clearServerViolation } = useFieldServerViolation(
	toRef( props, 'property' ),
	toRef( props, 'serverViolations' ),
	emit
);

const edtfOf = ( value: Value | undefined ): string | undefined =>
	value && value.type === ValueType.String ? ( value as StringValue ).parts[ 0 ] || undefined : undefined;

const valueOf = ( edtf: string | undefined ): Value | undefined =>
	edtf === undefined ? undefined : newStringValue( edtf );

const { text, currentIso, otherIso, lastReadIso, readsAsHeld, onText, swap, showStoredForm } = useDateText(
	computed( () => edtfOf( props.modelValue ) ),
	( typed: string ) => readEdtfText( typed, dateFormat ),
	( edtf: string ) => edtf,
	onInput
);

function onInput( edtf: string | undefined ): void {
	emit( 'update:modelValue', valueOf( edtf ) );
	clearServerViolation();
}

const { editing, onFocusIn, onFocusOut } = useFieldEditing( showStoredForm );

// The value whose reading the footer shows, once typing pauses, so the text on the way to it is
// not sent to be read.
const settled = ref<string | undefined>( lastReadIso.value );

let settleTimer: ReturnType<typeof setTimeout> | undefined;

watch( lastReadIso, ( edtf ) => {
	clearTimeout( settleTimer );
	settleTimer = setTimeout( () => {
		settled.value = edtf;
	}, READING_DELAY_MS );
} );

onBeforeUnmount( () => clearTimeout( settleTimer ) );

const reading = computed<string | null>( () =>
	settled.value !== undefined && settled.value === lastReadIso.value ? edtfReadings.readingOf( settled.value ) : null
);

// The reading is asked for under "Stored as" too, so that it is there once the field is left.
const footer = computed<'reading' | 'stored' | null>( () => {
	const hasReading = reading.value !== null;

	if ( editing.value && readsAsHeld.value && text.value.trim() !== currentIso.value ) {
		return 'stored';
	}

	return hasReading ? 'reading' : null;
} );

defineExpose<ValueInputExposes>( {
	// A value the field still holds as received keeps all its parts, though the field shows the first.
	getCurrentValue: (): Value | undefined =>
		lastReadIso.value === edtfOf( props.modelValue ) ? props.modelValue : valueOf( lastReadIso.value ),
	enterText: onText
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-edtf-input__reading {
	color: @color-base;
}
</style>
