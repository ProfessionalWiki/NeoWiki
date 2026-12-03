<template>
	<div class="ext-neowiki-text-input-with-footer">
		<div
			class="ext-neowiki-text-input-with-footer__field"
			:class="{
				'ext-neowiki-text-input-with-footer__field--with-end': $slots.end !== undefined,
				'ext-neowiki-text-input-with-footer__field--with-footer': $slots.footer !== undefined
			}"
		>
			<CdxTextInput
				class="ext-neowiki-text-input-with-footer__text"
				:model-value="props.modelValue"
				:start-icon="props.icon"
				@update:model-value="emit( 'update:modelValue', $event )"
			/>
			<slot name="end" />
		</div>
		<div
			v-if="$slots.footer !== undefined"
			class="ext-neowiki-text-input-with-footer__footer"
			tabindex="-1"
		>
			<slot name="footer" />
		</div>
	</div>
</template>

<script setup lang="ts">
import { CdxTextInput } from '@wikimedia/codex';
import type { Icon } from '@wikimedia/codex-icons';

/**
 * A text field with a footer joined under it. The `end` slot sits over the end of the field, as a
 * button does; the footer shows while its slot is given.
 */
const props = defineProps<{ modelValue: string; icon: Icon }>();

const emit = defineEmits<{
	'update:modelValue': [ string ];
}>();
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-text-input-with-footer {
	/* One cell holding the text field and what sits over its end. */
	&__field {
		display: grid;
		grid-template-columns: minmax( 0, 1fr );
		align-items: center;

		> * {
			grid-area: 1 / 1;
		}
	}

	/* Codex gives every text input a 256px minimum, which a narrow pane cannot hold. Nested to
		outrank Codex's own rule, which loads later at the same specificity. */
	&__field > &__text {
		min-width: 0;
	}

	/* Room for what sits over the end, so a long text ends before it rather than running under it. */
	&__field--with-end > &__text .cdx-text-input__input {
		padding-inline-end: calc( @min-size-interactive-pointer + @spacing-25 );
	}

	/* The footer continues the field's border, so the field's bottom corners square off. */
	&__field--with-footer > &__text .cdx-text-input__input {
		border-end-start-radius: 0;
		border-end-end-radius: 0;
	}

	/* Joined to the field the way Codex stacks a chip input's chips onto its input: the shared
		edge is overlapped by one border width, and the field, being positioned, paints over it. */
	&__footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: @spacing-25;
		box-sizing: border-box;
		margin-top: -@border-width-base;
		border: @border-width-base @border-style-base @border-color-base;
		border-end-start-radius: @border-radius-base;
		border-end-end-radius: @border-radius-base;
		padding: @spacing-25 @spacing-50;
		background-color: @background-color-interactive-subtle;
		font-size: @font-size-small;
		color: @color-subtle;
	}

	&__footer:focus {
		outline: 0;
	}
}
</style>
