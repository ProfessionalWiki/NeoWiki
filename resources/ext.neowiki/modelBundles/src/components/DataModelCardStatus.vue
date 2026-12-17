<template>
	<span
		v-if="updatesAvailable"
		class="ext-neowiki-data-model-card-status"
	>
		{{ $i18n( 'neowiki-bundle-updates-available' ).text() }}
	</span>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ModelBundleServices } from '../ModelBundleServices.ts';
import { availableVersionsOf } from '../persistence/sourceVersion.ts';

const recordRepository = ModelBundleServices.getInstallRecordRepository();
const updatesAvailable = ref( false );

onMounted( async () => {
	try {
		updatesAvailable.value = ( await availableVersionsOf( await recordRepository.getInstallRecords() ) ).size > 0;
	} catch ( _error ) {
		// Without the install records, the card tells of no update.
	}
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-data-model-card-status {
	display: flex;
	align-items: center;
	gap: @spacing-35;
	margin-top: @spacing-25;
	color: @color-progressive;
	font-size: @font-size-small;
	font-weight: @font-weight-bold;

	&::before {
		content: '';
		width: @size-50;
		height: @size-50;
		border-radius: @border-radius-circle;
		background-color: @background-color-progressive;
	}
}
</style>
