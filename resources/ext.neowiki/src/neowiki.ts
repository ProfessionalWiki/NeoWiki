import { createMwApp } from 'vue';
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
import EditorOpeningBar from '@/components/common/EditorOpeningBar.vue';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import SubjectPage from '@/components/SubjectPage/SubjectPage.vue';
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { showPendingNotification } from '@/presentation/PendingNotification.ts';
import { FrontendRegistrar } from '@/presentation/FrontendRegistrar';
import { OPTIONAL_PROPERTY_TYPES, registerEnabledPropertyTypes } from '@/presentation/optionalPropertyTypes';
import { useSubjectStore } from '@/stores/SubjectStore';
import SubjectCreatorButton from '@/components/SubjectCreator/SubjectCreatorButton.vue';
import { subjectCreatorButtonProps } from '@/components/SubjectCreator/subjectCreatorButtonProps.ts';
import { editorOpening, loadEditingCode } from '@/presentation/EditorOpening.ts';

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

function mountEditorOpeningBar(): void {
	const element = document.createElement( 'div' );
	document.body.appendChild( element );
	mountNeoWikiApp( createMwApp( EditorOpeningBar ), element );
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

/**
 * Loads the editing code once the pointer or focus reaches an editing control: it then downloads while the viewer
 * clicks it.
 */
export function prefetchEditingCodeOnIntent( loadCode: () => void, signal?: AbortSignal ): void {
	const prefetch = ( event: Event ): void => {
		if ( event.target instanceof Element && event.target.closest( EDITING_CONTROL_SELECTOR ) !== null ) {
			loadCode();
		}
	};

	document.addEventListener( 'pointerover', prefetch, { signal } );
	document.addEventListener( 'focusin', prefetch, { signal } );
}

const isTestEnvironment = typeof window !== 'undefined' &&
	( window as unknown as { neoWikiTestMode?: boolean } ).neoWikiTestMode === true;

const pendingInitializers: ( () => void )[] = [];
let uiStarted = false;

/**
 * Runs the initializer as NeoWiki's UI starts, or at once when it has started: once the modules named
 * in the NeoWikiGetFrontendModules hook have registered their types, and the page's HTML has been parsed.
 */
export function onUiStart( initialize: () => void ): void {
	if ( uiStarted ) {
		queueMicrotask( initialize );
	} else {
		pendingInitializers.push( initialize );
	}
}

function initializeUi(): void {
	uiStarted = true;

	// Each in its own microtask, so that one that throws leaves the others running.
	[
		mountEditorOpeningBar,
		initializeNeoWikiApp,
		initializeSubjectPage,
		initializeSubjectCreatorButtons,
		...pendingInitializers,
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
			prefetchEditingCodeOnIntent( loadEditingCode );
		} );
	} );
}
