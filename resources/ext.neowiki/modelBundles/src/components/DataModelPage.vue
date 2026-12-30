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

		<BundleUninstaller
			v-else-if="shown === 'uninstall' && uninstalling !== null"
			:record="uninstalling"
			@close="onUninstallClosed"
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
				:can-uninstall="canUninstall"
				:load-items="loadBundleItems"
				@update="openInstall( bundleRecord, $event )"
				@uninstall="openUninstall( bundleRecord )"
			/>
		</template>

		<div
			v-else
			class="ext-neowiki-data-model__overview"
			:class="{ 'ext-neowiki-data-model__overview--tabbed': showsTabs }"
		>
			<div class="ext-neowiki-data-model__toolbar">
				<CdxButton
					v-if="toolbarOffersInstall"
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

			<DataModelEmptyState
				v-else-if="wikiIsEmpty"
				:title="$i18n( 'neowiki-bundle-setup-empty-state' ).text()"
				:description="wikiIsEmptyDescription"
			>
				<a
					v-if="offersBrowse"
					class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--action-progressive cdx-button--weight-primary"
					:href="setupUrl"
				>
					{{ $i18n( 'neowiki-bundle-setup-title' ).text() }}
				</a>
				<CdxButton
					v-else-if="canInstall"
					action="progressive"
					weight="primary"
					@click="openInstall( null, false )"
				>
					<CdxIcon :icon="cdxIconUpload" />
					{{ $i18n( 'neowiki-bundle-install-button' ).text() }}
				</CdxButton>
			</DataModelEmptyState>

			<CdxProgressBar
				v-else-if="records === null"
				:inline="true"
			/>

			<CdxTabs
				v-else-if="showsTabs"
				ref="tabs"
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
						:can-uninstall="canUninstall"
						:load-unowned="loadUnownedItems"
						@update="openInstall"
						@uninstall="openUninstall"
					>
						<template #empty-action>
							<CdxButton
								action="progressive"
								weight="primary"
								@click="openBrowse"
							>
								{{ $i18n( 'neowiki-bundle-browse-button' ).text() }}
							</CdxButton>
						</template>
					</InstalledBundles>
				</CdxTab>
				<CdxTab
					name="browse"
					:label="$i18n( 'neowiki-bundle-tab-browse' ).text()"
				>
					<CdxProgressBar
						v-if="readingCatalogs"
						:inline="true"
					/>
					<template v-if="catalogs !== null">
						<UnreadCatalogs
							v-if="catalogs.unreadable.length > 0"
							:unreadable="catalogs.unreadable"
							@retry="retryCatalogs"
						/>
						<DataModelEmptyState
							v-else-if="catalogs.entries.length === 0"
							:title="$i18n( 'neowiki-bundle-catalog-empty' ).text()"
							:description="$i18n(
								'neowiki-bundle-catalog-empty-description',
								$i18n( 'neowiki-bundle-install-button' ).text()
							).text()"
						/>
						<CatalogEntries
							v-if="catalogs.entries.length > 0"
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
				:can-uninstall="canUninstall"
				:load-unowned="loadUnownedItems"
				@update="openInstall"
				@uninstall="openUninstall"
			>
				<template #empty-action>
					<CdxButton
						v-if="canInstall"
						action="progressive"
						weight="primary"
						@click="openInstall( null, false )"
					>
						<CdxIcon :icon="cdxIconUpload" />
						{{ $i18n( 'neowiki-bundle-install-button' ).text() }}
					</CdxButton>
				</template>
			</InstalledBundles>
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
import CatalogEntries from './CatalogEntries.vue';
import InstalledBundles from './InstalledBundles.vue';
import BundleInstaller from './BundleInstaller.vue';
import BundleUninstaller from './BundleUninstaller.vue';
import BundleExporter from './BundleExporter.vue';
import DataModelEmptyState from './DataModelEmptyState.vue';
import DataModelSetup from './DataModelSetup.vue';
import UnreadCatalogs from './UnreadCatalogs.vue';
import { setupConfig } from '../presentation/setupConfig.ts';
import { sameBundleName } from '../application/bundleName.ts';
import type { CatalogEntry } from '../application/Catalog.ts';
import { useCatalogs } from '../composables/useCatalogs.ts';
import { availableVersionsOf } from '../persistence/sourceVersion.ts';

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
const tabs = ref<InstanceType<typeof CdxTabs> | null>( null );
type Part = 'overview' | 'import' | 'uninstall' | 'export' | 'setup' | 'bundle';

