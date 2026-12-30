<template>
	<div
		ref="root"
		class="ext-neowiki-data-model-setup"
	>
		<SetupSteps
			v-if="step !== 'done'"
			:steps="barSteps"
			:current="step"
			:disabled="installer.running.value"
			@go="returnTo"
		/>

		<h2
			v-if="step !== 'done'"
			class="ext-neowiki-data-model-setup__title"
		>
			{{ $i18n( headings[ step ] ).text() }}
		</h2>

		<WikiSettingsEditor
			v-if="step === 'settings'"
			v-model="settings"
			@continue="next"
		>
			<template #actions>
				<a
					class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet"
					:href="dataModelUrl"
				>
					{{ $i18n( 'cancel' ).text() }}
				</a>
			</template>
		</WikiSettingsEditor>

		<template v-else>
			<CdxMessage
				v-if="error !== null || installer.error.value !== null"
				type="error"
			>
				{{ error ?? installer.error.value }}
			</CdxMessage>

			<CdxProgressBar
				v-if="catalogs === null || reading || installer.planning.value"
				:inline="true"
			/>

			<template v-else-if="step === 'model'">
				<CdxProgressBar
					v-if="readingCatalogs"
					:inline="true"
				/>
				<UnreadCatalogs
					v-if="catalogs.unreadable.length > 0"
					:unreadable="catalogs.unreadable"
					@retry="retryCatalogs"
				>
					<p v-if="catalogs.unreadable.length === catalogUrls.length">
						{{ $i18n( 'neowiki-bundle-setup-no-catalog-read' ).text() }}
					</p>
				</UnreadCatalogs>
				<div
					v-for="entry in models"
					:key="entry.name"
					class="ext-neowiki-data-model-setup__option"
					:class="{ 'ext-neowiki-data-model-setup__option--selected': modelName === entry.name }"
				>
					<CdxRadio
						v-model="modelName"
						:input-value="entry.name"
						name="ext-neowiki-data-model-setup-model"
					>
						{{ entry.name }}
						<template
							v-if="entry.description !== ''"
							#description
						>
							{{ entry.description }}
						</template>
					</CdxRadio>
					<CdxInfoChip
						v-if="isPreselected( entry )"
						class="ext-neowiki-data-model-setup__recommended"
					>
						{{ $i18n( 'neowiki-bundle-setup-recommended' ).text() }}
					</CdxInfoChip>
				</div>
				<div
					class="ext-neowiki-data-model-setup__option"
					:class="{ 'ext-neowiki-data-model-setup__option--selected': modelName === START_EMPTY }"
				>
					<CdxRadio
						v-model="modelName"
						:input-value="START_EMPTY"
						name="ext-neowiki-data-model-setup-model"
					>
						{{ $i18n( 'neowiki-bundle-setup-empty' ).text() }}
						<template #description>
							{{ $i18n( 'neowiki-bundle-setup-empty-description' ).text() }}
						</template>
					</CdxRadio>
				</div>
			</template>

			<template v-else-if="step === 'destinations'">
				<div
					v-for="entry in destinations"
					:key="entry.name"
					class="ext-neowiki-data-model-setup__option"
					:class="{ 'ext-neowiki-data-model-setup__option--selected': destinationNames.includes( entry.name ) }"
				>
					<CdxCheckbox
						v-model="destinationNames"
						:input-value="entry.name"
					>
						{{ entry.name }}
						<template
							v-if="entry.description !== ''"
							#description
						>
							{{ entry.description }}
						</template>
					</CdxCheckbox>
					<CdxInfoChip
						v-if="isPreselected( entry )"
						class="ext-neowiki-data-model-setup__recommended"
					>
						{{ $i18n( 'neowiki-bundle-setup-recommended' ).text() }}
					</CdxInfoChip>
				</div>
			</template>

			<template v-else-if="step === 'done'">
				<CdxMessage
					v-if="installedAll"
					type="success"
					class="ext-neowiki-data-model-setup__done"
				>
					<strong>{{ $i18n( 'neowiki-bundle-setup-done' ).text() }}</strong>
					{{ modelName === START_EMPTY || plans === null ?
						$i18n( 'neowiki-bundle-setup-nothing-installed' ).text() :
						$i18n( 'neowiki-bundle-setup-installed', bundleList( plans ), plans.length ).text() }}
				</CdxMessage>
				<template v-else-if="plans !== null && installer.outcomes.value !== null">
					<InstallResults
						v-for="( planned, index ) in plans"
						:key="planned.bundleName"
						:plan="planned"
						:outcome="installer.outcomes.value[ index ]"
					/>
				</template>
			</template>

			<template v-else-if="plans !== null">
				<ul class="ext-neowiki-data-model-setup__summary">
					<li
						v-for="planned in plans"
						:key="planned.bundleName"
						class="ext-neowiki-data-model-setup__row ext-neowiki-data-model-setup__planned"
					>
						<span>
							<span class="ext-neowiki-data-model-setup__planned-name">{{ planned.bundleName }}</span>
							<span
								v-if="requiredByText( requirers, planned.bundleName ) !== null"
								class="ext-neowiki-data-model-setup__required"
							>{{ requiredByText( requirers, planned.bundleName ) }}</span>
						</span>
						<button
							v-if="stepOf( planned ) !== null"
							type="button"
							class="ext-neowiki-data-model-setup__change"
							:aria-label="$i18n( 'neowiki-bundle-setup-change-label', planned.bundleName ).text()"
							:disabled="installer.running.value"
							@click="returnTo( stepOf( planned ) as BarStep )"
						>
							{{ $i18n( 'neowiki-bundle-setup-change' ).text() }}
						</button>
					</li>
					<li
						v-if="asksSettings"
						class="ext-neowiki-data-model-setup__row ext-neowiki-data-model-setup__settings"
					>
						<span>{{ settingsLine( settings ) }}</span>
						<button
							type="button"
							class="ext-neowiki-data-model-setup__change"
							:aria-label="$i18n( 'neowiki-bundle-setup-change-label', $i18n( 'neowiki-bundle-setup-settings' ).text() ).text()"
							:disabled="installer.running.value"
							@click="returnTo( 'settings' )"
						>
							{{ $i18n( 'neowiki-bundle-setup-change' ).text() }}
						</button>
					</li>
				</ul>

				<template v-if="showsItems">
					<div
						v-for="( planned, index ) in plans"
						:key="planned.bundleName"
						class="ext-neowiki-data-model-setup__items"
					>
						<h3 class="ext-neowiki-data-model-setup__bundle">
							{{ planned.bundleName }}
						</h3>
						<BundlePreview
							:model-value="installer.chosen.value[ index ]"
							:decided="installer.decided.value[ index ]"
							:plan="planned"
							:disabled="installer.running.value"
							:heading-level="4"
							@update:model-value="setChosen( index, $event )"
							@update:decided="setDecided( index, $event )"
						/>
					</div>
				</template>
				<button
					v-else
					type="button"
					class="ext-neowiki-data-model-setup__choose"
					@click="chooseItems"
				>
					{{ $i18n( 'neowiki-bundle-choose-items' ).text() }}
				</button>

				<p v-if="installer.running.value">
					<CdxProgressBar :inline="true" />
					{{ $i18n( 'neowiki-bundle-progress', installer.progress.value.done, installer.progress.value.total ).text() }}
				</p>
			</template>

			<div class="ext-neowiki-data-model-setup__actions">
				<template v-if="step === 'done'">
					<a
						class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--action-progressive cdx-button--weight-primary"
						:href="modelName === START_EMPTY ? schemasUrl : createSubjectUrl"
					>
						{{ modelName === START_EMPTY ?
							$i18n( 'neowiki-bundle-setup-create-schema' ).text() :
							$i18n( 'neowiki-bundle-setup-create-subject' ).text() }}
					</a>
					<a
						class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled"
						:href="dataModelUrl"
					>
						{{ $i18n( 'neowiki-bundle-setup-open-data-model' ).text() }}
					</a>
				</template>
				<template v-else>
					<CdxButton
						v-if="previousStep !== null"
						class="ext-neowiki-data-model-setup__back"
						:disabled="installer.running.value"
						@click="back"
					>
						{{ $i18n( 'neowiki-bundle-setup-back' ).text() }}
					</CdxButton>
					<a
						class="cdx-button cdx-button--fake-button cdx-button--weight-quiet"
						:class="installer.running.value ? 'cdx-button--fake-button--disabled' : 'cdx-button--fake-button--enabled'"
						:href="installer.running.value ? undefined : dataModelUrl"
						:aria-disabled="installer.running.value ? 'true' : undefined"
					>
						{{ $i18n( 'cancel' ).text() }}
					</a>
					<CdxButton
						v-if="step === 'review'"
						action="progressive"
						weight="primary"
						:disabled="plans === null || saving || !installer.ready.value"
						@click="install"
					>
						{{ $i18n( 'neowiki-bundle-install-button' ).text() }}
					</CdxButton>
					<CdxButton
						v-else
						action="progressive"
						weight="primary"
						:disabled="readingCatalogs || catalogs === null || reading || saving || ( step === 'model' && modelName === undefined )"
						@click="next"
					>
						{{ step === 'model' && modelName === START_EMPTY ?
							$i18n( 'neowiki-bundle-setup-finish' ).text() :
							$i18n( 'neowiki-bundle-setup-continue' ).text() }}
					</CdxButton>
				</template>
			</div>
		</template>
	</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { CdxButton, CdxCheckbox, CdxInfoChip, CdxMessage, CdxProgressBar, CdxRadio } from '@wikimedia/codex';
