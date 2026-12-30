<template>
	<div class="ext-neowiki-item-changes">
		<CdxButton
			class="ext-neowiki-item-changes__toggle"
			action="progressive"
			weight="quiet"
			@click="show"
		>
			{{ $i18n( 'neowiki-bundle-preview-show-changes' ).text() }}
		</CdxButton>
		<CdxDialog
			v-if="opened"
			v-model:open="open"
			class="ext-neowiki-ui ext-neowiki-item-changes__dialog"
			:title="title"
		>
			<template #header>
				<DialogHeader
					:title="title"
					:use-close-button="true"
					@close="open = false"
				/>
			</template>
			<VersionDiff
				:here="changes.here"
				:upstream="changes.upstream"
				:upstream-caption="changes.upstreamCaption"
			/>
		</CdxDialog>
	</div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { CdxButton, CdxDialog } from '@wikimedia/codex';
import type { ItemVersions } from '../presentation/itemRows.ts';
import DialogHeader from '@/components/common/DialogHeader.vue';
import VersionDiff from './VersionDiff.vue';

defineProps<{
	/** The item's name. */
	title: string;
	changes: ItemVersions;
}>();

const open = ref( false );
// The dialog is mounted once first opened, as a table may have a row with changes for each of hundreds of items.
const opened = ref( false );

function show(): void {
	opened.value = true;
	open.value = true;
}
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

// Wide enough for a line of a Schema's JSON.
.ext-neowiki-item-changes__dialog.cdx-dialog {
	max-width: @size-4000;
}
</style>
