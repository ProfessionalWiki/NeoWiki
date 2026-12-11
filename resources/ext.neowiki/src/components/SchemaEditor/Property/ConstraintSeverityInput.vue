<template>
	<SeverityInput
		v-if="editing.isActive( constraint )"
		:label="label"
		:model-value="editing.severityOf( constraint )"
		@update:model-value="editing.changeSeverity( constraint, $event )"
	/>
</template>

<script setup lang="ts">
import { inject } from 'vue';
import SeverityInput from '@/components/SchemaEditor/Property/SeverityInput.vue';
import { ConstraintSeverityEditingKey } from '@/components/SchemaEditor/Property/ConstraintSeverityEditing.ts';

/**
 * The severity of one Constraint, offered while the definition sets it, for a row of the editor's own where
 * ConstraintField and ConstraintCheckbox do not fit.
 */
defineProps<{
	/** The Constraint's name in the Schema JSON. */
	constraint: string;
	/** The label of the Constraint's own control, for the accessible name and tooltip. */
	label: string;
}>();

const editing = inject( ConstraintSeverityEditingKey )!;
</script>
