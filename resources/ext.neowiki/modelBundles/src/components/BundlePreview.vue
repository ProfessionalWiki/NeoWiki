<template>
	<!-- A fieldset, so that disabling it disables every control in it. -->
	<fieldset
		class="ext-neowiki-bundle-preview"
		:disabled="disabled"
	>
		<ItemDecisions
			v-if="!choosesItems( plan )"
			:plan="plan"
			:model-value="modelValue"
			:decided="decided"
			:heading-level="headingLevel"
			@update:model-value="emit( 'update:modelValue', $event )"
			@update:decided="emit( 'update:decided', $event )"
		/>
		<ItemList
			v-else-if="rows.length > 0"
			:rows="rows"
			:heading-level="headingLevel"
			:chosen="modelValue"
			@update:chosen="emit( 'update:modelValue', $event )"
		/>
		<StayingItems
			v-if="staying.length > 0"
			:rows="staying"
			:heading="staysHeading( plan )"
			:heading-level="headingLevel"
		/>
	</fieldset>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { InstallPlan } from '../application/installPlan.ts';
import { choosesItems } from '../presentation/bundleItems.ts';
import { stayingRows, staysHeading, tickableRows } from '../presentation/itemRows.ts';
import ItemDecisions from './ItemDecisions.vue';
import ItemList from './ItemList.vue';
import StayingItems from './StayingItems.vue';

const props = defineProps<{
	plan: InstallPlan;
	/** What is ticked, or what an update's choices write. */
	modelValue: ReadonlySet<string>;
	/** The items of an update that ask a choice and were given one. */
	decided: ReadonlySet<string>;
	disabled: boolean;
	/** Of the tables' headings: one below the heading the preview sits under. */
	headingLevel: 3 | 4;
}>();

const emit = defineEmits<{
	'update:modelValue': [ chosen: Set<string> ];
	'update:decided': [ decided: Set<string> ];
}>();

const rows = computed( () => tickableRows( props.plan ) );
const staying = computed( () => stayingRows( props.plan ) );
</script>

<style lang="less">
.ext-neowiki-bundle-preview {
	margin: 0;
	border: 0;
	padding: 0;
	min-width: 0;
}
</style>
