<template>
	<div
		ref="root"
		class="ext-neowiki-data-model"
	>
		<BundleInstaller
			v-if="shown === 'import' && records !== null"
			:records="records"
			:updating="updating"
			:from-source="fromSource"
			:entry="entry"
			:catalog-entries="catalogs?.entries ?? []"
			:install-at-once="installAtOnce"
			:named="home === 'bundle'"
			@close="onInstallClosed"
		/>

		<BundleExporter v-else-if="shown === 'export'" />

		<DataModelSetup
			v-else-if="shown === 'setup' && records !== null"
			:records="records"
		/>

		<template v-else-if="shown === 'bundle'">
			<CdxMessage
				v-if="loadError !== null"
				type="error"
			>
				{{ loadError }}
			</CdxMessage>
			<CdxProgressBar
				v-else-if="records === null"
				:inline="true"
			/>
			<CdxMessage
				v-else-if="bundleRecord === null"
				type="warning"
			>
				{{ $i18n( 'neowiki-bundle-not-installed', bundle ?? '' ).text() }}
			</CdxMessage>
			<BundlePage
				v-else
				:record="bundleRecord"
				:available-version="availableVersions.get( bundleRecord.name ) ?? null"
				:can-install="canInstall"
				:load-items="loadBundleItems"
				@update="openInstall( bundleRecord, $event )"
			/>
		</template>

		<div
			v-else
			class="ext-neowiki-data-model__overview"
			:class="{ 'ext-neowiki-data-model__overview--tabbed': showsTabs }"
		>
			<div class="ext-neowiki-data-model__toolbar">
				<CdxButton
					v-if="canInstall"
					:action="leadsWithInstall ? 'progressive' : 'default'"
					:weight="leadsWithInstall ? 'primary' : 'normal'"
					@click="openInstall( null, false )"
				>
					<CdxIcon :icon="cdxIconUpload" />
					{{ $i18n( 'neowiki-bundle-install-button' ).text() }}
				</CdxButton>
				<a
					v-if="!wikiIsEmpty"
					class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled"
					:href="exportUrl"
				>
					<CdxIcon :icon="cdxIconDownload" />
					{{ $i18n( 'neowiki-bundle-export-title' ).text() }}
				</a>
			</div>

			<CdxMessage
				v-if="loadError !== null"
				type="error"
			>
				{{ loadError }}
			</CdxMessage>

			<CdxMessage
				v-else-if="wikiIsEmpty"
				class="ext-neowiki-data-model__setup"
			>
				<p>{{ $i18n( 'neowiki-bundle-setup-empty-state' ).text() }}</p>
				<a
					v-if="offersSetup"
					class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--action-progressive cdx-button--weight-primary"
					:href="setupUrl"
				>
					{{ $i18n( 'neowiki-bundle-setup-title' ).text() }}
				</a>
			</CdxMessage>

			<CdxProgressBar
				v-else-if="records === null"
				:inline="true"
			/>

			<CdxTabs
				v-else-if="showsTabs"
				v-model:active="tab"
			>
				<CdxTab
					name="installed"
					:label="$i18n( 'neowiki-bundle-tab-installed' ).text()"
				>
					<InstalledBundles
						:records="records"
						:available-versions="availableVersions"
						:can-install="canInstall"
						:load-unowned="loadUnownedItems"
						@update="openInstall"
					/>
				</CdxTab>
				<CdxTab
					name="browse"
					:label="$i18n( 'neowiki-bundle-tab-browse' ).text()"
				>
					<CdxProgressBar
						v-if="catalogs === null"
						:inline="true"
					/>
					<template v-else>
						<CdxMessage
							v-for="unreadable in catalogs.unreadable"
							:key="unreadable.url"
							type="warning"
							:inline="true"
						>
							{{ unreadable.reason }}
						</CdxMessage>
						<p v-if="catalogs.entries.length === 0 && catalogs.unreadable.length === 0">
							{{ $i18n( 'neowiki-bundle-catalog-empty' ).text() }}
						</p>
						<CatalogEntryPicker
							v-else
							:entries="catalogs.entries"
							:records="records"
							:available-versions="availableVersions"
							@install="openEntry( $event, true )"
							@preview="openEntry( $event, false )"
							@update="openInstall( $event, true )"
						/>
					</template>
				</CdxTab>
			</CdxTabs>

			<InstalledBundles
				v-else
				:records="records"
				:available-versions="availableVersions"
				:can-install="canInstall"
				:load-unowned="loadUnownedItems"
				@update="openInstall"
			/>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue';
