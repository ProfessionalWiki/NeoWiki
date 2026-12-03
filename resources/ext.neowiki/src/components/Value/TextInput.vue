<template>
	<CdxField
		:is-fieldset="true"
		:messages="fieldMessages"
		:status="violationStatus( fieldMessages )"
		:optional="props.property.required === false"
	>
		<template #label>
			{{ props.label }}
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
			:field-label="props.label"
			:text="props.property.description"
		/>
		<NeoMultiTextInput
			v-if="props.property.multiple"
			:model-value="displayValues"
			:label="props.label"
			:messages="inputMessages"
			:start-icon="startIcon"
			@update:model-value="onInput"
		/>
		<CdxTextInput
			v-else
			:model-value="displayValues[0] === undefined ? '' : displayValues[0]"
			:start-icon="startIcon"
			@update:model-value="onInput"
		/>
	</CdxField>
</template>

<script setup lang="ts">
import { CdxField, CdxTextInput } from '@wikimedia/codex';
import InfoButton from '@/components/common/InfoButton.vue';
import InfoButtonSpace from '@/components/common/InfoButtonSpace.vue';
import InfoButtonText from '@/components/common/InfoButtonText.vue';
import { toRef } from 'vue';
import NeoMultiTextInput from '@/components/common/NeoMultiTextInput.vue';
import { TextProperty } from '@/domain/propertyTypes/Text.ts';
import { ValueInputEmits, ValueInputExposes, ValueInputProps } from '@/components/Value/ValueInputContract';
import { useStringValueInput } from '@/composables/useStringValueInput.ts';
import { violationStatus } from '@/composables/useServerViolations.ts';
const props = withDefaults(
	defineProps<ValueInputProps<TextProperty>>(),
	{
		modelValue: undefined,
		label: ''
	}
);

const emit = defineEmits<ValueInputEmits>();

const {
	displayValues,
	fieldMessages,
	inputMessages,
	startIcon,
	onInput,
	getCurrentValue
} = useStringValueInput( toRef( props, 'modelValue' ), toRef( props, 'property' ), emit, toRef( props, 'serverViolations' ) );

defineExpose<ValueInputExposes>( {
	getCurrentValue: getCurrentValue,
	enterText: onInput
} );

</script>
