<template>
	<EditorPanes
		ref="panes"
		class="ext-neowiki-layout-editor"
		:start-pane="{ ...SETTINGS_PANE_SIZE, resizeLabel: $i18n( 'neowiki-layout-editor-resize' ).text() }"
		:stacks-below-desktop="true"
	>
		<template #start>
			<div class="ext-neowiki-layout-editor__settings">
				<Transition
					name="ext-neowiki-layout-editor-property"
					@before-leave="makeInert"
					@after-leave="scrollToFocus"
				>
					<DisplayRuleEditor
						v-if="openedDefinition !== undefined"
						ref="displayRuleEditor"
						:property="openedDefinition"
						:display-attributes="openedDisplayAttributes"
						@update:display-attributes="onDisplayAttributesChanged"
						@back="closeDisplayAttributes"
					/>
				</Transition>
				<Transition
					name="ext-neowiki-layout-editor-overview"
					@before-leave="makeInert"
					@after-leave="settleOverview"
					@leave-cancelled="makeLive"
				>
					<div v-show="openedDefinition === undefined">
						<ViewTypeFields
							class="ext-neowiki-layout-editor__view-type"
							:view-type="viewType"
							:view-types="viewTypes"
							:module="luaModule"
							:module-error="moduleError"
							@update:view-type="onViewTypeSelected"
							@update:module="onModuleInput"
							@update:module-found="luaModuleFound = $event"
						/>

						<div class="ext-neowiki-layout-editor__description">
							<CdxField :optional="true">
								<template #label>
									{{ $i18n( 'neowiki-layout-editor-description' ).text() }}
								</template>
								<CdxTextArea
									:model-value="description"
									:placeholder="$i18n( 'neowiki-layout-editor-description-placeholder' ).text()"
									rows="3"
									@update:model-value="onDescriptionChanged"
								/>
							</CdxField>
						</div>

						<div class="ext-neowiki-layout-editor__display-rules">
							<CdxMessage
								v-if="schemaFetchFailed"
								type="error"
								:inline="true"
							>
								{{ $i18n( 'neowiki-layout-editor-schema-fetch-error' ).text() }}
							</CdxMessage>
							<DisplayRuleList
								v-else
								ref="displayRuleList"
								:schema-properties="schemaProperties"
								:display-rules="currentDisplayRules"
								:properties-targeting-dependent-subjects="targetingDependentSubjects"
								:preview="previewMarks"
								:properties-with-display-attributes="propertiesWithDisplayAttributes"
								:unsaved-properties="unsavedProperties"
								@update:display-rules="onDisplayRulesChanged"
								@hover="hoveredProperty = $event"
								@select="onSelectedInList"
								@open="openDisplayAttributes"
								@reordering="draggedOrder = $event"
							/>
						</div>
					</div>
				</Transition>
			</div>
		</template>

		<LayoutPreview
			:layout="previewedLayout"
			:shows-view="showsView"
			:hovered-property="draggedOrder?.property ?? hoveredProperty"
			:selected-property="selectedProperty"
			@hover="hoveredProperty = $event"
			@select="onSelectedInPreview"
		/>
	</EditorPanes>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import type { ComponentPublicInstance } from 'vue';
import { Layout, type DisplayRule } from '@/domain/Layout.ts';
import type { PropertyDefinition, PropertyName } from '@/domain/PropertyDefinition.ts';
import { CdxField, CdxMessage, CdxTextArea } from '@wikimedia/codex';
import EditorPanes, { type StartPaneOptions } from '@/components/common/EditorPanes.vue';
import DisplayRuleList, { type DisplayRuleListExposes, type DraggedOrder, type PreviewMarks } from './DisplayRuleList.vue';
import LayoutPreview from './LayoutPreview.vue';
import ViewTypeFields from './ViewTypeFields.vue';
import DisplayRuleEditor, { type DisplayRuleEditorExposes } from './DisplayRuleEditor.vue';
import { attributesAfterPatch, rulesInEffect as rulesInEffectFor, rulesAfterSettingDisplayAttributes } from './displayRuleEditing.ts';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { propertiesTargetingDependentSubjects } from '@/domain/propertyTypes/Relation.ts';
import { subjectsAreDependentIn } from '@/application/SchemaLookup.ts';
import { useSchemaStore } from '@/stores/SchemaStore.ts';
import { useEscapeLayer } from '@/composables/useEscapeLayer.ts';
import { LUA_VIEW_TYPE, lacksLuaModule, luaModuleOf, selectableViewTypes, settingsWithLuaModule } from '@/presentation/viewTypeChoices.ts';
import type { SaveBlocker } from '@/components/common/SaveBlocker.ts';

