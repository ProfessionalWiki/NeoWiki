<template>
	<div
		v-if="setupOffered"
		class="ext-neowiki-model-bundles-notice"
	>
		<CdxCard
			:url="setupUrl"
			:icon="cdxIconPuzzle"
		>
			<template #title>
				<span class="ext-neowiki-model-bundles-notice__setup-title">
					{{ $i18n( 'neowiki-bundle-setup-title' ).text() }}
					<CdxIcon
						:icon="cdxIconNext"
						size="small"
					/>
				</span>
			</template>
			<template #description>
				{{ $i18n( 'neowiki-bundle-setup-card-description' ).text() }}
			</template>
		</CdxCard>
	</div>
</template>

<script setup lang="ts">
import { CdxCard, CdxIcon } from '@wikimedia/codex';
import { cdxIconNext, cdxIconPuzzle } from '@wikimedia/codex-icons';

// Set by the page for a user who may install model bundles, while the wiki has no Schemas and no installed bundle.
const setupOffered = mw.config.get( 'wgNeoWikiModelBundlesSetupOffered' ) === true;
const setupUrl = mw.util.getUrl( 'Special:DataModel/setup' );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-model-bundles-notice {
	margin-bottom: @spacing-150;

	// The chevron at the far end tells the card leads into the setup.
	&__setup-title {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: @spacing-50;
	}
}
</style>
