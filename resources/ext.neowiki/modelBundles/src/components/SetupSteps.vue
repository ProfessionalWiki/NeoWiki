<template>
	<nav
		class="ext-neowiki-setup-steps"
		:aria-label="$i18n( 'neowiki-bundle-setup-steps' ).text()"
	>
		<ol class="ext-neowiki-setup-steps__list">
			<li
				v-for="( step, index ) in steps"
				:key="step.id"
				class="ext-neowiki-setup-steps__step"
				:class="{
					'ext-neowiki-setup-steps__step--current': index === currentIndex,
					'ext-neowiki-setup-steps__step--done': index < currentIndex
				}"
			>
				<button
					v-if="index < currentIndex"
					type="button"
					class="ext-neowiki-setup-steps__link"
					:disabled="disabled"
					@click="emit( 'go', step.id )"
				>
					<span class="ext-neowiki-setup-steps__number">
						<CdxIcon
							:icon="cdxIconCheck"
							size="x-small"
						/>
					</span>
					<span class="ext-neowiki-setup-steps__label">{{ step.label }}</span>
				</button>
				<span
					v-else
					class="ext-neowiki-setup-steps__link"
					:aria-current="index === currentIndex ? 'step' : undefined"
				>
					<span class="ext-neowiki-setup-steps__number">{{ index + 1 }}</span>
					<span class="ext-neowiki-setup-steps__label">{{ step.label }}</span>
				</span>
			</li>
		</ol>
	</nav>
</template>

<script setup lang="ts" generic="Id extends string">
import { computed } from 'vue';
import { CdxIcon } from '@wikimedia/codex';
import { cdxIconCheck } from '@wikimedia/codex-icons';

const props = defineProps<{
	steps: readonly { readonly id: Id; readonly label: string }[];
	current: Id;
	/** Whether the completed steps are out of reach for now. */
	disabled: boolean;
}>();

const emit = defineEmits<{
	/** To a completed step. */
	go: [ id: Id ];
}>();

const currentIndex = computed( () => props.steps.findIndex( ( step ) => step.id === props.current ) );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-setup-steps {
	margin-bottom: @spacing-150;

	&__list {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: @spacing-50;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	&__step {
		display: flex;
		align-items: center;
		gap: @spacing-50;
		margin: 0;
		color: @color-subtle;
		font-weight: @font-weight-bold;

		& + & {
			flex-grow: 1;

			// The line from the step before.
			&::before {
				content: '';
				flex-grow: 1;
				min-width: @size-150;
				border-top: @border-subtle;
			}
		}

		&--current {
			color: @color-base;
		}
	}

	&__link {
		display: inline-flex;
		align-items: center;
		gap: @spacing-50;
		border: 0;
		padding: 0;
		background: none;
		color: inherit;
		font: inherit;
	}

	button&__link {
		cursor: pointer;
		color: @color-progressive;

		&:hover {
			text-decoration: underline;
		}

		&:focus-visible {
			outline: @border-width-thick @border-style-base @outline-color-progressive--focus;
			outline-offset: @spacing-12;
		}

		&:disabled {
			cursor: default;
			color: @color-disabled;
			text-decoration: none;
		}
	}

	&__number {
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: @size-150;
		height: @size-150;
		border: @border-base;
		border-radius: @border-radius-circle;
		background-color: @background-color-base;
		font-size: @font-size-small;
	}

	&__step--done &__number {
		border-color: @border-color-progressive;
		color: @color-progressive;
	}

	&__step--current &__number {
		border-color: @border-color-progressive;
		background-color: @background-color-progressive;
		color: @color-inverted;
	}

	button&__link:disabled &__number {
		border-color: @border-color-disabled;
		color: @color-disabled;
	}
}
</style>
