<template>
	<div class="ext-neowiki-catalog-entries">
		<CdxSearchInput
			v-model="query"
			class="ext-neowiki-catalog-entries__find"
			:aria-label="$i18n( 'neowiki-bundle-find' ).text()"
			:placeholder="$i18n( 'neowiki-bundle-find' ).text()"
		/>

		<p v-if="groups.length === 0 && query.trim() !== ''">
			{{ $i18n( 'neowiki-bundle-find-none' ).text() }}
		</p>

		<section
			v-for="group in groups"
			:key="group.kind"
			class="ext-neowiki-catalog-entries__group"
		>
			<h3 class="ext-neowiki-catalog-entries__heading">
				{{ $i18n( group.heading ).text() }}
			</h3>
			<ul class="ext-neowiki-catalog-entries__list">
				<li
					v-for="entry in group.entries"
					:key="entry.name"
					class="ext-neowiki-catalog-entries__entry"
				>
					<div class="ext-neowiki-catalog-entries__text">
						<a
							v-if="recordOf( entry ) !== null"
							class="ext-neowiki-catalog-entries__name"
							:href="bundlePageUrl( ( recordOf( entry ) as InstallRecord ).name )"
						>{{ entry.name }}</a>
						<button
							v-else
							type="button"
							class="ext-neowiki-catalog-entries__name ext-neowiki-catalog-entries__preview"
							@click="emit( 'preview', entry )"
						>
							{{ entry.name }}
						</button>
						<p
							v-if="entry.description !== ''"
							class="ext-neowiki-catalog-entries__description"
						>
							{{ entry.description }}
						</p>
						<p
							v-if="alsoInstalledText( entry ) !== null"
							class="ext-neowiki-catalog-entries__requires"
						>
							{{ alsoInstalledText( entry ) }}
						</p>
					</div>
					<div class="ext-neowiki-catalog-entries__action">
						<template v-if="recordOf( entry ) !== null">
							<CdxButton
								v-if="availableVersions.has( ( recordOf( entry ) as InstallRecord ).name )"
								action="progressive"
								@click="emit( 'update', recordOf( entry ) as InstallRecord )"
							>
								{{ $i18n( 'neowiki-bundle-update-from-source' ).text() }}
							</CdxButton>
							<span
								v-else
								class="ext-neowiki-catalog-entries__installed"
							>{{ $i18n( 'neowiki-bundle-catalog-installed' ).text() }}</span>
						</template>
						<CdxButton
							v-else
							:aria-label="$i18n( 'neowiki-bundle-catalog-install', entry.name ).text()"
							@click="emit( 'install', entry )"
						>
							<CdxIcon :icon="cdxIconDownload" />
							{{ $i18n( 'neowiki-bundle-install-button' ).text() }}
						</CdxButton>
					</div>
				</li>
			</ul>
		</section>
	</div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { CdxButton, CdxIcon, CdxSearchInput } from '@wikimedia/codex';
import { cdxIconDownload } from '@wikimedia/codex-icons';
import { type CatalogEntry, installOrder } from '../application/Catalog.ts';
import type { InstallRecord } from '../application/InstallRecord.ts';
import { sameBundleName } from '../application/bundleName.ts';
import { bundlePageUrl } from '../presentation/bundlePages.ts';

const props = defineProps<{
	entries: readonly CatalogEntry[];
	records: readonly InstallRecord[];
	/** By the name of an installed bundle: the other version at the URL it was installed from. */
	availableVersions: ReadonlyMap<string, string>;
}>();

const emit = defineEmits<{
	/** Installs the entry, with what it requires, without a review unless something asks for one. */
	install: [ entry: CatalogEntry ];
	/** Shows what installing the entry would do. */
	preview: [ entry: CatalogEntry ];
	update: [ record: InstallRecord ];
}>();

const query = ref( '' );

const found = computed( () => {
	const words = query.value.trim().toLocaleLowerCase();

	return words === '' ? props.entries : props.entries.filter(
		( entry ) => `${ entry.name } ${ entry.description }`.toLocaleLowerCase().includes( words )
	);
} );

const groups = computed( () => [
	{ kind: 'model', heading: 'neowiki-bundle-catalog-models' },
	{ kind: 'destination', heading: 'neowiki-bundle-catalog-destinations' }
].map( ( group ) => ( { ...group, entries: found.value.filter( ( entry ) => entry.kind === group.kind ) } ) )
	.filter( ( group ) => group.entries.length > 0 ) );

function recordOf( entry: CatalogEntry ): InstallRecord | null {
	return props.records.find( ( record ) => sameBundleName( record.name, entry.name ) ) ?? null;
}

/**
 * Names the bundles that installing the entry installs too: those it requires that the wiki lacks.
 */
function alsoInstalledText( entry: CatalogEntry ): string | null {
	const names = recordOf( entry ) === null ? requiredMissing( entry ) : [];
	return names.length === 0 ? null : mw.msg( 'neowiki-bundle-also-installs', mw.language.listToText( names ) );
}

function requiredMissing( entry: CatalogEntry ): string[] {
	try {
		return installOrder( [ entry ], props.entries, props.records.map( ( record ) => record.name ) )
			.filter( ( required ) => !sameBundleName( required.name, entry.name ) )
			.map( ( required ) => required.name );
	} catch ( _error ) {
		return [];
	}
}
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-catalog-entries {
	&__find {
		max-width: @size-4000;
		margin-bottom: @spacing-150;
	}

	&__group + &__group {
		margin-top: @spacing-150;
	}

	&__heading {
		margin: 0;
		font-size: @font-size-medium;
	}

	&__list {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	&__entry {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: @spacing-100;
		margin: 0;
		border-bottom: @border-subtle;
		padding: @spacing-100 0;
	}

	&__text {
		max-width: @size-4000;
	}

	&__name {
		font-weight: @font-weight-bold;
	}

	&__preview {
		border: 0;
		padding: 0;
		background: none;
		color: @color-progressive;
		font: inherit;
		font-weight: @font-weight-bold;
		cursor: pointer;

		&:hover {
			text-decoration: underline;
		}

		&:focus-visible {
			outline: @border-width-thick @border-style-base @outline-color-progressive--focus;
			outline-offset: @spacing-12;
		}
	}

	&__description,
	&__requires {
		margin: @spacing-25 0 0;
	}

	&__requires,
	&__installed {
		color: @color-subtle;
	}

	&__action {
		flex-shrink: 0;
	}
}
</style>