// Where the page opens, and returns to from an install.
const home: Part = props.view === 'bundle' || props.view === 'export' ? props.view : 'overview';
const shown = ref<Part>( home );
const records = shallowRef<InstallRecord[] | null>( null );
const loadError = ref<string | null>( null );
const canInstall = ref( false );
const canUninstall = ref( false );
const uninstalling = shallowRef<InstallRecord | null>( null );
const updating = shallowRef<InstallRecord | null>( null );
const fromSource = ref( false );
const entry = shallowRef<CatalogEntry | null>( null );
const installAtOnce = ref( false );
const tab = ref<'installed' | 'browse'>( 'installed' );
// By the name of an installed bundle: the other version at the URL it was installed from.
const availableVersions = shallowRef<ReadonlyMap<string, string>>( new Map() );
// Numbers the checks, so that one answered after a later one cannot replace what that found.
let sourceCheck = 0;
// A new reader for each load, so that what an install changed is read anew.
const reader = shallowRef( new CurrentStateReader( repository ) );
const setupUrl = mw.util.getUrl( 'Special:DataModel/setup' );
const exportUrl = mw.util.getUrl( 'Special:DataModel/export' );
const catalogUrls = ( mw.config.get( 'wgNeoWikiModelBundleCatalogs' ) ?? [] ) as string[];
const { catalogs, readingCatalogs, loadCatalogs } = useCatalogs( catalogUrls );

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
 * Reads, for a user who may install, the source of each bundle the page's view offers to update, for another version.
 */
async function checkSources(): Promise<void> {
	if ( !canInstall.value || records.value === null ) {
		return;
	}

	const check = ++sourceCheck;
	const versions = await availableVersionsOf( updatesOffered( records.value ) );

	if ( check === sourceCheck ) {
		availableVersions.value = versions;
	}
}

function updatesOffered( all: InstallRecord[] ): InstallRecord[] {
	// The install view returns to the view the page opened on.
	const view = shown.value === 'import' ? home : shown.value;

	if ( view === 'bundle' ) {
		return bundleRecord.value === null ? [] : [ bundleRecord.value ];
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

function openUninstall( record: InstallRecord ): void {
	uninstalling.value = record;
	show( 'uninstall' );
}

function onUninstallClosed( uninstalled: boolean ): void {
	// The bundle's page would show a bundle that is gone.
	if ( uninstalled && home === 'bundle' ) {
		window.location.href = mw.util.getUrl( 'Special:DataModel' );
		return;
	}

	onInstallClosed( uninstalled );
}

// A wiki without a data model.
const wikiIsEmpty = computed( () => records.value?.length === 0 && !setupConfig().wikiHasSchemas );

// Browse and the setup install from the wiki's catalogs, which only users who may install bundles are told of.
const offersBrowse = computed( () => canInstall.value && catalogUrls.length > 0 );
const showsTabs = computed(
	() => offersBrowse.value && records.value !== null && loadError.value === null && !wikiIsEmpty.value
);
// Without a catalog, only once a bundle is installed: before that, the button is in the empty state.
const toolbarOffersInstall = computed(
	() => canInstall.value && ( offersBrowse.value || ( records.value ?? [] ).length > 0 )
);
const wikiIsEmptyDescription = computed( (): string | null => {
	if ( offersBrowse.value ) {
		return mw.msg( 'neowiki-bundle-setup-card-description' );
	}

	return canInstall.value ? mw.msg( 'neowiki-bundle-none-installed-description' ) : null;
} );

watch( tab, ( shownTab ) => {
	if ( shownTab === 'browse' && catalogs.value === null ) {
		loadCatalogs();
	}
} );

function retryCatalogs(): void {
	openBrowse();
	loadCatalogs();
}

// Puts the focus on the tab, as the button that leads here goes.
function openBrowse(): void {
	tabs.value?.select( 'browse', true );
}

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
		canUninstall.value = await permissionHints.canUninstallModelBundles();
	} catch ( _error ) {
		canInstall.value = false;
	}

	if ( props.view === 'setup' && offersBrowse.value ) {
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
