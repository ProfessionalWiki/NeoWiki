<template>
	<div class="ext-neowiki-bundle-export">
		<CdxMessage
			v-if="error !== null"
			type="error"
		>
			{{ error }}
		</CdxMessage>

		<CdxField :is-fieldset="true">
			<template #label>
				{{ $i18n( 'neowiki-bundle-export-kind' ).text() }}
			</template>
			<div class="ext-neowiki-bundle-export__kinds">
				<div
					v-for="option in KINDS"
					:key="option.kind"
					class="ext-neowiki-bundle-export__kind"
					:class="{ 'ext-neowiki-bundle-export__kind--selected': kind === option.kind }"
				>
					<CdxRadio
						v-model="kind"
						:input-value="option.kind"
						name="ext-neowiki-bundle-export-kind"
						:disabled="exporting"
					>
						{{ $i18n( option.label ).text() }}
						<template #description>
							{{ $i18n( option.description ).text() }}
						</template>
					</CdxRadio>
				</div>
			</div>
		</CdxField>

		<template v-if="kind === 'bundle'">
			<div class="ext-neowiki-bundle-export__name">
				<CdxField
					:status="nameError ? 'error' : 'default'"
					:messages="nameError ? { error: $i18n( 'neowiki-bundle-name-unusable' ).text() } : {}"
				>
					<template #label>
						{{ $i18n( 'neowiki-bundle-name' ).text() }}
					</template>
					<CdxTextInput
						v-model="bundleName"
						:disabled="exporting"
					/>
				</CdxField>
				<CdxField>
					<template #label>
						{{ $i18n( 'neowiki-bundle-export-version' ).text() }}
					</template>
					<CdxTextInput
						v-model="version"
						:disabled="exporting"
					/>
				</CdxField>
			</div>
			<CdxField>
				<template #label>
					{{ $i18n( 'neowiki-bundle-export-description' ).text() }}
				</template>
				<CdxTextArea
					v-model="description"
					:disabled="exporting"
				/>
			</CdxField>
		</template>

		<p v-if="schemas === null">
			<CdxProgressBar :inline="true" />
		</p>

		<template v-else>
			<section class="ext-neowiki-bundle-export__section">
				<h3 class="ext-neowiki-bundle-export__heading">
					{{ $i18n( 'neowiki-bundle-type-schema' ).text() }}
				</h3>
				<div class="ext-neowiki-bundle-export__row">
					<CdxCheckbox
						:model-value="chosen.length === schemas.length && schemas.length > 0"
						:indeterminate="chosen.length > 0 && chosen.length < schemas.length"
						:inline="true"
						:disabled="exporting"
						@update:model-value="chosen = $event ? schemas.map( ( schema ) => schema.name ) : []"
					>
						<strong>{{ $i18n( 'neowiki-bundle-preview-all', schemas.length ).text() }}</strong>
					</CdxCheckbox>
				</div>
				<div>
					<div
						v-for="schema in schemas"
						:key="schema.name"
						class="ext-neowiki-bundle-export__row ext-neowiki-bundle-export__schema"
					>
						<CdxCheckbox
							v-model="chosen"
							:input-value="schema.name"
							:inline="true"
							:disabled="exporting"
						>
							{{ schema.name }}
						</CdxCheckbox>
						<template v-if="chosen.includes( schema.name )">
							<span
								v-if="schema.subjectsAreDependent"
								class="ext-neowiki-bundle-export__note"
							>
								{{ $i18n( 'neowiki-bundle-export-dependent-subjects' ).text() }}
							</span>
							<span
								v-else-if="subjectCountOf( schema.name ) === 0"
								class="ext-neowiki-bundle-export__note"
							>
								{{ $i18n( 'neowiki-bundle-export-no-subjects' ).text() }}
							</span>
							<CdxToggleSwitch
								v-else
								v-model="withSubjects"
								:input-value="schema.name"
								:disabled="exporting"
							>
								{{ subjectToggleLabel( schema.name ) }}
							</CdxToggleSwitch>
							<span
								v-if="addedSchemasNote( schema.name ) !== null"
								class="ext-neowiki-bundle-export__note"
							>
								{{ addedSchemasNote( schema.name ) }}
							</span>
						</template>
					</div>
				</div>
			</section>

			<section class="ext-neowiki-bundle-export__section">
				<h3 class="ext-neowiki-bundle-export__heading">
					{{ $i18n( 'neowiki-bundle-type-layout' ).text() }}
				</h3>
				<div class="ext-neowiki-bundle-export__row">
					<CdxCheckbox
						v-model="layouts"
						:inline="true"
						:disabled="exporting"
					>
						{{ $i18n( 'neowiki-bundle-export-layouts' ).text() }}
					</CdxCheckbox>
				</div>
			</section>

			<section
				v-if="mappingNames.length > 0"
				class="ext-neowiki-bundle-export__section"
			>
				<h3 class="ext-neowiki-bundle-export__heading">
					{{ $i18n( 'neowiki-bundle-type-mapping' ).text() }}
				</h3>
				<div
					v-for="name in mappingNames"
					:key="name"
					class="ext-neowiki-bundle-export__row"
				>
					<CdxCheckbox
						v-model="chosenMappings"
						:input-value="name"
						:inline="true"
						:disabled="exporting"
					>
						{{ name }}
					</CdxCheckbox>
				</div>
			</section>

			<p v-if="exporting">
				<CdxProgressBar :inline="true" />
			</p>
		</template>

		<div class="ext-neowiki-bundle-export__actions">
			<a
				class="cdx-button cdx-button--fake-button cdx-button--weight-quiet"
				:class="exporting ? 'cdx-button--fake-button--disabled' : 'cdx-button--fake-button--enabled'"
				:href="exporting ? undefined : dataModelUrl"
				:aria-disabled="exporting ? 'true' : undefined"
			>
				{{ $i18n( 'cancel' ).text() }}
			</a>
			<CdxButton
				action="progressive"
				weight="primary"
				:disabled="exporting || schemas === null || ( chosen.length === 0 && chosenMappings.length === 0 ) || !nameIsUsable"
				@click="exportFile"
			>
				<CdxIcon :icon="cdxIconDownload" />
				{{ $i18n( 'neowiki-bundle-export-button' ).text() }}
			</CdxButton>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
	CdxButton,
	CdxCheckbox,
	CdxField,
	CdxIcon,
	CdxMessage,
	CdxProgressBar,
	CdxRadio,
	CdxTextArea,
	CdxTextInput,
	CdxToggleSwitch
} from '@wikimedia/codex';
import { cdxIconDownload } from '@wikimedia/codex-icons';
import { ModelBundleServices } from '../ModelBundleServices.ts';
import { downloadFile } from '@/presentation/downloadFile';
import { useSubjectCounts } from '@/composables/useSubjectCounts';
import type { SchemaSummary } from '@/application/SchemaLookup';
import { dependentSchemasOf, exportBundle } from '../application/bundleExport.ts';
import { serializeBundleFile } from '../persistence/bundleFile.ts';
import { isUsableBundleName, normalizeBundleName } from '../application/bundleName.ts';

