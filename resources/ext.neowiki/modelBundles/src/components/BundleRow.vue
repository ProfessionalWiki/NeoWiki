<template>
	<li class="ext-neowiki-bundle-row">
		<BundleSummary
			:name="record.name"
			:href="pageUrl"
			:version="versionText"
			:detail="sourceText( record.source )"
		/>

		<BundleActions
			v-if="canInstall"
			class="ext-neowiki-bundle-row__actions"
			:record="record"
			:available-version="availableVersion"
			:primary="false"
			:can-uninstall="canUninstall"
			@update="emit( 'update', $event )"
			@uninstall="emit( 'uninstall' )"
		/>
	</li>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { InstallRecord } from '../application/InstallRecord.ts';
import { bundlePageUrl, sourceText } from '../presentation/bundlePages.ts';
import BundleActions from './BundleActions.vue';
import BundleSummary from './BundleSummary.vue';

const props = defineProps<{
	record: InstallRecord;
	/** The version at the URL the bundle was installed from, when it is another; null otherwise. */
	availableVersion: string | null;
	canInstall: boolean;
	canUninstall: boolean;
}>();

const emit = defineEmits<{
	/** Whether to read the new version from the URL the bundle was installed from. */
	update: [ fromSource: boolean ];
	uninstall: [];
}>();

const pageUrl = computed( () => bundlePageUrl( props.record.name ) );

const versionText = computed( (): string => props.availableVersion === null ?
	props.record.version :
	mw.msg( 'neowiki-bundle-row-version-update', props.record.version, props.availableVersion ) );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-bundle-row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: @spacing-50 @spacing-100;
	margin: 0;
	border-bottom: @border-subtle;
	padding: @spacing-100 0;

	&__actions {
		gap: @spacing-25;
	}
}
</style>
