import { createMwApp } from 'vue';
import type { App } from 'vue';
import type { Pinia } from 'pinia';
import '@/codex/button-focus.less';
import '@/codex/menu-button-focus.less';
import '@/codex/accordion-focus.less';
import '@/codex/menu-footer.less';
import '@/codex/dialog-spacing.less';
import '@/codex/dialog-fade.less';
import { keepMenuEscapesFromDialogs } from '@/codex/menuEscape.ts';
import NeoWikiApp from '@/components/NeoWikiApp.vue';
import { CdxTooltip } from '@wikimedia/codex';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import SchemaDisplay from '@/components/SchemaDisplay/SchemaDisplay.vue';
import LayoutDisplay from '@/components/LayoutDisplay/LayoutDisplay.vue';
import SchemasPage from '@/components/SchemasPage/SchemasPage.vue';
import SubjectsPage from '@/components/SubjectsPage/SubjectsPage.vue';
import LayoutsPage from '@/components/LayoutsPage/LayoutsPage.vue';
import MappingsPage from '@/components/MappingsPage/MappingsPage.vue';
import SubjectsManagerPage from '@/components/SubjectsManager/SubjectsManagerPage.vue';
import CreateSubjectPage from '@/components/CreateSubjectPage/CreateSubjectPage.vue';
import SubjectPage from '@/components/SubjectPage/SubjectPage.vue';
import OverviewPage from '@/components/OverviewPage/OverviewPage.vue';
import ConfigEditor from '@/components/ConfigEditor/ConfigEditor.vue';
import QueryGallery from '@/components/Gallery/QueryGallery.vue';
import type { ConfigEditorJsConfig } from '@/components/ConfigEditor/configEditing.ts';
import { MediaWikiPageSaver } from '@/persistence/MediaWikiPageSaver.ts';
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { SchemaName } from '@/domain/Schema.ts';
import type { LayoutName } from '@/domain/Layout.ts';
import { SchemaDeserializer } from '@/persistence/SchemaDeserializer.ts';
import { LayoutDeserializer } from '@/persistence/LayoutDeserializer.ts';
import { showPendingNotification } from '@/presentation/PendingNotification.ts';
import { FrontendRegistrar } from '@/presentation/FrontendRegistrar';
import { OPTIONAL_PROPERTY_TYPES, registerEnabledPropertyTypes } from '@/presentation/optionalPropertyTypes';
import { useSubjectStore } from '@/stores/SubjectStore';
import SubjectCreatorButton from '@/components/SubjectCreator/SubjectCreatorButton.vue';
import { subjectCreatorButtonProps } from '@/components/SubjectCreator/subjectCreatorButtonProps.ts';

const SUBJECT_CREATOR_TRIGGER_SELECTOR = '[data-mw-neowiki-action="open-subject-creator"]';
const SUBJECT_CREATOR_BUTTON_SELECTOR = '.ext-neowiki-create-subject-button';

export function registerSubjectCreatorClickHandler( pinia: Pinia, signal?: AbortSignal ): void {
	document.addEventListener( 'click', ( event ) => {
		const target = event.target;
		if ( !( target instanceof Element ) ) {
			return;
		}
		const trigger = target.closest( SUBJECT_CREATOR_TRIGGER_SELECTOR );
		if ( trigger === null ) {
			return;
		}
		event.preventDefault();
		useSubjectStore( pinia ).openSubjectCreator();
	}, { signal } );
}

/**
 * Mounts a NeoWiki Vue app, tagging its root element with `ext-neowiki-ui`, the scope of the Codex
 * workarounds in codex/: they apply to the Codex controls NeoWiki renders without touching those of
 * MediaWiki core or other extensions. Each CdxDialog NeoWiki opens carries the class itself, since
 * Codex teleports dialogs out of this root, and so do SubjectEditor and LanguageInput, which other
 * extensions can render in dialogs of their own; `ext-neowiki-view` marks the on-page view placeholder.
 * Focusable Codex UI NeoWiki renders must sit inside one of these.
 */
function mountNeoWikiApp( app: App, element: Element ): void {
	element.classList.add( 'ext-neowiki-ui' );
	app.mount( element );
}

