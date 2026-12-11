<template>
	<CdxField
		class="ext-neowiki-constraint-checkbox"
		:hide-label="true"
	>
		<CdxCheckbox
			:model-value="modelValue"
			@update:model-value="emit( 'update:modelValue', $event )"
		>
			{{ label }}
		</CdxCheckbox>
		<ConstraintSeverityInput
			:constraint="constraint"
			:label="constraintLabel ?? label"
		/>
	</CdxField>
</template>

<script setup lang="ts">
import { CdxCheckbox, CdxField } from '@wikimedia/codex';
import ConstraintSeverityInput from '@/components/SchemaEditor/Property/ConstraintSeverityInput.vue';

/**
 * A checkbox that sets one Constraint, with the Constraint's severity at the end of its row.
 */
defineProps<{
	/** The Constraint's name in the Schema JSON. */
	constraint: string;
	label: string;
	/** Names the Constraint in its severity where the label does not, as for a checkbox that turns the rule off. */
	constraintLabel?: string;
	modelValue: boolean;
}>();

const emit = defineEmits<{
	'update:modelValue': [ boolean ];
}>();
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.cdx-field.ext-neowiki-constraint-checkbox > .cdx-field__control {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: @spacing-50;

	// The checkbox is no longer the field's last child, which is what Codex keys its
	// bottom margin on; drop it so the row stays a single checkbox row high.
	> .cdx-checkbox {
		margin-bottom: 0;
	}
}
</style>
