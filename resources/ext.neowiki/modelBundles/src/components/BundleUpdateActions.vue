<template>
	<div class="ext-neowiki-bundle-update-actions">
		<CdxButton
			v-if="isUrlSource( record.source ) && availableVersion !== null"
			action="progressive"
			:weight="primary ? 'primary' : 'normal'"
			@click="emit( 'update', true )"
		>
			{{ $i18n( 'neowiki-bundle-update-from-source' ).text() }}
		</CdxButton>
		<CdxMenuButton
			:selected="null"
			:menu-items="menuItems"
			:aria-label="$i18n( 'neowiki-bundle-more-actions', record.name ).text()"
			@update:selected="onSelected"
		>
			<CdxIcon :icon="cdxIconEllipsis" />
		</CdxMenuButton>
	</div>
</template>

<script setup lang="ts">
import { CdxButton, CdxIcon, CdxMenuButton } from '@wikimedia/codex';
import { cdxIconEllipsis } from '@wikimedia/codex-icons';
import { isUrlSource, type InstallRecord } from '../application/InstallRecord.ts';
import { installRecordTitle } from '../persistence/MediaWikiInstallRecordRepository.ts';

const props = defineProps<{
	record: InstallRecord;
	/** The version at the URL the bundle was installed from, when it is another; null otherwise. */
	availableVersion: string | null;
	/** Whether updating from that URL is the main action where the buttons are. */
	primary: boolean;
}>();

const emit = defineEmits<{
	/** Whether to read the new version from the URL the bundle was installed from. */
	update: [ fromSource: boolean ];
}>();

// Without a url: Codex follows an item's url on a click, but not on Enter.
const menuItems = [
	{ value: 'file', label: mw.msg( 'neowiki-bundle-update-from-file' ) },
	{ value: 'record', label: mw.msg( 'neowiki-bundle-install-details' ) }
];

function onSelected( value: string | number | null ): void {
	if ( value === 'file' ) {
		emit( 'update', false );
	} else if ( value === 'record' ) {
		window.location.href = mw.util.getUrl( installRecordTitle( props.record.name ) );
	}
}
</script>

<style lang="less">
.ext-neowiki-bundle-update-actions {
	display: flex;
	align-items: center;
}
</style>
