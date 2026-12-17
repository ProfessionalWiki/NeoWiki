import { createMwApp, defineAsyncComponent } from 'vue';
import type { App } from 'vue';
import type { Pinia } from 'pinia';
import '@/codex/button-focus.less';
import '@/codex/menu-button-focus.less';
import '@/codex/accordion-focus.less';
import '@/codex/menu-footer.less';
import '@/codex/dialog-spacing.less';
import '@/codex/dialog-fade.less';
import { closeInnermostLayerOnEscape } from '@/composables/useEscapeLayer.ts';
import NeoWikiApp from '@/components/NeoWikiApp.vue';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import SubjectPage from '@/components/SubjectPage/SubjectPage.vue';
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
import { subjectCreatorButtonProps } from '@/components/SubjectCreator/subjectCreatorButtonProps.ts';
import { editorOpening } from '@/presentation/EditorOpening.ts';

// Only pages that load ext.neowiki show these.
const SchemaDisplay = defineAsyncComponent( () => import( '@/components/SchemaDisplay/SchemaDisplay.vue' ) );
const LayoutDisplay = defineAsyncComponent( () => import( '@/components/LayoutDisplay/LayoutDisplay.vue' ) );
const SchemasPage = defineAsyncComponent( () => import( '@/components/SchemasPage/SchemasPage.vue' ) );
const SubjectsPage = defineAsyncComponent( () => import( '@/components/SubjectsPage/SubjectsPage.vue' ) );
const LayoutsPage = defineAsyncComponent( () => import( '@/components/LayoutsPage/LayoutsPage.vue' ) );
const MappingsPage = defineAsyncComponent( () => import( '@/components/MappingsPage/MappingsPage.vue' ) );
const SubjectsManagerPage = defineAsyncComponent( () => import( '@/components/SubjectsManager/SubjectsManagerPage.vue' ) );
const CreateSubjectPage = defineAsyncComponent( () => import( '@/components/CreateSubjectPage/CreateSubjectPage.vue' ) );
const OverviewPage = defineAsyncComponent( () => import( '@/components/OverviewPage/OverviewPage.vue' ) );
const ConfigEditor = defineAsyncComponent( () => import( '@/components/ConfigEditor/ConfigEditor.vue' ) );
const SubjectCreatorButton = defineAsyncComponent( () => import( '@/components/SubjectCreator/SubjectCreatorButton.vue' ) );

const SUBJECT_CREATOR_TRIGGER_SELECTOR = '[data-mw-neowiki-action="open-subject-creator"]';
const SUBJECT_CREATOR_BUTTON_SELECTOR = '.ext-neowiki-create-subject-button';
const EDITING_CONTROL_SELECTOR = `[data-mw-neowiki-editing-control], ${ SUBJECT_CREATOR_TRIGGER_SELECTOR }`;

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
		editorOpening.open( () => useSubjectStore( pinia ).openSubjectCreator() );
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
export function mountNeoWikiApp( app: App, element: Element ): void {
	element.classList.add( 'ext-neowiki-ui' );
	app.mount( element );
}

function newFrontendRegistrar(): FrontendRegistrar {
	const ext = NeoWikiExtension.getInstance();

	return new FrontendRegistrar(
		ext.getTypeSpecificComponentRegistry(),
		ext.getPropertyTypeRegistry(),
		ext.getViewTypeRegistry(),
		ext.getOverviewNotices(),
		ext.getSchemasNotices(),
		ext.getOverviewCardStatuses(),
	);
}

function initializeNeoWikiApp(): void {
	const neowikiApp = document.querySelector( '#mw-content-text > #ext-neowiki-app' );

	if ( neowikiApp !== null ) {
		showPendingNotification( 'neowiki-subject-creator-success' );
		showPendingNotification( 'neowiki-managesubjects-delete-success' );

		const showSubjectCreator = ( neowikiApp as HTMLElement ).dataset.mwNeowikiCreateSubject === 'true';
		const pageHasMainSubject = ( neowikiApp as HTMLElement ).dataset.mwNeowikiPageHasMainSubject === 'true';

		const app = createMwApp( NeoWikiApp, {
			showSubjectCreator,
			pageHasMainSubject,
		} );
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, neowikiApp );
		registerSubjectCreatorClickHandler( NeoWikiExtension.getInstance().getPinia() );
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

		const app = createMwApp( SchemaDisplay, { schema } );
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, viewSchema );
	}
}

function initializeSchemasPage(): void {
	const schemasPage = document.getElementById( 'ext-neowiki-schemas' );

	if ( schemasPage !== null ) {
		const app = createMwApp( SchemasPage, { notices: NeoWikiExtension.getInstance().getSchemasNotices() } );
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, schemasPage );
	}
}

function initializeSubjectsPage(): void {
	const subjectsPage = document.getElementById( 'ext-neowiki-subjects' );

	if ( subjectsPage !== null ) {
		const initialSchema = subjectsPage.dataset.mwNeowikiSchema ?? null;

		const app = createMwApp( SubjectsPage, { initialSchema } );
		app.use( NeoWikiServices );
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
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, viewLayout );
	}
}

