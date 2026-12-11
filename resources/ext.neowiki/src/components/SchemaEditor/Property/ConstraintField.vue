<template>
	<CdxField class="ext-neowiki-constraint-field">
		<template #label>
			{{ label }}
		</template>

		<slot />
		<ConstraintSeverityInput
			:constraint="constraint"
			:label="label"
		/>
	</CdxField>
</template>

<script setup lang="ts">
import { CdxField } from '@wikimedia/codex';
import ConstraintSeverityInput from '@/components/SchemaEditor/Property/ConstraintSeverityInput.vue';

/**
 * A labelled field for the control that sets one Constraint, with the Constraint's severity at the end of the label
 * row. Other attributes, such as `status`, `messages` or `is-fieldset`, go to the CdxField.
 */
defineProps<{
	/** The Constraint's name in the Schema JSON. */
	constraint: string;
	label: string;
}>();
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

// The field stays intact (label semantics included) and the severity is pinned to its top end, over the label's
// padding, so the label row keeps its height. The label reserves room so long text wraps under it.
.cdx-field.ext-neowiki-constraint-field {
	position: relative;

	// Room for the trigger (54px: paddings, icon, gap, chevron, borders) plus a little air.
	> .cdx-label {
		padding-inline-end: @size-400;
	}

	> .cdx-field__control > .ext-neowiki-severity-input {
		position: absolute;
		inset-inline-end: 0;
		top: 0;

		// Out of the flow, it needs no overhang below the label row.
		> .cdx-toggle-button {
			margin-block-end: 0;
		}
	}

	// A fieldset draws its legend into its border, above the content the severity is placed in.
	// Floated, the legend is laid out as the label at the top of any other field is.
	&.cdx-field--is-fieldset {
		> .cdx-label {
			float: left;
			box-sizing: border-box;
			width: 100%;
		}

		> .cdx-field__control {
			clear: both;
		}
	}
}
</style>