function newFrontendRegistrar(): FrontendRegistrar {
	const ext = NeoWikiExtension.getInstance();

	return new FrontendRegistrar(
		ext.getTypeSpecificComponentRegistry(),
		ext.getPropertyTypeRegistry(),
		ext.getViewTypeRegistry(),
	);
}

function initializeNeoWikiApp(): void {
	const neowikiApp = document.querySelector( '#mw-content-text > #ext-neowiki-app' );

	if ( neowikiApp !== null ) {
		showPendingNotification( 'neowiki-subject-creator-success' );
		showPendingNotification( 'neowiki-managesubjects-delete-success' );

		const showSubjectCreator = ( neowikiApp as HTMLElement ).dataset.mwNeowikiCreateSubject === 'true';
		const pageHasMainSubject = ( neowikiApp as HTMLElement ).dataset.mwNeowikiPageHasMainSubject === 'true';

		const ext = NeoWikiExtension.getInstance();

		const app = createMwApp( NeoWikiApp, {
			showSubjectCreator,
			pageHasMainSubject,
		} ).directive( 'tooltip', CdxTooltip );
		const pinia = ext.getPinia();
		app.use( pinia );
		NeoWikiServices.registerServices( app );
		mountNeoWikiApp( app, neowikiApp );
		registerSubjectCreatorClickHandler( pinia );
	}
}

async function initializeSchemaView(): Promise<void> {
	const viewSchema = document.querySelector( '#ext-neowiki-view-schema' );

	if ( viewSchema !== null ) {
		const ext = NeoWikiExtension.getInstance();

		const revisionId = mw.config.get( 'wgRevisionId' );
		const schemaName = mw.config.get( 'wgTitle' ) as SchemaName;

		const restApiUrl = ext.getMediaWiki().util.wikiScript( 'rest' );
		const response = await ext.newHttpClient().get( `${ restApiUrl }/v1/revision/${ revisionId }` );

		if ( !response.ok ) {
			throw new Error( 'Error fetching schema revision' );
		}

		const data = await response.json();
		const schemaJson = JSON.parse( data.source );

		if ( schemaJson.propertyDefinitions === undefined ) {
			throw new Error( 'Schema propertyDefinitions is undefined' );
		}

		const schema = new SchemaDeserializer().deserialize( schemaName, schemaJson );

		// The Subject creator the Schema page can open reaches value inputs that use v-tooltip.
		const app = createMwApp( SchemaDisplay, { schema } ).directive( 'tooltip', CdxTooltip );
		app.use( ext.getPinia() );
		NeoWikiServices.registerServices( app );
		mountNeoWikiApp( app, viewSchema );
	}
}

function initializeSchemasPage(): void {
	const schemasPage = document.getElementById( 'ext-neowiki-schemas' );

	if ( schemasPage !== null ) {
		const ext = NeoWikiExtension.getInstance();

		const app = createMwApp( SchemasPage ).directive( 'tooltip', CdxTooltip );
		app.use( ext.getPinia() );
		NeoWikiServices.registerServices( app );
		mountNeoWikiApp( app, schemasPage );
	}
}

function initializeSubjectsPage(): void {
	const subjectsPage = document.getElementById( 'ext-neowiki-subjects' );

	if ( subjectsPage !== null ) {
		const ext = NeoWikiExtension.getInstance();
		const initialSchema = subjectsPage.dataset.mwNeowikiSchema ?? null;

		// The Subject creator this page opens reaches value inputs that use v-tooltip.
		const app = createMwApp( SubjectsPage, { initialSchema } ).directive( 'tooltip', CdxTooltip );
		app.use( ext.getPinia() );
		NeoWikiServices.registerServices( app );
		mountNeoWikiApp( app, subjectsPage );
	}
}

