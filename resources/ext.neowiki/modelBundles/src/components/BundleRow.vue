<template>
	<li class="ext-neowiki-bundle-row">
		<div class="ext-neowiki-bundle-row__text">
			<div class="ext-neowiki-bundle-row__title">
				<a
					class="ext-neowiki-bundle-row__name"
					:href="pageUrl"
				>{{ record.name }}</a>
				<span
					v-if="versionText !== null"
					class="ext-neowiki-bundle-row__version"
				>{{ versionText }}</span>
			</div>
			<div class="ext-neowiki-bundle-row__source">
				{{ sourceText( record.source ) }}
			</div>
		</div>

		<BundleUpdateActions
			v-if="canInstall"
			class="ext-neowiki-bundle-row__actions"
			:record="record"
			:available-version="availableVersion"
			:primary="false"
			@update="emit( 'update', $event )"
		/>
	</li>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { InstallRecord } from '../application/InstallRecord.ts';
import { bundlePageUrl, sourceText } from '../presentation/bundlePages.ts';
import BundleUpdateActions from './BundleUpdateActions.vue';

const props = defineProps<{
	record: InstallRecord;
	/** The version at the URL the bundle was installed from, when it is another; null otherwise. */
	availableVersion: string | null;
	canInstall: boolean;
}>();

const emit = defineEmits<{
	/** Whether to read the new version from the URL the bundle was installed from. */
	update: [ fromSource: boolean ];
}>();

const pageUrl = computed( () => bundlePageUrl( props.record.name ) );

const versionText = computed( (): string | null => {
	if ( props.availableVersion !== null ) {
		return mw.msg( 'neowiki-bundle-row-version-update', props.record.version, props.availableVersion );
	}

	return props.record.version === '' ? null : props.record.version;
} );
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

	&__title {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: @spacing-50;
	}

	&__name {
		font-weight: @font-weight-bold;
	}

	&__version,
	&__source {
		color: @color-subtle;
	}

	&__actions {
		gap: @spacing-25;
	}
}
</style>
