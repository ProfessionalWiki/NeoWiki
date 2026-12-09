<template>
	<div class="ext-neowiki-bundle-update-actions">
		<template v-if="isUrlSource( record.source )">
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
				@update:selected="emit( 'update', false )"
			>
				<CdxIcon :icon="cdxIconEllipsis" />
			</CdxMenuButton>
		</template>
		<CdxButton
			v-else
			@click="emit( 'update', false )"
		>
			{{ $i18n( 'neowiki-bundle-update-from-file' ).text() }}
		</CdxButton>
	</div>
</template>

<script setup lang="ts">
import { CdxButton, CdxIcon, CdxMenuButton } from '@wikimedia/codex';
import { cdxIconEllipsis } from '@wikimedia/codex-icons';
import { isUrlSource, type InstallRecord } from '../application/InstallRecord.ts';

defineProps<{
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

const menuItems = [ { value: 'file', label: mw.msg( 'neowiki-bundle-update-from-file' ) } ];
</script>

<style lang="less">
.ext-neowiki-bundle-update-actions {
	display: flex;
	align-items: center;
}
</style>
