<template>
	<div
		v-if="item.status !== 'conflict' && item.versionHere !== null && item.versionUpstream !== null"
		class="ext-neowiki-item-changes"
	>
		<CdxButton
			class="ext-neowiki-item-changes__toggle"
			weight="quiet"
			:aria-expanded="shown"
			@click="shown = !shown"
		>
			{{ $i18n( shown ? 'neowiki-bundle-preview-hide-changes' : 'neowiki-bundle-preview-show-changes' ).text() }}
		</CdxButton>
		<VersionDiff
			v-if="shown"
			:here="item.versionHere"
			:upstream="item.versionUpstream"
			:upstream-caption="upstreamCaption"
		/>
	</div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { CdxButton } from '@wikimedia/codex';
import type { InstallItem } from '../application/installPlan.ts';
import VersionDiff from './VersionDiff.vue';

defineProps<{
	item: InstallItem;
	/** What the legend of the diff calls the bundle's version. */
	upstreamCaption: string;
}>();

const shown = ref( false );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-item-changes {
	margin-top: @spacing-50;

	// Lines the quiet button's text up with what it belongs to; Codex buttons reset their margins otherwise.
	& &__toggle {
		margin-inline-start: -@spacing-75;
	}
}
</style>