import type { InstallRecord } from '../application/InstallRecord.ts';
import { type CatalogEntry, installOrder, requirersIn } from '../application/Catalog.ts';
import { sameBundleName } from '../application/bundleName.ts';
import { readEntryBundles } from '../persistence/catalogFile.ts';
import type { PageValues } from '@/components/ConfigEditor/configEditing';
import { asksHowTheWikiWorks, setupConfig } from '../presentation/setupConfig.ts';
import { saveSettings, settingsLine, valueInEffect } from '../presentation/wikiSettings.ts';
import { ModelBundleServices } from '../ModelBundleServices.ts';
import { cameFrom, enterStep, reloadPage, saveChoices, savedChoices, stepInUrl } from '../presentation/setupHistory.ts';
import { useBundleInstall } from '../composables/useBundleInstall.ts';
import { useCatalogs } from '../composables/useCatalogs.ts';
import { requiredByText } from '../presentation/bundleItems.ts';
import type { InstallPlan } from '../application/installPlan.ts';
import BundlePreview from './BundlePreview.vue';
import InstallResults from './InstallResults.vue';
import SetupSteps from './SetupSteps.vue';
import UnreadCatalogs from './UnreadCatalogs.vue';
import WikiSettingsEditor from './WikiSettingsEditor.vue';

