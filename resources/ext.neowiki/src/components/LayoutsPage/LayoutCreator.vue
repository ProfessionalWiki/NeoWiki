<template>
	<div class="ext-neowiki-layout-creator">
		<CdxField
			:status="nameStatus"
			:messages="nameError ? { error: nameError } : {}"
		>
			<CdxTextInput
				ref="nameInputRef"
				v-model="layoutName"
				:placeholder="$i18n( 'neowiki-layout-creator-name-placeholder' ).text()"
				@input="onNameInput"
			/>
			<template #label>
				{{ $i18n( 'neowiki-layout-creator-name-field' ).text() }}
			</template>
		</CdxField>

		<CdxField>
			<SchemaPicker
				:selected="selectedSchema"
				@select="onSchemaSelected"
			/>
			<template #label>
				{{ $i18n( 'neowiki-layout-creator-schema-field' ).text() }}
			</template>
		</CdxField>

		<ViewTypeFields
			:view-type="selectedViewType"
			:view-types="viewTypes"
			:module="luaModule"
			:module-error="moduleError"
			@update:view-type="onViewTypeSelected"
			@update:module="onModuleInput"
		/>

		<div
			v-if="selectedSchema"
			class="ext-neowiki-layout-creator__display-rules"
		>
			<CdxMessage
				v-if="schemaFetchFailed"
				type="error"
				:inline="true"
			>
				{{ $i18n( 'neowiki-layout-editor-schema-fetch-error' ).text() }}
			</CdxMessage>
			<DisplayRuleList
				v-else
				:schema-properties="schemaProperties"
				:display-rules="currentDisplayRules"
				:properties-targeting-dependent-subjects="targetingDependentSubjects"
				@update:display-rules="onDisplayRulesChanged"
			/>
		</div>
	</div>
</template>

<script setup lang="ts">
import { ref, shallowRef } from 'vue';
import { CdxField, CdxMessage, CdxTextInput } from '@wikimedia/codex';
import type { ValidationStatusType } from '@wikimedia/codex';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { Layout, type DisplayRule } from '@/domain/Layout.ts';
import type { PropertyDefinition, PropertyName } from '@/domain/PropertyDefinition.ts';
import DisplayRuleList from '@/components/LayoutEditor/DisplayRuleList.vue';
import ViewTypeFields from '@/components/LayoutEditor/ViewTypeFields.vue';
import { lacksLuaModule, selectableViewTypes, settingsWithLuaModule } from '@/presentation/viewTypeChoices.ts';
import SchemaPicker from '@/components/common/SchemaPicker.vue';
import { propertiesTargetingDependentSubjects } from '@/domain/propertyTypes/Relation.ts';
import { subjectsAreDependentIn } from '@/application/SchemaLookup.ts';
import { useSchemaStore } from '@/stores/SchemaStore.ts';

const emit = defineEmits<{
	change: [];
}>();

const layoutRepo = NeoWikiServices.getLayoutRepository();
const schemaRepo = NeoWikiServices.getSchemaRepository();
const schemaStore = useSchemaStore();

const DEBOUNCE_DELAY = 300;
const DEFAULT_VIEW_TYPE = 'infobox';

const layoutName = ref( '' );
const nameError = ref( '' );
const nameStatus = ref<ValidationStatusType>( 'default' );
const nameInputRef = ref<InstanceType<typeof CdxTextInput> | null>( null );
const selectedSchema = ref<string | null>( null );
const selectedViewType = ref( DEFAULT_VIEW_TYPE );
const luaModule = ref( '' );
const moduleError = ref( '' );
const schemaProperties = shallowRef<PropertyDefinition[]>( [] );
const targetingDependentSubjects = shallowRef<PropertyName[]>( [] );
const schemaFetchFailed = ref( false );
const currentDisplayRules = shallowRef<DisplayRule[]>( [] );
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let requestSequence = 0;

const viewTypeRegistry = NeoWikiServices.getViewTypeRegistry();
const viewTypes = selectableViewTypes( viewTypeRegistry );

function onViewTypeSelected( viewType: string ): void {
	selectedViewType.value = viewType;
	emit( 'change' );
}

function onModuleInput( module: string ): void {
	luaModule.value = module;
	moduleError.value = '';
	emit( 'change' );
}