async function initializeLayoutView(): Promise<void> {
	const viewLayout = document.querySelector( '#ext-neowiki-view-layout' );

	if ( viewLayout !== null ) {
		const ext = NeoWikiExtension.getInstance();

		const revisionId = mw.config.get( 'wgRevisionId' );
		const layoutName = mw.config.get( 'wgTitle' ) as LayoutName;

		const restApiUrl = ext.getMediaWiki().util.wikiScript( 'rest' );
		const response = await ext.newHttpClient().get( `${ restApiUrl }/v1/revision/${ revisionId }` );

		if ( !response.ok ) {
			throw new Error( 'Error fetching layout revision' );
		}

		const data = await response.json();
		const layoutJson = JSON.parse( data.source );

		const layout = new LayoutDeserializer().deserialize( layoutName, layoutJson );

		const app = createMwApp( LayoutDisplay, { layout } );
		app.use( ext.getPinia() );
		NeoWikiServices.registerServices( app );
		mountNeoWikiApp( app, viewLayout );
	}
}

function initializeLayoutsPage(): void {
	const layoutsPage = document.getElementById( 'ext-neowiki-layouts' );

	if ( layoutsPage !== null ) {
		const ext = NeoWikiExtension.getInstance();

		const app = createMwApp( LayoutsPage );
		app.use( ext.getPinia() );
		NeoWikiServices.registerServices( app );
		mountNeoWikiApp( app, layoutsPage );
	}
}

function initializeMappingsPage(): void {
	const mappingsPage = document.getElementById( 'ext-neowiki-mappings' );

	if ( mappingsPage !== null ) {
		const ext = NeoWikiExtension.getInstance();

		const app = createMwApp( MappingsPage );
		app.use( ext.getPinia() );
		NeoWikiServices.registerServices( app );
		mountNeoWikiApp( app, mappingsPage );
	}
}

function initializeSubjectsManagerPage(): void {
	const subjectsManager = document.getElementById( 'ext-neowiki-manage-subjects' );

	if ( subjectsManager !== null ) {
		const ext = NeoWikiExtension.getInstance();

		const app = createMwApp( SubjectsManagerPage ).directive( 'tooltip', CdxTooltip );
		const pinia = ext.getPinia();
		app.use( pinia );
		NeoWikiServices.registerServices( app );
		mountNeoWikiApp( app, subjectsManager );
		registerSubjectCreatorClickHandler( pinia );
	}
}

function initializeCreateSubjectPage(): void {
	const createSubjectPage = document.getElementById( 'ext-neowiki-create-subject' );

	if ( createSubjectPage !== null ) {
		const ext = NeoWikiExtension.getInstance();
		const schemaName = createSubjectPage.dataset.mwNeowikiSchema;

		const app = createMwApp( CreateSubjectPage, { schemaName } ).directive( 'tooltip', CdxTooltip );
		app.use( ext.getPinia() );
		NeoWikiServices.registerServices( app );
		mountNeoWikiApp( app, createSubjectPage );
	}
}

function initializeSubjectPage(): void {
	const subjectPage = document.getElementById( 'ext-neowiki-subject' );

	const subjectId = subjectPage?.dataset.mwNeowikiSubjectId;

	if ( subjectPage !== null && subjectId !== undefined ) {
		const ext = NeoWikiExtension.getInstance();

		const app = createMwApp( SubjectPage, { subjectId } );

		app.directive( 'tooltip', CdxTooltip );
		app.use( ext.getPinia() );
		NeoWikiServices.registerServices( app );
		mountNeoWikiApp( app, subjectPage );
	}
}

/**
 * Mounts a button, with a creator dialog of its own, on every `{{#create_subject}}` placeholder.
 */
function initializeSubjectCreatorButtons(): void {
	const ext = NeoWikiExtension.getInstance();

	document.querySelectorAll( SUBJECT_CREATOR_BUTTON_SELECTOR ).forEach( ( element ) => {
		const app = createMwApp(
			SubjectCreatorButton,
			subjectCreatorButtonProps( ( element as HTMLElement ).dataset ),
		).directive( 'tooltip', CdxTooltip );
		app.use( ext.getPinia() );
		NeoWikiServices.registerServices( app );
		mountNeoWikiApp( app, element );
	} );
}

/**
 * Mounts a gallery, which runs its query for the reader, on every `{{#gallery}}` placeholder.
 */