const KINDS = [
	{ kind: 'bundle', label: 'neowiki-bundle-export-kind-bundle', description: 'neowiki-bundle-export-kind-bundle-description' },
	{ kind: 'plain', label: 'neowiki-bundle-export-kind-plain', description: 'neowiki-bundle-export-kind-plain-description' }
] as const;

const repository = ModelBundleServices.getDataModelRepository();
const dataModelUrl = mw.util.getUrl( 'Special:DataModel' );
const { subjectCountOf, loadSubjectCounts } = useSubjectCounts();

const schemas = ref<SchemaSummary[] | null>( null );
const chosen = ref<string[]>( [] );
const withSubjects = ref<string[]>( [] );
const layouts = ref( true );
const mappingNames = ref<string[]>( [] );
const chosenMappings = ref<string[]>( [] );
const kind = ref<'bundle' | 'plain'>( 'bundle' );
const bundleName = ref( '' );
const version = ref( '' );
const description = ref( '' );
const exporting = ref( false );
const error = ref<string | null>( null );
// By Schema name, the dependent Schemas its Subjects bring, read once its Subjects are switched on.
const addedSchemas = ref<Record<string, string[]>>( {} );
const schemasRead = new Set<string>();

const nameIsUsable = computed( () => kind.value === 'plain' || isUsableBundleName( bundleName.value ) );
// Not before a name is typed.
const nameError = computed( () => bundleName.value.trim() !== '' && !nameIsUsable.value );

function subjectToggleLabel( schemaName: string ): string {
	const count = subjectCountOf( schemaName );

	return count === null ?
		mw.msg( 'neowiki-bundle-export-subjects' ) :
		mw.msg( 'neowiki-bundle-export-subjects-count', mw.language.convertNumber( count ), count );
}