type Step = 'settings' | 'model' | 'destinations' | 'review' | 'done';
type BarStep = Exclude<Step, 'done'>;

const STEPS: readonly Step[] = [ 'settings', 'model', 'destinations', 'review', 'done' ];

// Not a bundle's name, which holds no #. Not empty either: CdxRadio takes no choice for the empty string.
const START_EMPTY = '#empty';

const headings: Record<BarStep, string> = {
	settings: 'neowiki-bundle-setup-settings',
	model: 'neowiki-bundle-setup-model',
	destinations: 'neowiki-bundle-setup-destinations',
	review: 'neowiki-bundle-setup-review-heading'
} as const;

// Messages used here:
// * neowiki-bundle-setup-settings
// * neowiki-bundle-setup-step-model
// * neowiki-bundle-setup-step-destinations
// * neowiki-bundle-setup-review
const STEP_LABELS: Record<BarStep, string> = {
	settings: 'neowiki-bundle-setup-settings',
	model: 'neowiki-bundle-setup-step-model',
	destinations: 'neowiki-bundle-setup-step-destinations',
	review: 'neowiki-bundle-setup-review'
};

const props = defineProps<{
	records: readonly InstallRecord[];
}>();

const installer = useBundleInstall();
const pageSaver = ModelBundleServices.getPageSaver();
const asksSettings = asksHowTheWikiWorks( props.records.length );
// What MediaWiki:NeoWiki will set, which installing, or finishing without, saves first.
const settings = ref<PageValues>( { ...setupConfig().settings.pageValues } );
const saving = ref( false );
const firstStep: Step = asksSettings ? 'settings' : 'model';
const step = ref<Step>( initialStep() );
const reading = ref( false );
const error = ref<string | null>( null );
const catalogUrls = ( mw.config.get( 'wgNeoWikiModelBundleCatalogs' ) ?? [] ) as string[];
const { catalogs, readingCatalogs, loadCatalogs } = useCatalogs( catalogUrls );
const preselection = ( mw.config.get( 'wgNeoWikiModelBundlePreselection' ) ?? [] ) as string[];
// Undefined until one is chosen, or preselected.
const modelName = ref<string | undefined>( undefined );
const destinationNames = ref<string[]>( [] );
// The names of the model and destinations the plans were made for.
const plannedFor = ref<string | null>( null );
// The bundles of the plans that the chosen ones pulled in, with the names of those that require each.
const requirers = shallowRef<ReadonlyMap<string, string[]>>( new Map() );
const createSubjectUrl = mw.util.getUrl( 'Special:CreateSubject' );
const schemasUrl = mw.util.getUrl( 'Special:Schemas' );
const dataModelUrl = mw.util.getUrl( 'Special:DataModel' );