function initializeGalleries(): void {
	const placeholders = document.querySelectorAll( '.ext-neowiki-gallery[data-mw-neowiki-gallery-query]' );

	if ( placeholders.length === 0 ) {
		return;
	}

	const queryRunner = NeoWikiExtension.getInstance().newSparqlQueryRunner();

	placeholders.forEach( ( element ) => {
		const dataset = ( element as HTMLElement ).dataset;
		const query = dataset.mwNeowikiGalleryQuery ?? '';
		const size = dataset.mwNeowikiGallerySize ? Number( dataset.mwNeowikiGallerySize ) : undefined;
		mountNeoWikiApp( createMwApp( QueryGallery, { query, queryRunner, size } ), element );
	} );
}

function initializeOverviewPage(): void {
	const overviewPage = document.getElementById( 'ext-neowiki-overview' );

	if ( overviewPage !== null ) {
		const ext = NeoWikiExtension.getInstance();
		const canManageGraphStores = overviewPage.dataset.mwNeowikiCanManageGraphStores === 'true';
		const canEditConfiguration = overviewPage.dataset.mwNeowikiCanEditConfiguration === 'true';
		const wikiHasSubjects = overviewPage.dataset.mwNeowikiWikiHasSubjects === 'true';

		// The Subject creator this page opens reaches value inputs that use v-tooltip.
		const app = createMwApp( OverviewPage, { canManageGraphStores, canEditConfiguration, wikiHasSubjects } )
			.directive( 'tooltip', CdxTooltip );
		app.use( ext.getPinia() );
		NeoWikiServices.registerServices( app );
		mountNeoWikiApp( app, overviewPage );
	}
}

function initializeConfigEditor(): void {
	const configEditor = document.getElementById( 'ext-neowiki-config-editor' );

	if ( configEditor === null ) {
		return;
	}

	const config = mw.config.get( 'wgNeoWikiConfigEditor' ) as ConfigEditorJsConfig;
	const app = createMwApp( ConfigEditor, {
		...config,
		canEdit: mw.config.get( 'wgIsProbablyEditable' ) === true,
		pageName: mw.config.get( 'wgPageName' ),
		pageSaver: new MediaWikiPageSaver( NeoWikiExtension.getInstance().getMediaWiki() ),
	} );
	mountNeoWikiApp( app, configEditor );
}

const isTestEnvironment = typeof window !== 'undefined' &&
	( window as unknown as { neoWikiTestMode?: boolean } ).neoWikiTestMode === true;

function initializeUi(): void {
	// Each in its own microtask, so that one that throws leaves the others running.
	[
		initializeNeoWikiApp,
		initializeSchemaView,
		initializeLayoutView,
		initializeSchemasPage,
		initializeSubjectsPage,
		initializeLayoutsPage,
		initializeMappingsPage,
		initializeSubjectsManagerPage,
		initializeCreateSubjectPage,
		initializeSubjectPage,
		initializeSubjectCreatorButtons,
		initializeGalleries,
		initializeOverviewPage,
		initializeConfigEditor,
	].forEach( ( initialize ) => queueMicrotask( initialize ) );
}

function whenDocumentParsed( callback: () => void ): void {
	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', callback );
	} else {
		callback();
	}
}

if ( !isTestEnvironment ) {
	keepMenuEscapesFromDialogs();

	const registrar = newFrontendRegistrar();
	registerEnabledPropertyTypes( registrar, OPTIONAL_PROPERTY_TYPES );
	mw.hook( 'neowiki.registration' ).fire( registrar );

	// A value is deserialized once, against the Property Types registered at that moment, so the UI has
	// to start after extension modules have registered theirs. Each module gets its own wait because
	// mw.loader.using settles on the first failure in its list, with the rest possibly still loading.
	const frontendModules = ( mw.config.get( 'wgNeoWikiFrontendModules' ) ?? [] ) as string[];
	Promise.allSettled( frontendModules.map( ( moduleName ) => mw.loader.using( moduleName ) ) ).then( () => {
		// On a slow connection, this can run before the HTML holding the elements the UI mounts on has arrived.
		whenDocumentParsed( () => {
			registrar.markUiStarted();
			initializeUi();
		} );
	} );
}