function initializeLayoutsPage(): void {
	const layoutsPage = document.getElementById( 'ext-neowiki-layouts' );

	if ( layoutsPage !== null ) {
		const app = createMwApp( LayoutsPage );
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, layoutsPage );
	}
}

function initializeMappingsPage(): void {
	const mappingsPage = document.getElementById( 'ext-neowiki-mappings' );

	if ( mappingsPage !== null ) {
		const app = createMwApp( MappingsPage );
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, mappingsPage );
	}
}

function initializeSubjectsManagerPage(): void {
	const subjectsManager = document.getElementById( 'ext-neowiki-manage-subjects' );

	if ( subjectsManager !== null ) {
		const app = createMwApp( SubjectsManagerPage );
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, subjectsManager );
		registerSubjectCreatorClickHandler( NeoWikiExtension.getInstance().getPinia() );
	}
}

function initializeCreateSubjectPage(): void {
	const createSubjectPage = document.getElementById( 'ext-neowiki-create-subject' );

	if ( createSubjectPage !== null ) {
		const schemaName = createSubjectPage.dataset.mwNeowikiSchema;

		const app = createMwApp( CreateSubjectPage, { schemaName } );
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, createSubjectPage );
	}
}

function initializeSubjectPage(): void {
	const subjectPage = document.getElementById( 'ext-neowiki-subject' );

	const subjectId = subjectPage?.dataset.mwNeowikiSubjectId;

	if ( subjectPage !== null && subjectId !== undefined ) {
		const app = createMwApp( SubjectPage, { subjectId } );

		app.use( NeoWikiServices );
		mountNeoWikiApp( app, subjectPage );
	}
}

/**
 * Mounts a button, with a creator dialog of its own, on every `{{#create_subject}}` placeholder.
 */
function initializeSubjectCreatorButtons(): void {
	document.querySelectorAll( SUBJECT_CREATOR_BUTTON_SELECTOR ).forEach( ( element ) => {
		const app = createMwApp(
			SubjectCreatorButton,
			subjectCreatorButtonProps( ( element as HTMLElement ).dataset ),
		);
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, element );
	} );
}

function initializeOverviewPage(): void {
	const overviewPage = document.getElementById( 'ext-neowiki-overview' );

	if ( overviewPage !== null ) {
		const canManageGraphStores = overviewPage.dataset.mwNeowikiCanManageGraphStores === 'true';
		const canEditConfiguration = overviewPage.dataset.mwNeowikiCanEditConfiguration === 'true';
		const wikiHasSubjects = overviewPage.dataset.mwNeowikiWikiHasSubjects === 'true';
		const extensionLinks = JSON.parse( overviewPage.dataset.mwNeowikiExtensionLinks ?? '[]' );
		const ext = NeoWikiExtension.getInstance();

		const app = createMwApp( OverviewPage, {
			canManageGraphStores,
			canEditConfiguration,
			wikiHasSubjects,
			extensionLinks,
			notices: ext.getOverviewNotices(),
			cardStatuses: ext.getOverviewCardStatuses(),
		} );
		app.use( NeoWikiServices );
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

/**
 * Loads the editing code once the pointer or focus reaches an editing control: it then downloads while the viewer
 * clicks it.
 */
export function prefetchEditingCodeOnIntent( signal?: AbortSignal ): void {
	const prefetch = ( event: Event ): void => {
		if ( event.target instanceof Element && event.target.closest( EDITING_CONTROL_SELECTOR ) !== null ) {
			mw.loader.load( 'ext.neowiki' );
		}
	};

	document.addEventListener( 'pointerover', prefetch, { signal } );
	document.addEventListener( 'focusin', prefetch, { signal } );
}

/**
 * Loads notifications for a viewer who may edit the page while the connection works: mw.notify loads them on first
 * use, and when the editing code fails to load because the connection is down, they cannot load either to say so.
 */
export function loadNotificationsForEditors(): void {
	if ( mw.config.get( 'wgIsProbablyEditable' ) === true ) {
		mw.loader.load( 'mediawiki.notification' );
	}
}

const isTestEnvironment = typeof window !== 'undefined' &&
	( window as unknown as { neoWikiTestMode?: boolean } ).neoWikiTestMode === true;

const extensionInitializers: ( () => void )[] = [];
let uiStarted = false;

/**
 * Runs the initializer as NeoWiki's UI starts, or at once when it has started: once the modules named
 * in the NeoWikiGetFrontendModules hook have registered their types, and the page's HTML has been parsed.
 */
export function onUiStart( initialize: () => void ): void {
	if ( uiStarted ) {
		queueMicrotask( initialize );
	} else {
		extensionInitializers.push( initialize );
	}
}

function initializeUi(): void {
	uiStarted = true;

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
		initializeOverviewPage,
		initializeConfigEditor,
		...extensionInitializers,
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
	closeInnermostLayerOnEscape();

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
			prefetchEditingCodeOnIntent();
			loadNotificationsForEditors();
		} );
	} );
}
