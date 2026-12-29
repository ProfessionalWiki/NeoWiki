<template>
	<div class="ext-neowiki-data-model-empty-state">
		<div class="ext-neowiki-data-model-empty-state__text">
			<CdxIcon
				class="ext-neowiki-data-model-empty-state__icon"
				:icon="cdxIconPuzzle"
			/>
			<div class="ext-neowiki-data-model-empty-state__title">
				{{ title }}
			</div>
			<div
				v-if="description !== null"
				class="ext-neowiki-data-model-empty-state__description"
			>
				{{ description }}
			</div>
		</div>
		<slot />
	</div>
</template>

<script setup lang="ts">
import { CdxIcon } from '@wikimedia/codex';
import { cdxIconPuzzle } from '@wikimedia/codex-icons';

defineProps<{
	title: string;
	description: string | null;
}>();
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-data-model-empty-state {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: @spacing-100;
	border: @border-width-base @border-style-dashed @border-color-subtle;
	border-radius: @border-radius-base;
	padding: @spacing-200;
	text-align: center;

	&__text {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: @spacing-50;
	}

	&__title {
		font-size: @font-size-large;
		font-weight: @font-weight-bold;
	}

	&__description {
		max-width: @size-2800;
		color: @color-subtle;
		text-wrap: balance;
	}

	&__icon.cdx-icon {
		width: @size-150;
		height: @size-150;
		color: @color-subtle;
	}
}
</style>