const entries = computed( () => catalogs.value?.entries ?? [] );
const models = computed( () => entries.value.filter( ( entry ) => entry.kind === 'model' ) );
const chosenModel = computed( () => models.value.find( ( entry ) => entry.name === modelName.value ) ?? null );
const destinations = computed( () => chosenModel.value === null ? [] :
	entries.value.filter( ( entry ) => entry.kind === 'destination' && isServedBy( entry, chosenModel.value as CatalogEntry ) ) );
const chosenEntries = computed( () => chosenModel.value === null ? [] :
	[ chosenModel.value, ...destinations.value.filter( ( entry ) => destinationNames.value.includes( entry.name ) ) ] );
const subjectFirst = computed( () => valueInEffect( settings.value, 'subjectFirst' ) );
const plans = computed( () => plannedFor.value === planKey( chosenEntries.value ) ? installer.plans.value : null );
const choosingItems = ref( false );
const showsItems = computed( () => choosingItems.value || installer.decisionsNeeded.value );
const root = ref<HTMLElement | null>( null );

/**
 * Shows the items to choose, moving the focus from the button, which goes, to the first of them.
 */
async function chooseItems(): Promise<void> {
	choosingItems.value = true;
	await nextTick();
	root.value?.querySelector<HTMLElement>( '.ext-neowiki-data-model-setup__items input' )?.focus();
}
const installedAll = computed( () => installer.outcomes.value === null || installer.outcomes.value.every(
	( outcome ) => outcome.record.saved && outcome.items.every( ( item ) => item.result !== 'failed' )
) );

/**
 * The steps the choices made so far lead through.
 */
const flowSteps = computed( (): BarStep[] => [
	...( asksSettings ? [ 'settings' as const ] : [] ),
	'model',
	...( destinations.value.length > 0 ? [ 'destinations' as const ] : [] ),
	...( modelName.value === START_EMPTY ? [] : [ 'review' as const ] )
] );
const barSteps = computed( () => flowSteps.value.map( ( id ) => ( { id, label: mw.msg( STEP_LABELS[ id ] ) } ) ) );
const previousStep = computed( () => flowSteps.value[ flowIndex() - 1 ] ?? null );

function namedStep(): Step | undefined {
	return STEPS.find( ( candidate ) => candidate === stepInUrl() );
}

/**
 * What to show while the catalogs are read, which tell whether the step the URL names is in reach: that step,
 * unless it is the end, which a reload after an install does not return to.
 */
function initialStep(): Step {
	const named = namedStep();
	return named === undefined || named === 'done' ? firstStep : named;
}

