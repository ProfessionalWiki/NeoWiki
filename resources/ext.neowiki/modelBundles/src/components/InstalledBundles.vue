<template>
	<div class="ext-neowiki-installed-bundles">
		<DataModelEmptyState
			v-if="records.length === 0"
			:title="$i18n( 'neowiki-bundle-none-installed' ).text()"
			:description="$i18n( 'neowiki-bundle-none-installed-description' ).text()"
		>
			<slot name="empty-action" />
		</DataModelEmptyState>

		<template v-if="updatable.length > 0">
			<h3 class="ext-neowiki-installed-bundles__heading">
				{{ $i18n( 'neowiki-bundle-updates-heading' ).text() }}
			</h3>
			<ul class="ext-neowiki-installed-bundles__list">
				<BundleRow
					v-for="record in updatable"
					:key="record.name"
					:record="record"
					:available-version="availableVersions.get( record.name ) ?? null"
					:can-install="canInstall"
					:can-uninstall="canUninstall"
					@update="emit( 'update', record, $event )"
					@uninstall="emit( 'uninstall', record )"
				/>
			</ul>
		</template>

		<template v-if="others.length > 0">
			<h3
				v-if="updatable.length > 0"
				class="ext-neowiki-installed-bundles__heading"
			>
				{{ $i18n( 'neowiki-bundle-installed-heading' ).text() }}
			</h3>
			<ul class="ext-neowiki-installed-bundles__list">
				<BundleRow
					v-for="record in others"
					:key="record.name"
					:record="record"
					:available-version="null"
					:can-install="canInstall"
					:can-uninstall="canUninstall"
					@update="emit( 'update', record, $event )"
					@uninstall="emit( 'uninstall', record )"
				/>
			</ul>
		</template>

		<template v-if="unowned === null || unowned.length > 0">
			<h3 class="ext-neowiki-installed-bundles__heading">
				{{ $i18n( 'neowiki-bundle-unowned-heading' ).text() }}
			</h3>
			<CdxMessage
				v-if="error !== null"
				type="error"
				:inline="true"
			>
				{{ error }}
			</CdxMessage>
			<CdxProgressBar
				v-else-if="unowned === null"
				:inline="true"
			/>
			<template v-else>
				<div class="ext-neowiki-installed-bundles__unowned-line">
					<span>{{ unownedText }}</span>
					<CdxButton
						action="progressive"
						weight="quiet"
						:aria-expanded="unownedShown"
						@click="unownedShown = !unownedShown"
					>
						{{ unownedShown ?
							$i18n( 'neowiki-bundle-unowned-hide' ).text() :
							$i18n( 'neowiki-bundle-unowned-show' ).text() }}
					</CdxButton>
				</div>
				<ItemList
					v-if="unownedShown"
					:rows="unownedRows"
					:heading-level="4"
					:chosen="null"
				/>
			</template>
		</template>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue';
import { CdxButton, CdxMessage, CdxProgressBar } from '@wikimedia/codex';
import type { InstallRecord } from '../application/InstallRecord.ts';
import type { DataModelItem } from '../application/bundleStatus.ts';
import BundleRow from './BundleRow.vue';
import DataModelEmptyState from './DataModelEmptyState.vue';
import ItemList from './ItemList.vue';
import { contentsRow } from '../presentation/itemRows.ts';

interface Props {
	records: readonly InstallRecord[];
	/** By the name of an installed bundle: the other version at the URL it was installed from. */
	availableVersions: ReadonlyMap<string, string>;
	canInstall: boolean;
	canUninstall: boolean;
	/** The Schemas, Layouts and Mappings that no bundle holds. */
	loadUnowned: () => Promise<DataModelItem[]>;
}

const props = defineProps<Props>();

const emit = defineEmits<{
	/** Whether to read the new version from the URL the bundle was installed from. */
	update: [ record: InstallRecord, fromSource: boolean ];
	uninstall: [ record: InstallRecord ];
}>();

const COUNT_MESSAGES = {
	schema: 'neowiki-bundle-count-schemas',
	layout: 'neowiki-bundle-count-layouts',
	mapping: 'neowiki-bundle-count-mappings'
} as const;

const unowned = shallowRef<DataModelItem[] | null>( null );
const unownedRows = computed( () => ( unowned.value ?? [] ).map( contentsRow ) );
const error = ref<string | null>( null );
const unownedShown = ref( false );

const updatable = computed( () => props.records.filter( ( record ) => props.availableVersions.has( record.name ) ) );
const others = computed( () => props.records.filter( ( record ) => !props.availableVersions.has( record.name ) ) );

// As "2 schemas and 1 layout belong to no model bundle".
const unownedText = computed( (): string => {
	const items = unowned.value ?? [];
	const counts = ( [ 'schema', 'layout', 'mapping' ] as const )
		.map( ( type ) => [ type, items.filter( ( item ) => item.type === type ).length ] as const )
		.filter( ( [ , count ] ) => count > 0 )
		// Messages used here:
		// * neowiki-bundle-count-schemas
		// * neowiki-bundle-count-layouts
		// * neowiki-bundle-count-mappings
		.map( ( [ type, count ] ) => mw.msg( COUNT_MESSAGES[ type ], mw.language.convertNumber( count ), count ) );

	return mw.msg( 'neowiki-bundle-unowned', mw.language.listToText( counts ), items.length );
} );

onMounted( async () => {
	try {
		unowned.value = await props.loadUnowned();
	} catch ( loadError ) {
		error.value = loadError instanceof Error ? loadError.message : String( loadError );
	}
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-installed-bundles {
	& &__heading {
		.ext-neowiki-interface-heading();
		margin-top: @spacing-150;
	}

	& &__heading:first-child {
		margin-top: @spacing-50;
	}

	&__list {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	&__unowned-line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: @spacing-50;
		padding: @spacing-50 0;
		color: @color-subtle;
	}
}
</style>
