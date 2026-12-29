<template>
	<div class="ext-neowiki-bundle-actions">
		<CdxButton
			v-if="availableVersion !== null"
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
import { computed } from 'vue';
import { CdxButton, CdxIcon, CdxMenuButton } from '@wikimedia/codex';
import { cdxIconEllipsis } from '@wikimedia/codex-icons';
import type { InstallRecord } from '../application/InstallRecord.ts';
import { installRecordTitle } from '../persistence/MediaWikiInstallRecordRepository.ts';

const props = defineProps<{
	record: InstallRecord;
	/** The version at the URL the bundle was installed from, when it is another; null otherwise. */
	availableVersion: string | null;
	/** Whether updating from that URL is the main action where the buttons are. */
	primary: boolean;
	canUninstall: boolean;
}>();

const emit = defineEmits<{
	/** Whether to read the new version from the URL the bundle was installed from. */
	update: [ fromSource: boolean ];
	uninstall: [];
}>();

// Without a url: Codex follows an item's url on a click, but not on Enter.
const menuItems = computed( () => [
	{ value: 'file', label: mw.msg( 'neowiki-bundle-update-from-file' ) },
	{ value: 'record', label: mw.msg( 'neowiki-bundle-install-details' ) },
	...( props.canUninstall ? [ { value: 'uninstall', label: mw.msg( 'neowiki-bundle-uninstall' ) } ] : [] )
] );

function onSelected( value: string | number | null ): void {
	if ( value === 'file' ) {
		emit( 'update', false );
	} else if ( value === 'record' ) {
		window.location.href = mw.util.getUrl( installRecordTitle( props.record.name ) );
	} else if ( value === 'uninstall' ) {
		emit( 'uninstall' );
	}
}
</script>

<style lang="less">
.ext-neowiki-bundle-actions {
	display: flex;
	align-items: center;
}
</style>
