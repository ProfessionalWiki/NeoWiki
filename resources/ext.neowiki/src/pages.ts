// The build's entry for ext.neowiki.pages: NeoWiki's own pages, such as Special:Schemas, Schema and Layout pages and
// the Data tab, and the Schema and Layout editors they open. It runs before any of them renders; its exports are no API
// for other extensions.
import { createMwApp } from 'vue';
import { mountNeoWikiApp, onUiStart, registerSubjectCreatorClickHandler } from '@/neowiki';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { registerBuiltInAttributesEditors } from '@/presentation/builtInAttributesEditors.ts';
import type { SchemaName } from '@/domain/Schema.ts';
import type { LayoutName } from '@/domain/Layout.ts';
import { SchemaDeserializer } from '@/persistence/SchemaDeserializer.ts';
import { LayoutDeserializer } from '@/persistence/LayoutDeserializer.ts';
import { MediaWikiPageSaver } from '@/persistence/MediaWikiPageSaver.ts';
import type { ConfigEditorJsConfig } from '@/components/ConfigEditor/configEditing.ts';
import SchemaDisplay from '@/components/SchemaDisplay/SchemaDisplay.vue';
import LayoutDisplay from '@/components/LayoutDisplay/LayoutDisplay.vue';
import SchemasPage from '@/components/SchemasPage/SchemasPage.vue';
import SubjectsPage from '@/components/SubjectsPage/SubjectsPage.vue';
import ViolationsPage from '@/components/ViolationsPage/ViolationsPage.vue';
import LayoutsPage from '@/components/LayoutsPage/LayoutsPage.vue';
import MappingsPage from '@/components/MappingsPage/MappingsPage.vue';
import SubjectsManagerPage from '@/components/SubjectsManager/SubjectsManagerPage.vue';
import CreateSubjectPage from '@/components/CreateSubjectPage/CreateSubjectPage.vue';
import OverviewPage from '@/components/OverviewPage/OverviewPage.vue';
import ConfigEditor from '@/components/ConfigEditor/ConfigEditor.vue';

export { default as SchemaEditorDialog } from '@/components/SchemaEditor/SchemaEditorDialog.vue';
export { default as SchemaCreatorDialog } from '@/components/SchemaCreator/SchemaCreatorDialog.vue';
// useSortable loads it for the lists these pages and editors sort.
export { default as Sortable } from 'sortablejs';

/**
 * Wikitext can give an element any id or class, but not a data-mw-* attribute.
 */
function findMount( app: string ): HTMLElement | null {
	return document.querySelector( `[data-mw-neowiki-app="${ app }"]` );
}

async function initializeSchemaDisplay(): Promise<void> {
	const schemaDisplay = findMount( 'schema-display' );

	if ( schemaDisplay !== null ) {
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
		mountNeoWikiApp( app, schemaDisplay );
	}
}

function initializeSchemasPage(): void {
	const schemasPage = findMount( 'schemas' );

	if ( schemasPage !== null ) {
		const app = createMwApp( SchemasPage, { notices: NeoWikiExtension.getInstance().getSchemasNotices() } );
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, schemasPage );
	}
}

function initializeViolationsPage(): void {
	const violationsPage = findMount( 'violations' );

	if ( violationsPage !== null ) {
		const app = createMwApp( ViolationsPage, { initialSchema: violationsPage.dataset.mwNeowikiSchema ?? null } );
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, violationsPage );
	}
}

function initializeSubjectsPage(): void {
	const subjectsPage = findMount( 'subjects' );

	if ( subjectsPage !== null ) {
		const initialSchema = subjectsPage.dataset.mwNeowikiSchema ?? null;

		const app = createMwApp( SubjectsPage, { initialSchema } );
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, subjectsPage );
	}
}

async function initializeLayoutDisplay(): Promise<void> {
	const layoutDisplay = findMount( 'layout-display' );

	if ( layoutDisplay !== null ) {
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
		mountNeoWikiApp( app, layoutDisplay );
	}
}

function initializeLayoutsPage(): void {
	const layoutsPage = findMount( 'layouts' );

	if ( layoutsPage !== null ) {
		const app = createMwApp( LayoutsPage );
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, layoutsPage );
	}
}

function initializeMappingsPage(): void {
	const mappingsPage = findMount( 'mappings' );

	if ( mappingsPage !== null ) {
		const app = createMwApp( MappingsPage );
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, mappingsPage );
	}
}

function initializeSubjectsManagerPage(): void {
	const subjectsManager = findMount( 'manage-subjects' );

	if ( subjectsManager !== null ) {
		const app = createMwApp( SubjectsManagerPage );
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, subjectsManager );
		registerSubjectCreatorClickHandler( NeoWikiExtension.getInstance().getPinia() );
	}
}

function initializeCreateSubjectPage(): void {
	const createSubjectPage = findMount( 'create-subject' );

	if ( createSubjectPage !== null ) {
		const schemaName = createSubjectPage.dataset.mwNeowikiSchema;

		const app = createMwApp( CreateSubjectPage, { schemaName } );
		app.use( NeoWikiServices );
		mountNeoWikiApp( app, createSubjectPage );
	}
}

function initializeOverviewPage(): void {
	const overviewPage = findMount( 'overview' );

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
	const configEditor = findMount( 'config-editor' );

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

registerBuiltInAttributesEditors( NeoWikiExtension.getInstance().getTypeSpecificComponentRegistry() );

// One onUiStart each, so that one that throws leaves the others running.
[
	initializeSchemaDisplay,
	initializeLayoutDisplay,
	initializeSchemasPage,
	initializeSubjectsPage,
	initializeViolationsPage,
	initializeLayoutsPage,
	initializeMappingsPage,
	initializeSubjectsManagerPage,
	initializeCreateSubjectPage,
	initializeOverviewPage,
	initializeConfigEditor,
].forEach( ( initialize ) => onUiStart( initialize ) );
