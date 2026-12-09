<template>
	<div class="ext-neowiki-bundle-page">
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
					<li>{{ sourceText( record.source ) }}</li>
					<li v-if="isUrlSource( record.source )">
						<a :href="record.source">{{ fileNameOf( record.source ) }}</a>
					</li>
					<li><a :href="recordUrl">{{ $i18n( 'neowiki-bundle-record-link' ).text() }}</a></li>
				</ul>
			</div>

			<BundleUpdateActions
				v-if="canInstall"
				class="ext-neowiki-bundle-page__actions"
				:record="record"
				:available-version="availableVersion"
				:primary="true"
				@update="emit( 'update', $event )"
			/>
		</div>

		<section class="ext-neowiki-bundle-page__contents">
			<div
				ref="contentsHeader"
				class="ext-neowiki-bundle-page__contents-header"
			>
				<h2 class="ext-neowiki-bundle-page__heading">
					{{ $i18n( 'neowiki-bundle-contents' ).text() }}
				</h2>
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
			<template v-else>
				<ItemList :items="filter === 'changed' && changed.length > 0 ? changed : items" />
				<p
					v-if="filter === 'changed' && changed.length > 0 && changed.length < items.length"
					class="ext-neowiki-bundle-page__more"
				>
					{{ $i18n( 'neowiki-bundle-contents-more', items.length - changed.length ).text() }}
					<button
						type="button"
						class="ext-neowiki-bundle-page__show-all"
						@click="showAll"
					>
						{{ $i18n( 'neowiki-bundle-contents-show-all' ).text() }}
					</button>
				</p>
			</template>
		</section>
	</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue';
import { CdxMessage, CdxProgressBar, CdxToggleButtonGroup } from '@wikimedia/codex';
import { isUrlSource, type InstallRecord } from '../application/InstallRecord.ts';
import { changedSinceInstall, type DataModelItem } from '../application/bundleStatus.ts';
import { installRecordTitle } from '../persistence/MediaWikiInstallRecordRepository.ts';
import ItemList from './ItemList.vue';
import BundleUpdateActions from './BundleUpdateActions.vue';
import { fileNameOf, sourceText } from '../presentation/bundlePages.ts';

interface Props {
	record: InstallRecord;
	/** The version at the URL the bundle was installed from, when it is another; null otherwise. */
	availableVersion: string | null;
	canInstall: boolean;
	loadItems: ( record: InstallRecord ) => Promise<DataModelItem[]>;
}

const props = defineProps<Props>();

const emit = defineEmits<{
	/** Whether to read the new version from the URL the bundle was installed from. */
	update: [ fromSource: boolean ];
}>();

const items = shallowRef<DataModelItem[] | null>( null );
const error = ref<string | null>( null );
const filter = ref<'changed' | 'all'>( 'changed' );
const contentsHeader = ref<HTMLElement | null>( null );

/**
 * Lists all items, moving the focus from the button, which goes, to the filter that now says so.
 */
async function showAll(): Promise<void> {
	filter.value = 'all';
	await nextTick();
	contentsHeader.value?.querySelector<HTMLElement>( '[aria-pressed="true"]' )?.focus();
}

const filters = [
	{ value: 'all', label: mw.msg( 'neowiki-bundle-contents-all' ) },
	{ value: 'changed', label: mw.msg( 'neowiki-bundle-contents-changed' ) }
];

// What this wiki changed of the bundle, and what could not be read, which the page opens on.
const changed = computed( () => ( items.value ?? [] ).filter( changedSinceInstall ) );

const recordUrl = computed( () => mw.util.getUrl( installRecordTitle( props.record.name ) ) );

const versionText = computed( (): string | null => {
	const version = props.record.version;

	if ( props.availableVersion !== null ) {
		return mw.msg( 'neowiki-bundle-page-version-update', version, props.availableVersion );
	}

	return version === '' ? null : mw.msg( 'neowiki-bundle-page-version', version );
} );

onMounted( async () => {
	try {
		items.value = await props.loadItems( props.record );
	} catch ( loadError ) {
		error.value = loadError instanceof Error ? loadError.message : String( loadError );
	}
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-bundle-page {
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
		margin-bottom: @spacing-50;
	}

	& &__heading {
		.ext-neowiki-interface-heading();
	}

	& &__more {
		margin: @spacing-75 0 0;
		color: @color-subtle;
	}

	&__show-all {
		.ext-neowiki-link-button();
	}
}
</style>
