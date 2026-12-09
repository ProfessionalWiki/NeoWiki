<template>
	<div class="ext-neowiki-bundle-page">
		<a
			class="ext-neowiki-bundle-page__back"
			:href="dataModelUrl"
		>
			<CdxIcon
				:icon="cdxIconPrevious"
				size="small"
			/>
			{{ $i18n( 'neowiki-special-datamodel' ).text() }}
		</a>

		<CdxMessage
			v-if="record === null"
			type="warning"
		>
			{{ $i18n( 'neowiki-bundle-not-installed', name ).text() }}
		</CdxMessage>

		<template v-else>
			<div class="ext-neowiki-bundle-page__header">
				<div class="ext-neowiki-bundle-page__about">
					<p
						v-if="versionText !== null"
						class="ext-neowiki-bundle-page__version"
					>
						{{ versionText }}
					</p>
					<p
						v-if="record.description !== ''"
						class="ext-neowiki-bundle-page__description"
					>
						{{ record.description }}
					</p>
					<ul class="ext-neowiki-bundle-page__source">
						<template v-if="isUrlSource( record.source )">
							<li>{{ $i18n( 'neowiki-bundle-page-from', hostOf( record.source ) ).text() }}</li>
							<li><a :href="record.source">{{ fileNameOf( record.source ) }}</a></li>
						</template>
						<li v-else>
							{{ $i18n( 'neowiki-bundle-page-from-file' ).text() }}
						</li>
						<li><a :href="recordUrl">{{ $i18n( 'neowiki-bundle-record-link' ).text() }}</a></li>
					</ul>
				</div>

				<div
					v-if="canInstall"
					class="ext-neowiki-bundle-page__actions"
				>
					<template v-if="isUrlSource( record.source )">
						<CdxButton
							v-if="availableVersion !== null"
							action="progressive"
							weight="primary"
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
			</div>

			<section class="ext-neowiki-bundle-page__contents">
				<div class="ext-neowiki-bundle-page__contents-header">
					<h2>{{ $i18n( 'neowiki-bundle-contents' ).text() }}</h2>
					<CdxToggleButtonGroup
						v-if="changed.length > 0"
						v-model="filter"
						:buttons="filters"
					/>
				</div>
				<CdxMessage
					v-if="error !== null"
					type="error"
					:inline="true"
				>
					{{ error }}
				</CdxMessage>
				<CdxProgressBar
					v-else-if="items === null"
					:inline="true"
				/>
				<p v-else-if="items.length === 0">
					{{ $i18n( 'neowiki-bundle-group-empty' ).text() }}
				</p>
				<ItemList
					v-else
					:items="filter === 'changed' && changed.length > 0 ? changed : items"
				/>
			</section>
		</template>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import { CdxButton, CdxIcon, CdxMenuButton, CdxMessage, CdxProgressBar, CdxToggleButtonGroup } from '@wikimedia/codex';
import { cdxIconEllipsis, cdxIconPrevious } from '@wikimedia/codex-icons';
import { isUrlSource, type InstallRecord } from '../application/InstallRecord.ts';
import type { DataModelItem } from '../application/bundleStatus.ts';
import { otherVersionAtSource } from '../persistence/sourceVersion.ts';
import { installRecordTitle } from '../persistence/MediaWikiInstallRecordRepository.ts';
import ItemList from './ItemList.vue';

interface Props {
	/** The bundle the page is named after; null when the wiki has none of that name. */
	record: InstallRecord | null;
	/** The name in the page's address. */
	name: string;
	canInstall: boolean;
	loadItems: () => Promise<DataModelItem[]>;
}

const props = defineProps<Props>();

const emit = defineEmits<{
	/** Whether to read the new version from the URL the bundle was installed from. */
	update: [ fromSource: boolean ];
}>();

const dataModelUrl = mw.util.getUrl( 'Special:DataModel' );
const items = shallowRef<DataModelItem[] | null>( null );
const error = ref<string | null>( null );
const availableVersion = ref<string | null>( null );
const filter = ref<'changed' | 'all'>( 'changed' );

const filters = [
	{ value: 'all', label: mw.msg( 'neowiki-bundle-contents-all' ) },
	{ value: 'changed', label: mw.msg( 'neowiki-bundle-contents-changed' ) }
];

const menuItems = [ { value: 'file', label: mw.msg( 'neowiki-bundle-update-from-file' ) } ];

// What this wiki changed of the bundle, which the page opens on.
const changed = computed( () => ( items.value ?? [] ).filter(
	( item ) => item.status === 'changed-here' || item.status === 'deleted-here'
) );

const recordUrl = computed( () => props.record === null ? '' : mw.util.getUrl( installRecordTitle( props.record.name ) ) );

const versionText = computed( (): string | null => {
	const version = props.record?.version ?? '';

	if ( availableVersion.value !== null ) {
		return mw.msg( 'neowiki-bundle-page-version-update', version, availableVersion.value );
	}

	return version === '' ? null : mw.msg( 'neowiki-bundle-page-version', version );
} );

function hostOf( url: string ): string {
	return new URL( url ).host;
}

function fileNameOf( url: string ): string {
	const path = new URL( url ).pathname;
	return decodeURIComponent( path.slice( path.lastIndexOf( '/' ) + 1 ) ) || url;
}

watch( () => props.canInstall, async ( canInstall ) => {
	if ( canInstall && props.record !== null ) {
		availableVersion.value = await otherVersionAtSource( props.record );
	}
}, { immediate: true } );

onMounted( async () => {
	if ( props.record === null ) {
		return;
	}

	try {
		items.value = await props.loadItems();
	} catch ( loadError ) {
		error.value = loadError instanceof Error ? loadError.message : String( loadError );
	}
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-bundle-page {
	&__back {
		display: inline-flex;
		align-items: center;
		gap: @spacing-25;
		margin-bottom: @spacing-100;

		.cdx-icon {
			color: inherit;
		}
	}

	&__header {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: flex-start;
		gap: @spacing-100;
	}

	&__about {
		max-width: @size-4000;

		p {
			margin: 0 0 @spacing-50;
		}
	}

	&__version,
	&__source {
		color: @color-subtle;
	}

	&__source {
		display: flex;
		flex-wrap: wrap;
		margin: 0;
		padding: 0;
		list-style: none;

		li {
			margin: 0;
		}

		li + li::before {
			content: '·';
			padding: 0 @spacing-50;
		}
	}

	&__actions {
		display: flex;
		gap: @spacing-50;
	}

	&__contents {
		margin-top: @spacing-150;
	}

	&__contents-header {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: @spacing-50;
		margin-bottom: @spacing-75;

		h2 {
			margin: 0;
			padding: 0;
			border: 0;
			font-size: @font-size-large;
		}
	}
}
</style>
