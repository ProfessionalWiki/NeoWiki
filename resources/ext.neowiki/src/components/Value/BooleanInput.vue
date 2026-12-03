<template>
	<CdxField
		:status="validationStatus"
		:messages="validationMessages"
		:hide-label="!showFieldHeading"
	>
		<template
			v-if="showFieldHeading"
			#label
		>
			{{ props.label }}
		</template>
		<!-- Alone in its container, as Codex gives a checkbox that is not its container's last child room below it. -->
		<div>
			<CdxCheckbox
				:model-value="internalValue"
				@update:model-value="onInput"
			>
				{{ propertyDisplayName( props.property ) }}
				<InfoButtonSpace v-if="props.property.description" />
				<template
					v-if="props.property.description"
					#description
				>
					<InfoButtonText :text="props.property.description" />
				</template>
			</CdxCheckbox>
		</div>
		<InfoButton
			v-if="props.property.description"
			:field-label="propertyDisplayName( props.property )"
			:text="props.property.description"
		/>
	</CdxField>
</template>

<script lang="ts">
import type { Value } from '@/domain/Value';
</script>

<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue';
import { CdxCheckbox, CdxField } from '@wikimedia/codex';
import InfoButton from '@/components/common/InfoButton.vue';
import InfoButtonSpace from '@/components/common/InfoButtonSpace.vue';
import InfoButtonText from '@/components/common/InfoButtonText.vue';
import { newBooleanValue, BooleanValue, ValueType } from '@/domain/Value';
import { BooleanProperty } from '@/domain/propertyTypes/Boolean.ts';
import { ValueInputEmits, ValueInputExposes, ValueInputProps } from '@/components/Value/ValueInputContract.ts';
import { useFieldServerViolation } from '@/composables/useFieldServerViolation.ts';
import { propertyDisplayName } from '@/presentation/propertyDisplayName.ts';

const props = withDefaults(
	defineProps<ValueInputProps<BooleanProperty>>(),
	{
		modelValue: undefined,
		label: ''
	}
);

const emit = defineEmits<ValueInputEmits>();

const { validationMessages, validationStatus, clearServerViolation } = useFieldServerViolation(
	toRef( props, 'property' ),
	toRef( props, 'serverViolations' ),
	emit
);

// Hide the heading when it would duplicate the inline checkbox label
// (subject-editor case: the caller passes the property's display name as the label).
const showFieldHeading = computed( () => props.label !== propertyDisplayName( props.property ) );

const toBoolean = ( value: Value | undefined ): boolean =>
	value !== undefined && value.type === ValueType.Boolean ? ( value as BooleanValue ).boolean : false;

const internalValue = ref<boolean>( toBoolean( props.modelValue ) );

function onInput( newValue: boolean ): void {
	internalValue.value = newValue;
	const value = newBooleanValue( newValue );
	emit( 'update:modelValue', value );
	clearServerViolation();
}

watch( () => props.modelValue, ( newValue ) => {
	internalValue.value = toBoolean( newValue );
} );

defineExpose<ValueInputExposes>( {
	getCurrentValue: function(): Value | undefined {
		return newBooleanValue( internalValue.value );
	}
} );
</script>