/**
 * A destination is offered for a model that, with what it requires and what the wiki has installed, has all
 * that the destination requires.
 */
function isServedBy( destination: CatalogEntry, model: CatalogEntry ): boolean {
	const provided = [ ...props.records.map( ( record ) => record.name ), ...requiredBy( model ) ];
	return destination.requires.every( ( name ) => provided.some( ( providedName ) => sameBundleName( providedName, name ) ) );
}

function requiredBy( entry: CatalogEntry ): string[] {
	try {
		return installOrder( [ entry ], entries.value, [] ).map( ( required ) => required.name );
	} catch ( _error ) {
		return [ entry.name ];
	}
}

/**
 * The step where a planned bundle was chosen, to change it; null for one that a chosen bundle requires.
 */
function stepOf( plan: InstallPlan ): BarStep | null {
	if ( modelName.value !== undefined && sameBundleName( plan.bundleName, modelName.value ) ) {
		return 'model';
	}

	return destinationNames.value.some( ( name ) => sameBundleName( plan.bundleName, name ) ) ? 'destinations' : null;
}

function bundleList( planned: readonly InstallPlan[] ): string {
	return mw.language.listToText( planned.map( ( plan ) => plan.bundleName ) );
}

function setChosen( index: number, chosen: Set<string> ): void {
	installer.chosen.value = installer.chosen.value.map( ( set, at ) => at === index ? chosen : set );
}

function setDecided( index: number, decided: Set<string> ): void {
	installer.decided.value = installer.decided.value.map( ( set, at ) => at === index ? decided : set );
}

function isPreselected( entry: CatalogEntry ): boolean {
	return preselection.some( ( name ) => sameBundleName( name, entry.name ) );
}

// The model and destinations a plan is of, and the wiki type it gives pages by.
function planKey( chosen: readonly CatalogEntry[] ): string {
	return JSON.stringify( [ chosen.map( ( entry ) => entry.name ), subjectFirst.value ] );
}

// Where the step shown is among the steps the choices lead through: -1 for the end.
function flowIndex(): number {
	return flowSteps.value.findIndex( ( candidate ) => candidate === step.value );
}

async function next(): Promise<void> {
	const following = flowSteps.value[ flowIndex() + 1 ] as BarStep | undefined;
	const target: Step = following ?? 'done';

	// Starting empty ends the setup here, which then saves what the first step asked for.
	if ( target === 'done' && !await savedSettings() ) {
		return;
	}

	await goTo( target );
}

function back(): void {
	const previous = previousStep.value;

	if ( previous !== null ) {
		returnTo( previous );
	}
}

/**
 * Shows the step in a new history entry, so that the browser's Back returns to the one shown before.
 */
async function goTo( target: Step ): Promise<void> {
	enterStep( target, 'push' );
	await show( target );
}

/**
 * Returns to an earlier step: back through the history when this step was entered from it, so that the
 * browser's Forward leads here again.
 */
function returnTo( target: Step ): void {
	if ( cameFrom( target ) ) {
		history.back();
	} else {
		goTo( target );
	}
}

async function show( target: Step ): Promise<void> {
	step.value = target;

	if ( target === 'review' && plans.value === null ) {
		await plan();
	}
}

/**
 * Shows the step the URL names, or the first one when the choices made do not lead there.
 */
async function showNamedStep(): Promise<void> {
	const named = namedStep();
	const target = named !== undefined && isReachable( named ) ? named : firstStep;

	if ( target !== named ) {
		enterStep( target, 'replace' );
	}

	await show( target );
}

function isReachable( target: Step ): boolean {
	return target === 'done' ? modelName.value === START_EMPTY : flowSteps.value.includes( target );
}

function onPopState(): void {
	if ( installer.running.value ) {
		return;
	}

	if ( installer.outcomes.value !== null ) {
		// The plans compare the wiki as it was before the install, and a reload reads it anew, the choices kept.
		reloadPage();
		return;
	}

	showNamedStep();
}

/**
 * One preview of the chosen model and destinations, with what they require that the wiki has not installed,
 * each after what it requires.
 */
