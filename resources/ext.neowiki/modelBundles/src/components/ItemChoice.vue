<template>
	<fieldset
		class="ext-neowiki-item-choice"
		:disabled="disabled"
	>
		<legend class="ext-neowiki-item-choice__legend">
			<!-- What the choice is about. -->
			<slot />
		</legend>
		<div class="ext-neowiki-item-choice__options">
			<label
				v-for="option in options"
				:key="String( option.write )"
				class="ext-neowiki-item-choice__option"
				:class="{ 'ext-neowiki-item-choice__option--selected': chosen === option.write }"
			>
				<input
					class="ext-neowiki-item-choice__radio"
					type="radio"
					:name="name"
					:checked="chosen === option.write"
					@change="emit( 'choose', option.write )"
				>
				<span class="ext-neowiki-item-choice__content">
					<span
						v-if="option.caption !== null"
						class="ext-neowiki-item-choice__caption"
					>{{ option.caption }}</span>
					<span class="ext-neowiki-item-choice__text">{{ option.text }}</span>
					<span
						v-if="option.note !== null"
						class="ext-neowiki-item-choice__note"
					>{{ option.note }}</span>
				</span>
				<CdxIcon
					v-if="chosen === option.write"
					class="ext-neowiki-item-choice__check"
					:icon="cdxIconCheck"
					size="small"
				/>
			</label>
		</div>
	</fieldset>
</template>

<script setup lang="ts">
import { CdxIcon } from '@wikimedia/codex';
import { cdxIconCheck } from '@wikimedia/codex-icons';
import type { ChoiceOption } from '../presentation/bundleItems.ts';

defineProps<{
	options: readonly ChoiceOption[];
	/** Whether the item is to be written; null until chosen. */
	chosen: boolean | null;
	/** Of the radio group, unique on the page. */
	name: string;
	disabled: boolean;
}>();

const emit = defineEmits<{
	choose: [ write: boolean ];
}>();
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-item-choice {
	margin: 0;
	border: 0;
	padding: 0;
	min-width: 0;

	&__legend {
		padding: 0 0 @spacing-50;
	}

	&__options {
		display: grid;
		grid-template-columns: repeat( auto-fit, minmax( @size-1600, 1fr ) );
		gap: @spacing-50;
	}

	&__option {
		.ext-neowiki-option-card();
	}

	&:disabled &__option {
		cursor: default;
		color: @color-disabled;
	}

	&__radio {
		.ext-neowiki-visually-hidden();
	}

	&__content {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	&__caption,
	&__note {
		color: @color-subtle;
	}

	&__check {
		flex: none;
		color: @border-color-progressive;
	}
}
</style>