import { CdxButton, CdxIcon, CdxMessage, CdxProgressBar, CdxTab, CdxTabs } from '@wikimedia/codex';
import { cdxIconDownload, cdxIconUpload } from '@wikimedia/codex-icons';
import { ModelBundleServices } from '../ModelBundleServices.ts';
import type { InstallRecord } from '../application/InstallRecord.ts';
import { CurrentStateReader } from '../application/CurrentStateReader.ts';
import { type DataModelItem, readOwnedItems, readUnownedItems } from '../application/bundleStatus.ts';
import BundlePage from './BundlePage.vue';
import CatalogEntryPicker from './CatalogEntryPicker.vue';
import InstalledBundles from './InstalledBundles.vue';
import BundleInstaller from './BundleInstaller.vue';
import BundleExporter from './BundleExporter.vue';
import DataModelSetup from './DataModelSetup.vue';
import { setupConfig } from '../presentation/setupConfig.ts';
import { sameBundleName } from '../application/bundleName.ts';
import { isUrlSource } from '../application/InstallRecord.ts';
import type { CatalogEntry } from '../application/Catalog.ts';
import { type Catalogs, readCatalogs } from '../persistence/catalogFile.ts';
import { otherVersionAtSource } from '../persistence/sourceVersion.ts';

const props = defineProps<{
	/** The part of the page to open: "setup", "export", "bundle", or null for the overview. */
	view: string | null;
	/** For the "bundle" view: the name of the bundle in the page's address. */
	bundle: string | null;
}>();

const repository = ModelBundleServices.getDataModelRepository();
const recordRepository = ModelBundleServices.getInstallRecordRepository();
const permissionHints = ModelBundleServices.getModelBundlePermissionHints();

const root = ref<HTMLElement | null>( null );
type Part = 'overview' | 'import' | 'export' | 'setup' | 'bundle';

// Where the page opens, and returns to from an install.
const home: Part = props.view === 'bundle' || props.view === 'export' ? props.view : 'overview';
const shown = ref<Part>( home );
const records = shallowRef<InstallRecord[] | null>( null );
const loadError = ref<string | null>( null );
const canInstall = ref( false );
const updating = shallowRef<InstallRecord | null>( null );
const fromSource = ref( false );
const entry = shallowRef<CatalogEntry | null>( null );
const installAtOnce = ref( false );
const tab = ref<'installed' | 'browse'>( 'installed' );
const catalogs = shallowRef<Catalogs | null>( null );
// By the name of an installed bundle: the other version at the URL it was installed from.
const availableVersions = shallowRef<ReadonlyMap<string, string>>( new Map() );
// Numbers the checks, so that one answered after a later one cannot replace what that found.
let sourceCheck = 0;
// A new reader for each load, so that what an install changed is read anew.
const reader = shallowRef( new CurrentStateReader( repository ) );
const setupUrl = mw.util.getUrl( 'Special:DataModel/setup' );
const exportUrl = mw.util.getUrl( 'Special:DataModel/export' );
const catalogUrls = ( mw.config.get( 'wgNeoWikiModelBundleCatalogs' ) ?? [] ) as string[];

async function loadRecords(): Promise<void> {
	records.value = null;
	availableVersions.value = new Map();
	sourceCheck++;
	loadError.value = null;
	reader.value = new CurrentStateReader( repository );

	try {
		records.value = await recordRepository.getInstallRecords();
	} catch ( error ) {
		loadError.value = error instanceof Error ? error.message : String( error );
	}

	checkSources();
}