// The preview takes the rest of the dialog, which is as wide as Views of any View Type need.
const SETTINGS_PANE_SIZE: Omit<StartPaneOptions, 'resizeLabel'> = {
	defaultSize: 440,
	minSize: 320,
	minOtherSize: 360,
	storageKey: 'neowiki-layout-editor-pane-size'
};

const props = defineProps<{
	initialLayout: Layout;
}>();

const emit = defineEmits<{
	change: [];
}>();

const displayRuleList = ref<DisplayRuleListExposes | null>( null );
const displayRuleEditor = ref<DisplayRuleEditorExposes | null>( null );

const componentRegistry = NeoWikiServices.getComponentRegistry();
const viewTypeRegistry = NeoWikiServices.getViewTypeRegistry();

const schemaRepo = NeoWikiServices.getSchemaRepository();
const schemaStore = useSchemaStore();

const description = ref( props.initialLayout.getDescription() );
const viewType = ref( props.initialLayout.getType() );
const luaModule = ref( luaModuleOf( props.initialLayout.getSettings() ) );
const currentDisplayRules = shallowRef<DisplayRule[]>( [ ...props.initialLayout.getDisplayRules() ] );
const schemaProperties = shallowRef<PropertyDefinition[]>( [] );
const targetingDependentSubjects = shallowRef<PropertyName[]>( [] );
const schemaFetchFailed = ref( false );

const openedProperty = ref<string | null>( null );

async function fetchSchemaProperties( schemaName: string ): Promise<void> {
	schemaFetchFailed.value = false;
	try {
		const [ schema, summaries ] = await Promise.all( [
			schemaRepo.getSchema( schemaName ),
			schemaStore.fetchAllSchemaSummaries()
		] );
		schemaProperties.value = [ ...schema.getPropertyDefinitions() ];
		targetingDependentSubjects.value = propertiesTargetingDependentSubjects( schema, subjectsAreDependentIn( summaries ) )
			.map( ( property ) => property.name );
	} catch ( error ) {
		console.error( 'Failed to fetch schema:', error );
		schemaFetchFailed.value = true;
	}
}

watch( () => props.initialLayout, ( layout ) => {
	openedProperty.value = null;
	description.value = layout.getDescription();
	viewType.value = layout.getType();
	luaModule.value = luaModuleOf( layout.getSettings() );
	currentDisplayRules.value = [ ...layout.getDisplayRules() ];
	fetchSchemaProperties( layout.getSchema() );
}, { immediate: true } );

function onDescriptionChanged( value: string ): void {
	description.value = value;
	emit( 'change' );
}

function onDisplayRulesChanged( rules: DisplayRule[] ): void {
	currentDisplayRules.value = rules;
	emit( 'change' );
}

const viewTypes = computed( (): string[] => selectableViewTypes( viewTypeRegistry, props.initialLayout.getType() ) );

const moduleError = computed( (): string => lacksLuaModule( viewType.value, luaModule.value ) ?
	mw.msg( 'neowiki-layout-lua-module-required' ) :
	'' );

const saveBlocker = (): SaveBlocker | null => moduleError.value === '' ? null : { message: moduleError.value };

function onViewTypeSelected( selected: string ): void {
	viewType.value = selected;
	emit( 'change' );
}