watch( withSubjects, ( names ) => {
	names.filter( ( name ) => !schemasRead.has( name ) ).forEach( readAddedSchemas );
} );

async function readAddedSchemas( name: string ): Promise<void> {
	schemasRead.add( name );
	const dependent = new Set( ( schemas.value ?? [] ).filter( ( schema ) => schema.subjectsAreDependent ).map( ( schema ) => schema.name ) );

	try {
		addedSchemas.value = { ...addedSchemas.value, [ name ]: dependentSchemasOf( ( await repository.getSchema( name ) ).json, dependent ) };
	} catch ( _error ) {
		schemasRead.delete( name );
	}
}

/**
 * Names the dependent Schemas that including a Schema's Subjects adds to the export, unless they are chosen.
 */
function addedSchemasNote( name: string ): string | null {
	const added = ( addedSchemas.value[ name ] ?? [] ).filter( ( schema ) => !chosen.value.includes( schema ) );

	return withSubjects.value.includes( name ) && added.length > 0 ?
		mw.msg( 'neowiki-bundle-export-adds-schemas', mw.language.listToText( added ), added.length ) :
		null;
}

async function exportFile(): Promise<void> {
	exporting.value = true;
	error.value = null;

	try {
		const metadata = kind.value === 'plain' ? null : {
			name: normalizeBundleName( bundleName.value ),
			version: version.value.trim(),
			description: description.value.trim()
		};
		const bundle = await exportBundle( {
			schemas: ( schemas.value ?? [] )
				.filter( ( schema ) => chosen.value.includes( schema.name ) )
				.map( ( schema ) => ( {
					name: schema.name,
					withSubjects: withSubjects.value.includes( schema.name )
				} ) ),
			layouts: layouts.value,
			mappings: mappingNames.value.filter( ( name ) => chosenMappings.value.includes( name ) ),
			metadata
		}, repository );

		downloadFile( fileNameOf( metadata ), serializeBundleFile( bundle ), 'application/json' );
	} catch ( exportError ) {
		error.value = exportError instanceof Error ? exportError.message : String( exportError );
	} finally {
		exporting.value = false;
	}
}

function fileNameOf( metadata: { name: string; version: string } | null ): string {
	if ( metadata === null ) {
		return `${ mw.config.get( 'wgServerName' ) }-data-model.json`;
	}

	return `${ metadata.name }${ metadata.version === '' ? '' : `-${ metadata.version }` }.json`;
}

onMounted( async () => {
	loadSubjectCounts();

	try {
		const [ summaries, mappings ] = await Promise.all( [ repository.getSchemaSummaries(), repository.getMappingNames() ] );
		mappingNames.value = mappings.sort( ( a, b ) => a.localeCompare( b ) );
		chosenMappings.value = [ ...mappingNames.value ];
		schemas.value = summaries.sort( ( a, b ) => a.name.localeCompare( b.name ) );
		chosen.value = schemas.value.map( ( schema ) => schema.name );
	} catch ( loadError ) {
		error.value = loadError instanceof Error ? loadError.message : String( loadError );
	}
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-bundle-export {
	&__kinds {
		display: grid;
		grid-template-columns: repeat( auto-fit, minmax( @size-1600, 1fr ) );
		gap: @spacing-75;
	}

	&__kind {
		.ext-neowiki-control-card();
	}

	&__name {
		display: flex;
		flex-wrap: wrap;
		gap: @spacing-100;
		margin: @spacing-100 0;

		> .cdx-field {
			flex: 0 1 @size-2400;
			margin-top: 0;
		}

		> .cdx-field + .cdx-field {
			flex-basis: @size-800;
		}
	}

	&__section {
		margin-top: @spacing-150;
	}

	& &__heading {
		.ext-neowiki-interface-heading();
		margin-bottom: @spacing-50;
	}

	&__row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		column-gap: @spacing-200;
		min-height: @min-size-interactive-pointer;
		border-bottom: @border-subtle;
		padding: @spacing-35 0;
	}

	&__schema {
		.cdx-checkbox {
			min-width: @size-1600;
		}

		// Codex spaces stacked controls apart, which would lift the switch off its row's centre.
		.cdx-toggle-switch {
			margin-bottom: 0;
		}
	}

	&__note {
		color: @color-subtle;
	}

	&__actions {
		display: flex;
		justify-content: flex-end;
		gap: @spacing-50;
		margin-top: @spacing-150;
	}
}
</style>