/**
 * Reads, for a user who may install, the source of each bundle the view shown offers to update, for another version.
 */
async function checkSources(): Promise<void> {
	if ( !canInstall.value || records.value === null ) {
		return;
	}

	const check = ++sourceCheck;
	const urlRecords = updatesOffered( records.value ).filter( ( record ) => isUrlSource( record.source ) );
	const versions = await Promise.all( urlRecords.map( otherVersionAtSource ) );

	if ( check !== sourceCheck ) {
		return;
	}

	availableVersions.value = new Map( urlRecords
		.map( ( record, index ): [ string, string | null ] => [ record.name, versions[ index ] ] )
		.filter( ( pair ): pair is [ string, string ] => pair[ 1 ] !== null ) );
}

function updatesOffered( all: InstallRecord[] ): InstallRecord[] {
	// The install view returns to the view the page opened on.
	const view = shown.value === 'import' ? home : shown.value;

	if ( view === 'bundle' ) {
		return all.filter( ( record ) => record === bundleRecord.value );
	}

	return view === 'overview' ? all : [];
}

const bundleRecord = computed( () => ( records.value ?? [] ).find(
	( record ) => props.bundle !== null && sameBundleName( record.name, props.bundle )
) ?? null );

function loadBundleItems( record: InstallRecord ): Promise<DataModelItem[]> {
	return readOwnedItems( record, reader.value );
}

function loadUnownedItems(): Promise<DataModelItem[]> {
	return readUnownedItems( records.value ?? [], reader.value );
}

function openInstall( record: InstallRecord | null, readFromSource: boolean ): void {
	updating.value = record;
	fromSource.value = readFromSource;
	entry.value = null;
	show( 'import' );
}

function openEntry( chosen: CatalogEntry, atOnce: boolean ): void {
	updating.value = null;
	fromSource.value = false;
	entry.value = chosen;
	installAtOnce.value = atOnce;
	show( 'import' );
}

function onInstallClosed( installed: boolean ): void {
	show( home );

	if ( installed ) {
		loadRecords();
	}
}

// A wiki without a data model.
const wikiIsEmpty = computed( () => records.value?.length === 0 && !setupConfig().wikiHasSchemas );

// The setup installs from the wiki's catalogs, which only users who may install bundles are told of.
const offersSetup = computed( () => canInstall.value && wikiIsEmpty.value && catalogUrls.length > 0 );
const offersBrowse = computed( () => canInstall.value && catalogUrls.length > 0 );
// The tabs show in place of the list once it is read.
const showsTabs = computed( () => offersBrowse.value && records.value !== null && loadError.value === null && !wikiIsEmpty.value );
// On a wiki without a data model and no setup to offer, installing is the way to start.
const leadsWithInstall = computed( () => wikiIsEmpty.value && !offersSetup.value );

watch( tab, async ( shownTab ) => {
	if ( shownTab === 'browse' && catalogs.value === null ) {
		catalogs.value = await readCatalogs( catalogUrls );
	}
} );

async function show( part: Part ): Promise<void> {
	shown.value = part;
	await nextTick();
	root.value?.scrollIntoView?.( { block: 'start' } );
}

onMounted( async () => {
	if ( home === 'export' ) {
		return;
	}

	loadRecords();

	try {
		canInstall.value = await permissionHints.canInstallModelBundles();
	} catch ( _error ) {
		canInstall.value = false;
	}

	if ( props.view === 'setup' && canInstall.value && catalogUrls.length > 0 ) {
		show( 'setup' );
	}

	checkSources();
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-data-model {
	&__toolbar {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: @spacing-50;
		margin-bottom: @spacing-50;
	}

	// On the tab row, at its end. Codex tabs have no place for actions of their own.
	@media screen and ( min-width: @min-width-breakpoint-tablet ) {
		&__overview--tabbed {
			position: relative;
		}

		&__overview--tabbed &__toolbar {
			position: absolute;
			top: -@spacing-25;
			inset-inline-end: 0;
			z-index: 1;
		}
	}

	.cdx-tab {
		padding-top: @spacing-100;
	}
}
</style>