async function plan(): Promise<void> {
	const chosen = chosenEntries.value;
	reading.value = true;
	error.value = null;

	try {
		const order = installOrder( chosen, entries.value, props.records.map( ( record ) => record.name ) );
		const key = planKey( chosen );
		await installer.prepare( await readEntryBundles( order ), props.records, subjectFirst.value );
		requirers.value = requirersIn( order, chosen );
		plannedFor.value = key;
	} catch ( readError ) {
		error.value = readError instanceof Error ? readError.message : String( readError );
	} finally {
		reading.value = false;
	}
}

async function install(): Promise<void> {
	if ( !await savedSettings() ) {
		return;
	}

	await installer.run();

	if ( installer.outcomes.value !== null ) {
		// What was installed is not to be installed again from the review, so its end takes the review's place.
		enterStep( 'done', 'replace' );
		step.value = 'done';
	}
}

/**
 * Saves the settings the first step asked for, before anything else is written. Whether that went well.
 */
async function savedSettings(): Promise<boolean> {
	saving.value = true;
	error.value = await saveSettings( settings.value, pageSaver );
	saving.value = false;
	return error.value === null;
}

function preselect(): void {
	modelName.value = models.value.find( isPreselected )?.name;
	destinationNames.value = entries.value.filter( ( entry ) => entry.kind === 'destination' && isPreselected( entry ) )
		.map( ( entry ) => entry.name );
}

async function retryCatalogs(): Promise<void> {
	await loadCatalogs();

	if ( modelName.value !== START_EMPTY && chosenModel.value === null ) {
		preselect();
	}

	await nextTick();

	// The focus is on nothing once the button that led here is gone.
	if ( document.activeElement === document.body ) {
		root.value?.querySelector<HTMLElement>( '.ext-neowiki-data-model-setup__option input' )?.focus();
	}
}

watch( [ modelName, destinationNames, settings ], () => {
	saveChoices( { model: modelName.value, destinations: destinationNames.value, settings: settings.value } );
}, { deep: true } );

onMounted( async () => {
	window.addEventListener( 'popstate', onPopState );
	await loadCatalogs();

	// What was chosen before a reload, when the URL names a step.
	const saved = stepInUrl() === null ? null : savedChoices();

	if ( saved === null ) {
		preselect();
	} else {
		modelName.value = saved.model;
		destinationNames.value = [ ...saved.destinations ];
		settings.value = saved.settings ?? settings.value;
	}

	await showNamedStep();
} );

onUnmounted( () => {
	window.removeEventListener( 'popstate', onPopState );
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-data-model-setup {
	max-width: @size-5600;

	& &__title {
		.ext-neowiki-interface-heading( @font-size-large );
		margin-bottom: @spacing-75;
	}

	&__option {
		.ext-neowiki-control-card();
		display: flex;
		align-items: flex-start;
		gap: @spacing-50;
		margin-top: @spacing-75;

		> .cdx-radio,
		> .cdx-checkbox {
			flex-grow: 1;
			// Codex spaces stacked controls apart, which would pad the card below its control.
			margin-bottom: 0;
		}
	}

	&__recommended {
		flex-shrink: 0;
	}

	&__summary {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	&__row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: @spacing-100;
		margin: 0;
		border-bottom: @border-subtle;
		padding: @spacing-50 0;
	}

	&__planned-name {
		font-weight: @font-weight-bold;
	}

	&__required {
		margin-inline-start: @spacing-50;
		color: @color-subtle;
	}

	&__change,
	&__choose {
		.ext-neowiki-link-button();
	}

	&__choose {
		margin-top: @spacing-75;
	}

	&__items {
		margin-top: @spacing-150;
	}

	& &__bundle {
		.ext-neowiki-interface-heading();
		margin-bottom: @spacing-75;
	}

	&__actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: @spacing-50;
		margin-top: @spacing-150;
	}

	// Codex buttons reset their margins, so this takes the container's specificity too.
	&__actions &__back {
		margin-inline-end: auto;
	}
}
</style>
