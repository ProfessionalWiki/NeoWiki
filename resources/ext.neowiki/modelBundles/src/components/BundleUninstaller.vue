<template>
	<div class="ext-neowiki-bundle-uninstall">
		<h2 class="ext-neowiki-bundle-uninstall__title">
			{{ $i18n( 'neowiki-bundle-uninstall-title' ).text() }}
		</h2>
		<BundleSummary
			class="ext-neowiki-bundle-uninstall__summary"
			:name="record.name"
			:href="null"
			:version="record.version"
			:detail="record.description"
		/>

		<CdxMessage
			v-if="installer.error.value !== null"
			type="error"
		>
			{{ installer.error.value }}
		</CdxMessage>

		<p v-if="installer.planning.value">
			<CdxProgressBar :inline="true" />
			{{ $i18n( 'neowiki-bundle-comparing' ).text() }}
		</p>

		<p v-if="installer.running.value">
			<CdxProgressBar :inline="true" />
			{{ $i18n( 'neowiki-bundle-progress-uninstall', installer.progress.value.done, installer.progress.value.total ).text() }}
		</p>

		<BundlePlans
			v-if="installer.plans.value !== null && !installer.planning.value"
			v-model="installer.chosen.value"
			v-model:decided="installer.decided.value"
			:plans="installer.plans.value"
			:outcomes="installer.outcomes.value"
			:required-by="NO_REQUIRERS"
			:disabled="installer.running.value"
		/>

		<div class="ext-neowiki-bundle-uninstall__actions">
			<CdxButton
				:weight="installer.outcomes.value === null ? 'quiet' : 'normal'"
				:disabled="installer.running.value"
				@click="emit( 'close', installer.outcomes.value !== null )"
			>
				{{ installer.outcomes.value === null ? $i18n( 'cancel' ).text() : $i18n( 'neowiki-bundle-back' ).text() }}
			</CdxButton>
			<CdxButton
				v-if="offersRun"
				action="destructive"
				weight="primary"
				:disabled="!installer.ready.value"
				@click="installer.run()"
			>
				{{ $i18n( 'neowiki-bundle-uninstall-button' ).text() }}
			</CdxButton>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { CdxButton, CdxMessage, CdxProgressBar } from '@wikimedia/codex';
import type { InstallRecord } from '../application/InstallRecord.ts';
import { useBundleInstall } from '../composables/useBundleInstall.ts';
import BundlePlans from './BundlePlans.vue';
import BundleSummary from './BundleSummary.vue';

const props = defineProps<{
	record: InstallRecord;
}>();

const emit = defineEmits<{
	/** Whether the uninstall ran, so that the page reads the wiki again. */
	close: [ uninstalled: boolean ];
}>();

const installer = useBundleInstall();
const NO_REQUIRERS = new Map<string, string[]>();

const offersRun = computed( () => installer.plans.value !== null && installer.outcomes.value === null );

onMounted( () => installer.prepareUninstall( props.record ) );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-bundle-uninstall {
	& &__title {
		.ext-neowiki-interface-heading( @font-size-large );
		margin-bottom: @spacing-100;
	}

	&__summary {
		margin-bottom: @spacing-150;
	}

	&__actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: @spacing-50;
		margin-top: @spacing-150;
	}
}
</style>