function onModuleInput( module: string ): void {
	luaModule.value = module;
	emit( 'change' );
}

const settings = computed( (): Record<string, unknown> => settingsWithLuaModule(
	viewType.value,
	luaModule.value,
	props.initialLayout.getSettings()
) );

function layoutWith( rules: DisplayRule[] ): Layout {
	return new Layout(
		props.initialLayout.getName(),
		props.initialLayout.getSchema(),
		viewType.value,
		description.value,
		rules,
		settings.value
	);
}

const currentLayout = computed( (): Layout => layoutWith( currentDisplayRules.value ) );

// While a row is dragged, the preview shows the order dropping it there would give, before the drop commits it.
const draggedOrder = shallowRef<DraggedOrder | null>( null );

const luaModuleFound = ref( false );

// A Lua View is rendered only through a module the lookup found, not for each name typed on the way to one.
const showsView = computed( (): boolean => viewType.value !== LUA_VIEW_TYPE || luaModuleFound.value );

const previewedLayout = computed( (): Layout =>
	draggedOrder.value === null ? currentLayout.value : layoutWith( draggedOrder.value.rules ) );

const hoveredProperty = ref<string | null>( null );
const selectedProperty = ref<string | null>( null );

const previewMarks = computed( (): PreviewMarks => ( {
	hoveredProperty: hoveredProperty.value,
	selectedProperty: selectedProperty.value
} ) );

function onSelectedInList( name: string ): void {
	selectedProperty.value = selectedProperty.value === name ? null : name;
}

async function onSelectedInPreview( name: string ): Promise<void> {
	if ( propertiesWithDisplayAttributes.value.includes( name ) ) {
		await openDisplayAttributes( name );
		return;
	}

	selectedProperty.value = name;
	await showAndFocus( null, ( options ) => displayRuleList.value?.focusProperty( name, options ) );
}

const rulesInEffect = computed( (): DisplayRule[] =>
	rulesInEffectFor( schemaProperties.value, currentDisplayRules.value, targetingDependentSubjects.value ) );

// The list opens them for shown properties alone, and the preview shows no other.
const propertiesWithDisplayAttributes = computed( (): string[] => schemaProperties.value
	.filter( ( property ) => componentRegistry.getDisplayAttributesEditor( property.type ) !== undefined )
	.map( ( property ) => property.name.toString() ) );

const savedRules = computed( (): DisplayRule[] =>
	rulesInEffectFor( schemaProperties.value, props.initialLayout.getDisplayRules(), targetingDependentSubjects.value ) );

function attributesIn( rules: DisplayRule[], name: string ): Record<string, unknown> {
	return rules.find( ( rule ) => rule.property.toString() === name )?.displayAttributes ?? {};
}

const unsavedProperties = computed( (): string[] => rulesInEffect.value
	.map( ( rule ) => rule.property.toString() )
	.filter( ( name ) => !sameAttributes( attributesIn( rulesInEffect.value, name ), attributesIn( savedRules.value, name ) ) ) );

const openedDefinition = computed( (): PropertyDefinition | undefined =>
	schemaProperties.value.find( ( property ) => property.name.toString() === openedProperty.value ) );

const openedDisplayAttributes = computed( (): Record<string, unknown> => attributesIn( rulesInEffect.value, openedProperty.value! ) );

// While a property's settings show, Escape in them or in the preview goes back to the properties.
const panes = ref<ComponentPublicInstance | null>( null );
useEscapeLayer( computed( () => panes.value?.$el ?? null ), () => openedProperty.value !== null, closeDisplayAttributes );

async function openDisplayAttributes( name: string ): Promise<void> {
	selectedProperty.value = name;
	hoveredProperty.value = null;
	await showAndFocus( name, ( options ) => displayRuleEditor.value?.focusFirstField( options ) );
}

async function closeDisplayAttributes(): Promise<void> {
	const name = openedProperty.value!;

	selectedProperty.value = null;
	await showAndFocus( null, ( options ) => displayRuleList.value?.focusProperty( name, options ) );
}