async function onSchemaSelected( schemaName: string ): Promise<void> {
	selectedSchema.value = schemaName;
	schemaProperties.value = [];
	targetingDependentSubjects.value = [];
	schemaFetchFailed.value = false;

	currentDisplayRules.value = [];
	emit( 'change' );

	try {
		const [ schema, summaries ] = await Promise.all( [
			schemaRepo.getSchema( schemaName ),
			schemaStore.fetchAllSchemaSummaries()
		] );

		// Answered after another Schema was picked, whose properties the list is for.
		if ( selectedSchema.value !== schemaName ) {
			return;
		}

		schemaProperties.value = [ ...schema.getPropertyDefinitions() ];
		targetingDependentSubjects.value = propertiesTargetingDependentSubjects( schema, subjectsAreDependentIn( summaries ) )
			.map( ( property ) => property.name );
	} catch ( error ) {
		if ( selectedSchema.value !== schemaName ) {
			return;
		}

		console.error( 'Failed to fetch schema:', error );
		schemaFetchFailed.value = true;
	}
}

function onDisplayRulesChanged( rules: DisplayRule[] ): void {
	currentDisplayRules.value = rules;
	emit( 'change' );
}

function onNameInput(): void {
	nameError.value = '';
	nameStatus.value = 'default';
	emit( 'change' );
	clearDebounceTimer();
	requestSequence++;

	const name = layoutName.value.trim();

	if ( !name ) {
		nameError.value = mw.msg( 'neowiki-layout-creator-name-required' );
		nameStatus.value = 'error';
		return;
	}

	const expectedSequence = requestSequence;
	debounceTimer = setTimeout( () => checkDuplicateName( name, expectedSequence ), DEBOUNCE_DELAY );
}

async function checkDuplicateName( name: string, expectedSequence: number ): Promise<void> {
	try {
		await layoutRepo.getLayout( name );

		if ( expectedSequence !== requestSequence ) {
			return;
		}

		nameError.value = mw.msg( 'neowiki-layout-creator-name-taken' );
		nameStatus.value = 'error';
	} catch {
		// Layout not found — name is available
	}
}

function clearDebounceTimer(): void {
	if ( debounceTimer !== null ) {
		clearTimeout( debounceTimer );
		debounceTimer = null;
	}
}

async function validate(): Promise<boolean> {
	clearDebounceTimer();
	requestSequence++;

	const name = layoutName.value.trim();

	if ( !name ) {
		nameError.value = mw.msg( 'neowiki-layout-creator-name-required' );
		nameStatus.value = 'error';
		return false;
	}

	try {
		await layoutRepo.getLayout( name );
		nameError.value = mw.msg( 'neowiki-layout-creator-name-taken' );
		nameStatus.value = 'error';
		return false;
	} catch {
		// Layout not found — name is available
	}

	if ( !selectedSchema.value ) {
		return false;
	}

	if ( lacksLuaModule( selectedViewType.value, luaModule.value ) ) {
		moduleError.value = mw.msg( 'neowiki-layout-lua-module-required' );
		return false;
	}

	return true;
}

function getLayout(): Layout | null {
	const name = layoutName.value.trim();

	if ( !name || !selectedSchema.value ) {
		return null;
	}

	const displayRules = [ ...currentDisplayRules.value ];
	const settings = settingsWithLuaModule( selectedViewType.value, luaModule.value, {} );
	return new Layout( name, selectedSchema.value, selectedViewType.value, '', displayRules, settings );
}

function reset(): void {
	clearDebounceTimer();
	requestSequence++;
	layoutName.value = '';
	nameError.value = '';
	nameStatus.value = 'default';
	selectedSchema.value = null;
	selectedViewType.value = DEFAULT_VIEW_TYPE;
	luaModule.value = '';
	moduleError.value = '';
	schemaProperties.value = [];
	targetingDependentSubjects.value = [];
	schemaFetchFailed.value = false;

	currentDisplayRules.value = [];
}

export interface LayoutCreatorExposes {
	validate: () => Promise<boolean>;
	getLayout: () => Layout | null;
	reset: () => void;
}

defineExpose( { validate, getLayout, reset } );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-layout-creator {
	display: flex;
	flex-direction: column;
	gap: @spacing-100;
	padding: @spacing-100;

	@media ( min-width: @min-width-breakpoint-desktop ) {
		padding: @spacing-150;
	}

	&__display-rules {
		border-block-start: @border-subtle;
		padding-block-start: @spacing-100;

		.ext-neowiki-display-rule-list {
			.ext-neowiki-edge-to-edge-in-dialog();
		}
	}
}
</style>
