<template>
	<CdxField
		:status="fieldStatus"
		:messages="fieldMessages"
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
		<NeoNativeInput
			:model-value="internalInputValue"
			:start-icon="startIcon"
			input-type="number"
			@update:model-value="onInput"
			@unparseable-change="onUnparseableChange"
		/>
	</CdxField>
</template>

<script lang="ts">
import type { Value } from '@/domain/Value';
</script>

<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue';
import { CdxField } from '@wikimedia/codex';
import InfoButton from '@/components/common/InfoButton.vue';
import InfoButtonSpace from '@/components/common/InfoButtonSpace.vue';
import InfoButtonText from '@/components/common/InfoButtonText.vue';
import { newNumberValue, NumberValue, ValueType } from '@/domain/Value';
import { NumberProperty } from '@/domain/propertyTypes/Number.ts';
import { ValueInputEmits, ValueInputExposes, ValueInputProps } from '@/components/Value/ValueInputContract.ts';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { useFieldServerViolation } from '@/composables/useFieldServerViolation.ts';
import { useUnparseableInput } from '@/composables/useUnparseableInput.ts';
import NeoNativeInput from '@/components/common/NeoNativeInput.vue';

const props = withDefaults(
	defineProps<ValueInputProps<NumberProperty>>(),
	{
		modelValue: () => newNumberValue( NaN ),
		label: ''
	}
);

const componentRegistry = NeoWikiServices.getComponentRegistry();
const startIcon = computed( () => componentRegistry.getIcon( props.property.type ) );

const emit = defineEmits<ValueInputEmits>();

const { validationMessages, clearServerViolation } = useFieldServerViolation(
	toRef( props, 'property' ),
	toRef( props, 'serverViolations' ),
	emit
);

const { fieldMessages, fieldStatus, onUnparseableChange, unparseableInputMessage } =
	useUnparseableInput( validationMessages, clearServerViolation );

const internalInputValue = ref<string>( '' );

const initializeInputValue = ( value: Value | undefined ): void => {
	const number = value && value.type === ValueType.Number ? ( value as NumberValue ).number : NaN;
	internalInputValue.value = isNaN( number ) ? '' : number.toString();
};

initializeInputValue( props.modelValue );

watch( () => props.modelValue, ( newValue ) => {
	initializeInputValue( newValue );
} );

function onInput( newValue: string ): void {
	internalInputValue.value = newValue;
	clearServerViolation();
	emit( 'update:modelValue', newValue === '' ? undefined : newNumberValue( Number( newValue ) ) );
}

// Chromium steps a focused number field with the wheel, even a wheel turned to scroll the form past it.
const isInputEmpty = ( inputString: string ): boolean =>
	inputString === '' || isNaN( Number( inputString ) );

defineExpose<ValueInputExposes>( {
	getCurrentValue: function(): Value | undefined {
		return isInputEmpty( internalInputValue.value ) ? undefined : newNumberValue( Number( internalInputValue.value ) );
	},
	unparseableInputMessage
} );
</script>