// Where the overview and a property's settings switch, the focus moves at once, so typing lands in place, but scrolling
// to it waits until the view going has left, which would jump with it.
async function showAndFocus( property: string | null, focus: ( options: { preventScroll: boolean } ) => void ): Promise<void> {
	const switchesViews = ( property === null ) !== ( openedProperty.value === null );

	openedProperty.value = property;
	await nextTick();
	focus( { preventScroll: switchesViews } );
}

function scrollToFocus(): void {
	( document.activeElement as HTMLElement | null )?.scrollIntoView( { block: 'nearest' } );
}

// The view leaving could take the focus while it fades out, and lose it once it is gone.
function makeInert( view: Element ): void {
	view.setAttribute( 'inert', '' );
}

function makeLive( view: Element ): void {
	view.removeAttribute( 'inert' );
}

// The overview stays in the document, hidden, for the way back.
function settleOverview( view: Element ): void {
	makeLive( view );
	scrollToFocus();
}

// An edit that sets nothing new changes nothing to save: written out, it would also turn a Layout without Display
// Rules into rules, which show no property added to the Schema later.
function onDisplayAttributesChanged( patch: Record<string, unknown> ): void {
	const displayAttributes = attributesAfterPatch( openedDisplayAttributes.value, patch );

	if ( sameAttributes( displayAttributes, openedDisplayAttributes.value ) ) {
		return;
	}

	onDisplayRulesChanged( rulesAfterSettingDisplayAttributes( rulesInEffect.value, openedProperty.value!, displayAttributes ) );
}

function sameAttributes( some: Record<string, unknown>, others: Record<string, unknown> ): boolean {
	const names = Object.keys( some );

	return names.length === Object.keys( others ).length && names.every( ( name ) => some[ name ] === others[ name ] );
}

export interface LayoutEditorExposes {
	getLayout: () => Layout;
	saveBlocker: () => SaveBlocker | null;
}

defineExpose( {
	getLayout: (): Layout => currentLayout.value,
	saveBlocker
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-layout-editor {
	&__settings {
		// One cell for the overview and a property's settings, so the one going and the one coming take the same place.
		display: grid;
		grid-template-columns: minmax( 0, 1fr );
		padding: @spacing-50 @spacing-100 @spacing-100;

		> * {
			grid-area: 1 / 1;
		}

		@media ( min-width: @min-width-breakpoint-desktop ) {
			padding: @spacing-50 @spacing-150 @spacing-100;
		}
	}

	&__description {
		margin-block-end: @spacing-100;
	}

	&__view-type {
		margin-block-end: @spacing-100;
	}

	&__display-rules {
		border-block-start: @border-subtle;
		padding-block-start: @spacing-100;

		.ext-neowiki-display-rule-list {
			.ext-neowiki-edge-to-edge-in-dialog();
		}
	}
}

// The one going fades out before the one coming fades in, so the two never show at once. A property's settings come
// from the end side, as a page you drill into.
.ext-neowiki-layout-editor-overview,
.ext-neowiki-layout-editor-property {
	&-leave-active {
		transition: opacity @transition-duration-base @transition-timing-function-user, transform @transition-duration-base @transition-timing-function-user;
		pointer-events: none;
	}

	&-enter-active {
		transition: opacity ( @transition-duration-medium - @transition-duration-base ) @transition-timing-function-user @transition-duration-base, transform @transition-duration-medium @transition-timing-function-user;
	}

	&-leave-active,
	&-enter-active {
		@media ( prefers-reduced-motion: reduce ) {
			transition: none;
		}
	}
}

.ext-neowiki-layout-editor-overview-enter-from,
.ext-neowiki-layout-editor-overview-leave-to {
	opacity: 0;
	transform: translateX( -@spacing-150 );
}

.ext-neowiki-layout-editor-property-enter-from,
.ext-neowiki-layout-editor-property-leave-to {
	opacity: 0;
	transform: translateX( @spacing-150 );
}
</style>
