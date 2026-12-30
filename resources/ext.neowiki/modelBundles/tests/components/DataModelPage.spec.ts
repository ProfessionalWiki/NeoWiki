import { DOMWrapper, enableAutoUnmount, flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import DataModelPage from '../../src/components/DataModelPage.vue';
import { ModelBundleService } from '../../src/ModelBundleServices.ts';
import type { InstallRecord } from '../../src/application/InstallRecord.ts';
import { newSchema } from '@/TestHelpers.ts';
import { chooseFromMenu, createI18nMock, setupMwMock } from '../../../tests/VueTestHelpers.ts';
import { InMemoryDataModel } from '../application/InMemoryDataModel.ts';
import { found, installed, subjectEntry } from '../application/builders.ts';

const downloads = vi.hoisted( () => [] as { fileName: string; content: string }[] );

vi.mock( '@/presentation/downloadFile.ts', () => ( {
	downloadFile: ( fileName: string, content: string ) => downloads.push( { fileName, content } ),
} ) );

const reloadPage = vi.hoisted( () => vi.fn() );

// jsdom cannot reload a page.
vi.mock( '../../src/presentation/setupHistory.ts', async ( importOriginal ) => ( {
	...await importOriginal<object>(),
	reloadPage,
} ) );

enableAutoUnmount( afterEach );

const FEMALE_ID = 's1demo1aaaaaaa1';
const MALE_ID = 's1demo1aaaaaaa2';
const COMPOSER_ID = 's1demo1aaaaaaa9';
const FEMALE = subjectEntry( { label: 'female' } );
const MALE = subjectEntry( { label: 'male' } );
const GENDER_TYPES = newSchema( { title: 'Gender Types' } );
const PLAIN_FILE = JSON.stringify( { schemas: { 'Gender Types': { propertyDefinitions: {} } } } );

let wiki: InMemoryDataModel;

// Why the next page save fails, if it does.
let pageSaveFailure: string | null = null;

// Whether a user who may install bundles may also delete pages, which uninstalling takes.
let mayDelete = true;

function vocabularies( overrides: Partial<InstallRecord> = {} ): InstallRecord {
	return installed(
		[ [ FEMALE_ID, FEMALE ], [ MALE_ID, MALE ] ],
		[ GENDER_TYPES ],
		{ version: '1.0', description: 'Controlled lists', ...overrides },
	);
}

/**
 * What Special:DataModel tells the setup: of a wiki that has a data model, whose settings this user may change.
 */
const SETUP = {
	wikiHasSchemas: true,
	wikiHasSubjects: true,
	canEditSettings: true,
	settings: {
		revisionId: 7,
		pageValues: { subjectFirst: null, dataLanguages: null, enforceValidation: true, autoRenderMainSubject: null },
		localSettingsValues: { subjectFirst: false, dataLanguages: [], enforceValidation: false, autoRenderMainSubject: true },
	},
};

const savedPages = vi.hoisted( () => [] as { page: string; source: string }[] );

function mockMw( config: Record<string, unknown> = {} ): void {
	setupMwMock( {
		functions: [ 'msg', 'message', 'config', 'util', 'language' ],
		messages: { 'colon-separator': ': ', 'comma-separator': ', ' },
		config: { wgServerName: 'wiki.example.org', wgNeoWikiModelBundlesSetup: SETUP, ...config },
	} );
}

async function mountPage( mayInstall = true, view: string | null = null, bundle: string | null = null ): Promise<VueWrapper> {
	const wrapper = mount( DataModelPage, {
		props: { view, bundle },
		attachTo: document.body,
		global: {
			plugins: [ createPinia() ],
			mocks: { $i18n: createI18nMock() },
			provide: {
				[ ModelBundleService.DataModelRepository ]: wiki,
				[ ModelBundleService.InstallRecordRepository ]: wiki,
				[ ModelBundleService.ModelBundlePermissionHints ]: {
					canInstallModelBundles: async () => mayInstall,
					canUninstallModelBundles: async () => mayInstall && mayDelete,
				},
				[ ModelBundleService.PageSaver ]: {
					saveRevision: async ( page: string, source: string ) => {
						if ( pageSaveFailure !== null ) {
							return { success: false, message: pageSaveFailure };
						}

						savedPages.push( { page, source } );
						wiki.writes.push( `save page:${ page }` );
						return { success: true, revisionId: 8, source };
					},
				},
			},
			stubs: { CdxIcon: true, teleport: true },
		},
	} );
	await flushPromises();

	return wrapper;
}

/** The input of the checkbox whose label reads as given. */
function checkboxLabelled( wrapper: VueWrapper, label: string ): DOMWrapper<HTMLInputElement> {
	const checkbox = wrapper.findAll( '.cdx-checkbox' ).find( ( candidate ) => candidate.find( '.cdx-label__label__text' ).text() === label );

	expect( checkbox, `checkbox ${ label }` ).toBeDefined();
	return checkbox!.find<HTMLInputElement>( 'input' );
}

function itemRow( wrapper: VueWrapper, name: string ): DOMWrapper<Element> {
	const row = wrapper.findAll( '.ext-neowiki-item-list tbody tr' ).find( ( candidate ) => candidate.find( '.ext-neowiki-item-list__name' ).text() === name );

	expect( row, `row ${ name }` ).toBeDefined();
	return row!;
}

function rowCheckbox( wrapper: VueWrapper, name: string ): DOMWrapper<HTMLInputElement> {
	return itemRow( wrapper, name ).find<HTMLInputElement>( 'input[type="checkbox"]' );
}

/**
 * The rows of the table of what stays: each item's name and why it stays.
 */
function stayRows( wrapper: VueWrapper ): string[][] {
	return wrapper.findAll( '.ext-neowiki-staying-items tbody tr' ).map( ( row ) => [
		row.find( '.ext-neowiki-staying-items__name' ).text(),
		row.find( '.ext-neowiki-staying-items__why' ).text(),
	] );
}

// jsdom has no file chooser, so the choice is put on the input as a browser would put it there.
async function chooseFile( wrapper: VueWrapper, content: string, fileName = 'schemas.json' ): Promise<void> {
	const input = wrapper.find<HTMLInputElement>( 'input[type="file"]' );
	Object.defineProperty( input.element, 'files', {
		value: [ new File( [ content ], fileName, { type: 'application/json' } ) ],
		configurable: true,
	} );
	await input.trigger( 'change' );
	await flushPromises();
}

function button( wrapper: VueWrapper | DOMWrapper<Element>, label: string ): DOMWrapper<HTMLButtonElement> {
	const found = wrapper.findAll<HTMLButtonElement>( 'button' ).find( ( candidate ) => candidate.text() === label );

	expect( found ).toBeDefined();
	return found!;
}

/**
 * For each bundle of the preview, what marks it as required by others, or null.
 */
function requiredMarks( wrapper: VueWrapper ): ( string | null )[] {
	return wrapper.findAll( '.ext-neowiki-bundle-plans__bundle' ).map( ( bundle ) => {
		const mark = bundle.find( '.ext-neowiki-bundle-plans__required' );
		return mark.exists() ? mark.text() : null;
	} );
}

async function choosePlainExport( wrapper: VueWrapper ): Promise<void> {
	await wrapper.find( '.ext-neowiki-bundle-export input[type="radio"][value="plain"]' ).setValue( true );
}

function exportLink( wrapper: VueWrapper ): DOMWrapper<Element> | undefined {
	return wrapper.findAll( '.ext-neowiki-data-model__toolbar a' ).find( ( link ) => link.text() === 'neowiki-bundle-export-title' );
}

function hasButton( wrapper: VueWrapper, label: string ): boolean {
	return wrapper.findAll( 'button' ).some( ( candidate ) => candidate.text() === label );
}

async function click( wrapper: VueWrapper | DOMWrapper<Element>, label: string ): Promise<void> {
	await button( wrapper, label ).trigger( 'click' );
	await flushPromises();
}

async function updateFromFile( wrapper: VueWrapper ): Promise<void> {
	await chooseFromMenu( wrapper, 'neowiki-bundle-more-actionsVocabularies', 'neowiki-bundle-update-from-file' );
	await flushPromises();
}

/**
 * Each installed bundle's row: its name, version and source.
 */
function bundleRows( wrapper: VueWrapper ): string[][] {
	return wrapper.findAll( '.ext-neowiki-bundle-row' ).map(
		( row ) => row.findAll( '.ext-neowiki-bundle-summary__name, .ext-neowiki-bundle-summary__version, .ext-neowiki-bundle-summary__detail' )
			.map( ( part ) => part.text() ),
	);
}

function headings( wrapper: VueWrapper ): string[] {
	return wrapper.findAll( '.ext-neowiki-installed-bundles__heading' ).map( ( heading ) => heading.text() );
}

/**
 * What the page says it lacks: the title, any explanation, and what it offers to do about it.
 */
function emptyState( wrapper: VueWrapper ): string[] {
	return wrapper.findAll(
		'.ext-neowiki-data-model-empty-state__title, .ext-neowiki-data-model-empty-state__description, .ext-neowiki-data-model-empty-state .cdx-button',
	).map( ( part ) => part.text() );
}

function toolbarButtons( wrapper: VueWrapper ): string[] {
	return wrapper.findAll( '.ext-neowiki-data-model__toolbar .cdx-button' ).map( ( candidate ) => candidate.text() );
}

function activeTab( wrapper: VueWrapper ): string {
	return wrapper.find( '[role="tab"][aria-selected="true"]' ).text();
}

async function openTab( wrapper: VueWrapper, label: string ): Promise<void> {
	const tab = wrapper.findAll( '[role="tab"]' ).find( ( candidate ) => candidate.text() === label );

	expect( tab, `tab ${ label }` ).toBeDefined();
	await tab!.trigger( 'click' );
	await flushPromises();
}

/**
 * Each listed item: what it is called, a Subject's Schema, and what this wiki did to it, if anything.
 */
function listedItems( wrapper: VueWrapper ): string[][] {
	return wrapper.findAll( '.ext-neowiki-item-list tbody tr' ).map( cellsOf );
}

/**
 * Each section of the list: its heading, and its items as {@link listedItems} gives them.
 */
function listedSections( wrapper: VueWrapper ): [ string, string[][] ][] {
	return wrapper.findAll( '.ext-neowiki-item-list__section' ).map( ( section ) => [
		section.find( '.ext-neowiki-item-list__heading' ).text(),
		section.findAll( 'tbody tr' ).map( cellsOf ),
	] );
}

function cellsOf( row: DOMWrapper<Element> ): string[] {
	return row.findAll( 'th, td' ).map( ( cell ) => cell.text() );
}

function columnHeaders( wrapper: VueWrapper ): string[][] {
	return wrapper.findAll( '.ext-neowiki-item-list__section' ).map(
		( section ) => section.findAll( 'thead th' ).map( ( header ) => header.text() ),
	);
}

function listHeadingLevel( wrapper: VueWrapper ): string {
	return wrapper.find( '.ext-neowiki-item-list__heading' ).element.tagName;
}

function bundleFile( version: string, subjects: Record<string, unknown> ): string {
	return JSON.stringify( {
		bundle: { name: 'Vocabularies', version },
		schemas: { 'Gender Types': { description: 'TestSchema description', propertyDefinitions: {} } },
		subjects,
	} );
}

describe( 'DataModelPage', () => {

	afterEach( () => {
		vi.unstubAllGlobals();
	} );

	beforeEach( () => {
		// jsdom has no scrolling, which Codex's tabs use to bring the active tab into view.
		Element.prototype.scrollBy = vi.fn();
		mockMw();
		setActivePinia( createPinia() );
		downloads.length = 0;
		savedPages.length = 0;
		pageSaveFailure = null;
		mayDelete = true;
		wiki = new InMemoryDataModel().withSchemas( GENDER_TYPES, newSchema( { title: 'Person' } ) );
		wiki.withSubject( FEMALE_ID, FEMALE ).withSubject( MALE_ID, subjectEntry( { label: 'male (edited)' } ) );
		wiki.layouts.set( 'Person card', { schema: 'Person', type: 'infobox' } );
		wiki.mappings.set( 'EDM', { version: 1, schemas: {} } );
		wiki.records = [ vocabularies() ];
	} );

	it( 'shows each installed model bundle with its version and its source', async () => {
		const wrapper = await mountPage();

		expect( bundleRows( wrapper ) ).toEqual( [ [ 'Vocabularies', '1.0', 'neowiki-bundle-installed-from-file' ] ] );
	} );

	it( 'names the host a bundle was installed from', async () => {
		wiki.records = [ vocabularies( { source: 'https://example.org/vocabularies.json' } ) ];
		vi.stubGlobal( 'fetch', async () => new Response( bundleFile( '1.0', {} ) ) );

		const wrapper = await mountPage();

		expect( bundleRows( wrapper ) ).toEqual( [ [ 'Vocabularies', '1.0', 'neowiki-bundle-installed-fromexample.org' ] ] );
	} );

	it( 'links each bundle to its page', async () => {
		const wrapper = await mountPage();

		expect( wrapper.find( '.ext-neowiki-bundle-row .ext-neowiki-bundle-summary__name' ).attributes( 'href' ) ).toBe( '/wiki/Special:DataModel/bundle/Vocabularies' );
	} );

	describe( 'the page of a bundle', () => {

		function mountBundlePage( name = 'Vocabularies', mayInstall = true ): Promise<VueWrapper> {
			return mountPage( mayInstall, 'bundle', name );
		}

		it( 'gives the bundle\'s version and description', async () => {
			const wrapper = await mountBundlePage();

			expect( [ wrapper.find( '.ext-neowiki-bundle-page__version' ).text(), wrapper.find( '.ext-neowiki-bundle-page__description' ).text() ] )
				.toEqual( [ 'neowiki-bundle-page-version1.0', 'Controlled lists' ] );
		} );

		it( 'offers its menu only to a user who may install', async () => {
			const wrapper = await mountBundlePage( 'Vocabularies', false );

			expect( wrapper.find( 'button[aria-label="neowiki-bundle-more-actionsVocabularies"]' ).exists() ).toBe( false );
		} );

		it( 'opens the bundle\'s install record from its menu', async () => {
			const wrapper = await mountBundlePage();
			vi.stubGlobal( 'location', { href: '' } );

			await chooseFromMenu( wrapper, 'neowiki-bundle-more-actionsVocabularies', 'neowiki-bundle-install-details' );

			expect( location.href ).toBe( '/wiki/MediaWiki:NeoWiki/Model bundles/Vocabularies.json' );
		} );

		it( 'opens on what this wiki changed of the bundle', async () => {
			const wrapper = await mountBundlePage();

			expect( listedItems( wrapper ) ).toEqual( [ [ 'male (edited)', 'Gender Types', 'neowiki-bundle-state-changed' ] ] );
		} );

		it( 'lists all the bundle holds in a section per type, Subjects with their Schema, on asking', async () => {
			const wrapper = await mountBundlePage();

			await click( wrapper, 'neowiki-bundle-contents-all' );

			expect( listedSections( wrapper ) ).toEqual( [
				[ 'neowiki-bundle-type-schema', [ [ 'Gender Types', '' ] ] ],
				[ 'neowiki-bundle-type-subject', [
					[ 'female', 'Gender Types', '' ],
					[ 'male (edited)', 'Gender Types', 'neowiki-bundle-state-changed' ],
				] ],
			] );
		} );

		it( 'heads the columns of each section of the bundle\'s contents', async () => {
			const wrapper = await mountBundlePage();

			await click( wrapper, 'neowiki-bundle-contents-all' );

			expect( columnHeaders( wrapper ) ).toEqual( [
				[ 'neowiki-bundle-column-name', 'neowiki-bundle-column-state' ],
				[ 'neowiki-bundle-column-name', 'neowiki-bundle-column-schema', 'neowiki-bundle-column-state' ],
			] );
		} );

		it( 'heads the sections of the bundle\'s contents one level below Contents', async () => {
			const wrapper = await mountBundlePage();

			expect( listHeadingLevel( wrapper ) ).toBe( 'H3' );
		} );

		it( 'keeps the focus on the list it shows all of', async () => {
			const wrapper = await mountBundlePage();

			await click( wrapper, 'neowiki-bundle-contents-show-all' );

			expect( document.activeElement?.textContent?.trim() ).toBe( 'neowiki-bundle-contents-all' );
		} );

		it( 'tells how many items are as the bundle installed them, and lists them on asking', async () => {
			const wrapper = await mountBundlePage();
			const more = wrapper.find( '.ext-neowiki-bundle-page__more' ).text();

			await click( wrapper, 'neowiki-bundle-contents-show-all' );

			expect( [ more, listedItems( wrapper ).length ] ).toEqual( [ expect.stringContaining( 'neowiki-bundle-contents-more2' ), 3 ] );
		} );

		it( 'lists all the bundle holds when this wiki changed none of it', async () => {
			wiki.withSubject( MALE_ID, MALE );
			const wrapper = await mountBundlePage();

			expect( listedItems( wrapper ).map( ( [ name ] ) => name ) ).toEqual( [ 'Gender Types', 'female', 'male' ] );
		} );

		it( 'links each item of the bundle to its page', async () => {
			const wrapper = await mountBundlePage();

			await click( wrapper, 'neowiki-bundle-contents-all' );

			expect( wrapper.findAll( '.ext-neowiki-item-list a' ).map( ( link ) => link.attributes( 'href' ) ) ).toEqual( [
				'/wiki/Schema:Gender Types',
				`/wiki/Special:Subject/${ FEMALE_ID }`,
				`/wiki/Special:Subject/${ MALE_ID }`,
			] );
		} );

		it( 'links no Subject this wiki deleted', async () => {
			wiki.subjects.delete( MALE_ID );
			const wrapper = await mountBundlePage();

			expect( wrapper.find( '.ext-neowiki-item-list a' ).exists() ).toBe( false );
		} );

		it( 'lists a Subject this wiki deleted by its recorded label, under its recorded Schema', async () => {
			wiki.subjects.delete( MALE_ID );
			const wrapper = await mountBundlePage();

			expect( listedItems( wrapper ) ).toEqual( [ [ 'male', 'Gender Types', 'neowiki-bundle-state-deleted' ] ] );
		} );

		it( 'offers to update from the URL the bundle was installed from once another version is there', async () => {
			wiki.records = [ vocabularies( { source: 'https://example.org/vocabularies.json' } ) ];
			vi.stubGlobal( 'fetch', async () => new Response( bundleFile( '1.1', {} ) ) );
			const wrapper = await mountBundlePage();

			await click( wrapper, 'neowiki-bundle-update-from-source' );

			expect( wrapper.find( '.ext-neowiki-bundle-install__title' ).text() ).toBe( 'neowiki-bundle-update-to-version1.1' );
		} );

		it( 'reads the bundle\'s source once', async () => {
			wiki.records = [ vocabularies( { source: 'https://example.org/vocabularies.json' } ) ];
			const fetched = vi.fn( async () => new Response( bundleFile( '1.1', {} ) ) );
			vi.stubGlobal( 'fetch', fetched );

			await mountBundlePage();

			expect( fetched ).toHaveBeenCalledOnce();
		} );

		it( 'reads no other bundle\'s source', async () => {
			wiki.records = [ vocabularies(), vocabularies( { name: 'Agents', source: 'https://example.org/agents.json' } ) ];
			const fetched = vi.fn();
			vi.stubGlobal( 'fetch', fetched );

			await mountBundlePage();

			expect( fetched ).not.toHaveBeenCalled();
		} );

		it( 'opens on what could not be read too, counting it out of what is as the bundle installed it', async () => {
			wiki.unreadable.add( `subject:${ FEMALE_ID }` );

			const wrapper = await mountBundlePage();

			expect( [ listedItems( wrapper ), wrapper.find( '.ext-neowiki-bundle-page__more' ).text() ] ).toEqual( [
				[ [ 'female', 'Gender Types', 'neowiki-bundle-status-unreadable' ], [ 'male (edited)', 'Gender Types', 'neowiki-bundle-state-changed' ] ],
				expect.stringContaining( 'neowiki-bundle-contents-more1' ),
			] );
		} );

		it( 'leads back to the bundle\'s page after an update started there', async () => {
			wiki.records = [ vocabularies( { source: 'https://example.org/vocabularies.json' } ) ];
			vi.stubGlobal( 'fetch', async () => new Response( bundleFile( '1.1', {
				[ FEMALE_ID ]: { label: 'female', schema: 'Gender Types', statements: {} },
				[ MALE_ID ]: { label: 'male', schema: 'Gender Types', statements: {} },
			} ) ) );
			const wrapper = await mountBundlePage();
			await click( wrapper, 'neowiki-bundle-update-from-source' );

			await click( wrapper, 'neowiki-bundle-update-button' );

			expect( hasButton( wrapper, 'neowiki-bundle-back-to-bundleVocabularies' ) ).toBe( true );
		} );

		it( 'says why when the installed bundles cannot be read', async () => {
			vi.spyOn( wiki, 'getInstallRecords' ).mockRejectedValue( new Error( 'The API is down' ) );

			const wrapper = await mountBundlePage();

			expect( wrapper.find( '.cdx-message--error' ).text() ).toBe( 'The API is down' );
		} );

		it( 'says that this wiki has no bundle of the name', async () => {
			const wrapper = await mountBundlePage( 'Unknown' );

			expect( wrapper.find( '.cdx-message--warning' ).text() ).toBe( 'neowiki-bundle-not-installedUnknown' );
		} );

	} );

	it( 'lists, as this wiki\'s, the Schemas, Layouts and Mappings no bundle holds', async () => {
		const wrapper = await mountPage();

		await click( wrapper, 'neowiki-bundle-unowned-show' );

		expect( listedSections( wrapper ) ).toEqual( [
			[ 'neowiki-bundle-type-schema', [ [ 'Person' ] ] ],
			[ 'neowiki-bundle-type-layout', [ [ 'Person card' ] ] ],
			[ 'neowiki-bundle-type-mapping', [ [ 'EDM' ] ] ],
		] );
	} );

	it( 'heads no column of what no bundle holds, which it lists by name alone', async () => {
		const wrapper = await mountPage();

		await click( wrapper, 'neowiki-bundle-unowned-show' );

		expect( columnHeaders( wrapper ) ).toEqual( [ [], [], [] ] );
	} );

	it( 'heads the sections of what no bundle holds one level below their heading', async () => {
		const wrapper = await mountPage();

		await click( wrapper, 'neowiki-bundle-unowned-show' );

		expect( listHeadingLevel( wrapper ) ).toBe( 'H4' );
	} );

	it( 'counts the Schemas, Layouts and Mappings no bundle holds', async () => {
		const wrapper = await mountPage();

		expect( wrapper.find( '.ext-neowiki-installed-bundles__unowned-line' ).text() )
			.toContain( 'neowiki-bundle-unownedneowiki-bundle-count-schemas11, neowiki-bundle-count-layouts11 and neowiki-bundle-count-mappings113' );
	} );

	it( 'tells of another version at the URL a bundle was installed from, and updates from there', async () => {
		wiki.records = [ vocabularies( { source: 'https://example.org/vocabularies.json' } ) ];
		vi.stubGlobal( 'fetch', async () => new Response( bundleFile( '1.1', {} ) ) );
		const wrapper = await mountPage();

		expect( [ headings( wrapper ), bundleRows( wrapper )[ 0 ][ 1 ] ] )
			.toEqual( [ [ 'neowiki-bundle-updates-heading', 'neowiki-bundle-unowned-heading' ], 'neowiki-bundle-row-version-update1.01.1' ] );

		await click( wrapper, 'neowiki-bundle-update-from-source' );

		expect( wrapper.find( '.ext-neowiki-bundle-install__title' ).text() ).toBe( 'neowiki-bundle-update-title-versionVocabularies1.1' );
	} );

	it( 'offers the updates found while the install view was open, once it closes', async () => {
		mockMw( { wgNeoWikiModelBundleCatalogs: [ 'https://example.org/catalog.json' ] } );
		wiki.records = [ vocabularies( { source: 'https://example.org/vocabularies.json' } ) ];
		vi.stubGlobal( 'fetch', async () => new Response( bundleFile( '1.1', {} ) ) );
		let deliver = (): void => undefined;
		vi.spyOn( wiki, 'getInstallRecords' ).mockImplementationOnce( () => new Promise( ( resolve ) => {
			deliver = () => resolve( wiki.records );
		} ) );
		const wrapper = await mountPage();
		await click( wrapper, 'neowiki-bundle-install-button' );
		deliver();
		await flushPromises();

		await click( wrapper, 'cancel' );

		expect( headings( wrapper ) ).toContain( 'neowiki-bundle-updates-heading' );
	} );

	it( 'offers no update of a bundle just updated while its source is checked again', async () => {
		wiki.records = [ vocabularies( { source: 'https://example.org/vocabularies.json' } ) ];
		vi.stubGlobal( 'fetch', async () => new Response( bundleFile( '1.1', {
			[ FEMALE_ID ]: { label: 'female', schema: 'Gender Types', statements: {} },
			[ MALE_ID ]: { label: 'male', schema: 'Gender Types', statements: {} },
		} ) ) );
		const wrapper = await mountPage();
		await click( wrapper, 'neowiki-bundle-update-from-source' );
		await click( wrapper, 'neowiki-bundle-update-button' );
		vi.stubGlobal( 'fetch', () => new Promise( () => {
			// The source answers no more.
		} ) );

		await click( wrapper, 'neowiki-bundle-back' );

		expect( hasButton( wrapper, 'neowiki-bundle-update-from-source' ) ).toBe( false );
	} );

	it( 'links no source on the bundle\'s page, and offers no update from it, for a record whose source is no web address', async () => {
		// eslint-disable-next-line no-script-url
		wiki.records = [ vocabularies( { source: 'javascript:alert( 1 )' } ) ];
		const fetched = vi.fn();
		vi.stubGlobal( 'fetch', fetched );
		const wrapper = await mountPage( true, 'bundle', 'Vocabularies' );

		// eslint-disable-next-line no-script-url
		expect( wrapper.findAll( '.ext-neowiki-bundle-page a' ).map( ( link ) => link.attributes( 'href' ) ) ).not.toContain( 'javascript:alert( 1 )' );
		expect( hasButton( wrapper, 'neowiki-bundle-update-from-source' ) ).toBe( false );
		expect( fetched ).not.toHaveBeenCalled();
	} );

	it( 'reads a bundle only from a web address', async () => {
		const fetched = vi.fn();
		vi.stubGlobal( 'fetch', fetched );
		const wrapper = await mountPage();

		await click( wrapper, 'neowiki-bundle-install-button' );
		await wrapper.find( 'input[type="url"]' ).setValue( 'data:application/json,{"schemas":{"A":{"propertyDefinitions":{}}}}' );
		await click( wrapper, 'neowiki-bundle-source-url-button' );

		expect( wrapper.find( '.cdx-message--error' ).text() ).toBe( 'neowiki-bundle-url-not-web' );
		expect( fetched ).not.toHaveBeenCalled();
	} );

	it( 'says when a URL cannot be read, pointing to the file instead', async () => {
		vi.stubGlobal( 'fetch', async () => {
			throw new TypeError( 'Failed to fetch' );
		} );
		const wrapper = await mountPage();

		await click( wrapper, 'neowiki-bundle-install-button' );
		await wrapper.find( 'input[type="url"]' ).setValue( 'https://example.org/vocabularies.json' );
		await click( wrapper, 'neowiki-bundle-source-url-button' );

		expect( wrapper.find( '.cdx-message--error' ).text() ).toBe( 'neowiki-bundle-url-unreachable' );
	} );

	it.each( [
		[ 'another bundle', { bundle: { name: 'Agents', version: '1.1' }, schemas: { Agent: { propertyDefinitions: {} } } } ],
		[ 'no version', { bundle: { name: 'Vocabularies' }, schemas: { 'Gender Types': { propertyDefinitions: {} } } } ],
	] )( 'tells of no other version when the file at the source has %s', async ( _case, file ) => {
		wiki.records = [ vocabularies( { source: 'https://example.org/vocabularies.json' } ) ];
		vi.stubGlobal( 'fetch', async () => new Response( JSON.stringify( file ) ) );

		const wrapper = await mountPage();

		expect( headings( wrapper ) ).not.toContain( 'neowiki-bundle-updates-heading' );
	} );

	it( 'checks a bundle\'s source for another version only for a user who may install', async () => {
		wiki.records = [ vocabularies( { source: 'https://example.org/vocabularies.json' } ) ];
		const fetched = vi.fn();
		vi.stubGlobal( 'fetch', fetched );

		await mountPage( false );

		expect( fetched ).not.toHaveBeenCalled();
	} );

	it( 'offers to install and update model bundles only to a user who may', async () => {
		const wrapper = await mountPage( false );

		expect( hasButton( wrapper, 'neowiki-bundle-install-button' ) ).toBe( false );
		expect( wrapper.find( '.ext-neowiki-bundle-actions' ).exists() ).toBe( false );
		expect( exportLink( wrapper ) ).toBeDefined();
	} );

	it( 'installs a model bundle from a file and lists it afterwards', async () => {
		wiki.records = [];
		wiki.subjects.clear();
		const wrapper = await mountPage();

		await click( wrapper, 'neowiki-bundle-install-button' );
		await chooseFile( wrapper, bundleFile( '1.0', { [ FEMALE_ID ]: { label: 'female', schema: 'Gender Types', statements: {} } } ) );
		await click( wrapper, 'neowiki-bundle-install-button' );

		expect( wiki.writes ).toEqual( [ `create subject:${ FEMALE_ID }` ] );
		expect( wrapper.find( '.ext-neowiki-install-results .cdx-message--success' ).text() )
			.toBe( 'neowiki-bundle-installedVocabularies: neowiki-bundle-count-created1' );

		await click( wrapper, 'neowiki-bundle-back' );

		expect( bundleRows( wrapper )[ 0 ][ 0 ] ).toBe( 'Vocabularies' );
	} );

	it( 'warns that an install wrote not every item, saying how many it did not', async () => {
		wiki.records = [];
		wiki.subjects.clear();
		wiki.failingWrites.set( `subject:${ FEMALE_ID }`, 'The page is protected' );
		const wrapper = await mountPage();

		await click( wrapper, 'neowiki-bundle-install-button' );
		await chooseFile( wrapper, bundleFile( '1.0', { [ FEMALE_ID ]: { label: 'female', schema: 'Gender Types', statements: {} } } ) );
		await click( wrapper, 'neowiki-bundle-install-button' );

		const warning = wrapper.find( '.ext-neowiki-install-results .cdx-message--warning' );
		expect( [ warning.text().includes( 'neowiki-bundle-installedVocabularies' ), warning.text().includes( 'neowiki-bundle-not-written1' ) ] )
			.toEqual( [ true, true ] );
	} );

	it( 'tells, after what it wrote, that it could not record the bundle as installed', async () => {
		wiki.records = [];
		wiki.failingWrites.set( 'record', 'Edit conflict' );
		const wrapper = await mountPage();

		await click( wrapper, 'neowiki-bundle-install-button' );
		await chooseFile( wrapper, bundleFile( '1.0', {} ) );
		await click( wrapper, 'neowiki-bundle-install-button' );

		expect( wrapper.find( '.ext-neowiki-install-results .cdx-message--error' ).text() )
			.toBe( 'neowiki-bundle-record-failedVocabulariesEdit conflict' );
		expect( wrapper.find( '.ext-neowiki-install-results .cdx-message--success' ).exists() ).toBe( false );
	} );

	it( 'heads the view as an update when the file chosen to install holds an installed bundle', async () => {
		const wrapper = await mountPage();

		await click( wrapper, 'neowiki-bundle-install-button' );
		await chooseFile( wrapper, bundleFile( '1.1', {} ) );

		expect( wrapper.find( '.ext-neowiki-bundle-install__title' ).text() ).toBe( 'neowiki-bundle-update-title-versionVocabularies1.1' );
	} );

	it( 'names the bundle of a file that names none after the file', async () => {
		wiki.records = [];
		const wrapper = await mountPage();

		await click( wrapper, 'neowiki-bundle-install-button' );
		await chooseFile( wrapper, PLAIN_FILE, 'gender-types.json' );

		expect( ( wrapper.find( '.ext-neowiki-bundle-install__summary input' ).element as HTMLInputElement ).value ).toBe( 'gender-types' );
	} );

	describe( 'with nothing to do', () => {

		// Another bundle has its only item.
		const OWNED_ELSEWHERE = JSON.stringify( { bundle: { name: 'Others', version: '1' }, schemas: { 'Gender Types': { propertyDefinitions: {} } } } );

		const SAME_VERSION = JSON.stringify( {
			...JSON.parse( bundleFile( '1.0', {
				[ FEMALE_ID ]: { label: 'female', schema: 'Gender Types', statements: {} },
				[ MALE_ID ]: { label: 'male', schema: 'Gender Types', statements: {} },
			} ) ),
			bundle: { name: 'Vocabularies', version: '1.0', description: 'Controlled lists' },
		} );

		async function chooseInstall( file: string ): Promise<VueWrapper> {
			const wrapper = await mountPage();
			await click( wrapper, 'neowiki-bundle-install-button' );
			await chooseFile( wrapper, file );
			return wrapper;
		}

		it( 'offers no install of a bundle none of whose items can be written', async () => {
			const wrapper = await chooseInstall( OWNED_ELSEWHERE );

			expect( hasButton( wrapper, 'neowiki-bundle-install-button' ) ).toBe( false );
		} );

		it( 'says that nothing in the bundle can be installed, and why for each item', async () => {
			const wrapper = await chooseInstall( OWNED_ELSEWHERE );

			expect( wrapper.find( '.ext-neowiki-bundle-plans .cdx-message--error' ).text() ).toBe( 'neowiki-bundle-installs-nothingOthers' );
			expect( stayRows( wrapper ) ).toContainEqual( [ 'Gender Types', 'neowiki-bundle-conflict-ownedVocabularies' ] );
		} );

		it( 'asks no decision on what cannot be written', async () => {
			const wrapper = await chooseInstall( OWNED_ELSEWHERE );

			expect( wrapper.find( '.ext-neowiki-item-decisions__heading' ).exists() ).toBe( false );
		} );

		it( 'offers no update to the version the wiki has when it would change nothing, saying so', async () => {
			const wrapper = await mountPage();

			await updateFromFile( wrapper );
			await chooseFile( wrapper, SAME_VERSION );

			expect( [ hasButton( wrapper, 'neowiki-bundle-update-button' ), wrapper.find( '.ext-neowiki-bundle-plans .cdx-message' ).text() ] )
				.toEqual( [ false, 'neowiki-bundle-up-to-dateVocabularies' ] );
		} );

	} );

	it( 'keeps asking the name of a file that names no bundle when that name is an installed bundle\'s', async () => {
		const wrapper = await mountPage();

		await click( wrapper, 'neowiki-bundle-install-button' );
		await chooseFile( wrapper, PLAIN_FILE, 'Vocabularies.json' );

		expect( ( wrapper.find( '.ext-neowiki-bundle-install__summary input' ).element as HTMLInputElement ).value ).toBe( 'Vocabularies' );
	} );

	it( 'heads an update from a file without a version by the bundle alone', async () => {
		const wrapper = await mountPage();

		await updateFromFile( wrapper );
		await chooseFile( wrapper, PLAIN_FILE );

		expect( wrapper.find( '.ext-neowiki-bundle-install__title' ).text() ).toBe( 'neowiki-bundle-update-titleVocabularies' );
	} );

	describe( 'deciding on an update', () => {

		// Both this wiki and version 1.1 changed male; female stays as it was.
		const UPDATE = bundleFile( '1.1', {
			[ FEMALE_ID ]: { label: 'female', schema: 'Gender Types', statements: {} },
			[ MALE_ID ]: { label: 'male (1.1)', schema: 'Gender Types', statements: {} },
		} );

		async function chooseUpdate(): Promise<VueWrapper> {
			const wrapper = await mountPage();
			await updateFromFile( wrapper );
			await chooseFile( wrapper, UPDATE );
			return wrapper;
		}

		async function choose( wrapper: VueWrapper, caption: string ): Promise<void> {
			const option = wrapper.findAll( '.ext-neowiki-item-choice__option' )
				.find( ( candidate ) => candidate.find( '.ext-neowiki-item-choice__caption' ).text() === caption );

			expect( option, `choice ${ caption }` ).toBeDefined();
			await option!.find( 'input' ).setValue( true );
		}

		it( 'offers no update until every item that needs a decision has one', async () => {
			const wrapper = await chooseUpdate();
			const before = button( wrapper, 'neowiki-bundle-update-button' ).element.disabled;

			await choose( wrapper, 'neowiki-bundle-choice-version1.1' );

			expect( [ before, button( wrapper, 'neowiki-bundle-update-button' ).element.disabled ] ).toEqual( [ true, false ] );
		} );

		it( 'lists no item it asks a choice on among what stays', async () => {
			const wrapper = await chooseUpdate();

			expect( wrapper.find( '.ext-neowiki-staying-items' ).exists() ).toBe( false );
		} );

		it( 'says how many items are left to choose', async () => {
			const wrapper = await chooseUpdate();

			expect( wrapper.find( '.ext-neowiki-bundle-install__to-choose' ).text() ).toBe( 'neowiki-bundle-to-choose11' );
		} );

		it( 'replaces an item both sides changed with the bundle\'s version when that is chosen', async () => {
			const wrapper = await chooseUpdate();

			await choose( wrapper, 'neowiki-bundle-choice-version1.1' );
			await click( wrapper, 'neowiki-bundle-update-button' );

			expect( wiki.writes.filter( ( write ) => write.includes( MALE_ID ) ) ).toEqual( [ expect.stringContaining( `replace subject:${ MALE_ID }` ) ] );
		} );

		it( 'keeps this wiki\'s version of an item both sides changed when that is chosen', async () => {
			const wrapper = await chooseUpdate();

			await choose( wrapper, 'neowiki-bundle-choice-here' );
			await click( wrapper, 'neowiki-bundle-update-button' );

			expect( wiki.writes.filter( ( write ) => write.includes( MALE_ID ) ) ).toEqual( [] );
		} );

		it( 'heads each item to decide by its name and kind', async () => {
			const wrapper = await chooseUpdate();

			const legend = wrapper.find( '.ext-neowiki-item-choice__legend' );

			expect( [ legend.find( '.ext-neowiki-item-decisions__name' ).text(), legend.find( '.ext-neowiki-item-decisions__kind' ).text() ] )
				.toEqual( [ 'male (1.1)', 'neowiki-bundle-kind-subject-ofGender Types' ] );
		} );

		it( 'puts Cancel before Update', async () => {
			const wrapper = await chooseUpdate();

			expect( wrapper.findAll( '.ext-neowiki-bundle-install__actions button' ).map( ( action ) => action.text() ) )
				.toEqual( [ 'cancel', 'neowiki-bundle-update-button' ] );
		} );

	} );

	it( 'updates the bundle from a file that names none', async () => {
		const wrapper = await mountPage();

		await updateFromFile( wrapper );
		await chooseFile( wrapper, PLAIN_FILE );

		expect( hasButton( wrapper, 'neowiki-bundle-update-button' ) ).toBe( true );
	} );

	describe( 'with no bundle installed', () => {

		beforeEach( () => {
			wiki.records = [];
		} );

		it( 'says so, offering to install one in place of the toolbar', async () => {
			const wrapper = await mountPage();

			expect( [ emptyState( wrapper ), toolbarButtons( wrapper ) ] ).toEqual( [
				[ 'neowiki-bundle-none-installed', 'neowiki-bundle-none-installed-description', 'neowiki-bundle-install-button' ],
				[ 'neowiki-bundle-export-title' ],
			] );
		} );

		it( 'offers no install to a user who may not', async () => {
			const wrapper = await mountPage( false );

			expect( emptyState( wrapper ) ).toEqual( [ 'neowiki-bundle-none-installed', 'neowiki-bundle-none-installed-description' ] );
		} );

		it( 'offers no install until it knows where to, so that the button does not move', async () => {
			wiki.getInstallRecords = () => new Promise( () => { /* Never answers. */ } );

			const wrapper = await mountPage();

			expect( hasButton( wrapper, 'neowiki-bundle-install-button' ) ).toBe( false );
		} );

		it( 'still counts what this wiki made', async () => {
			const wrapper = await mountPage();

			expect( wrapper.find( '.ext-neowiki-installed-bundles__unowned-line' ).text() ).toContain( 'neowiki-bundle-unowned' );
		} );

	} );

	it( 'says nothing of a lack of bundles once one is installed', async () => {
		const wrapper = await mountPage();

		expect( emptyState( wrapper ) ).toEqual( [] );
	} );

	describe( 'from a catalog', () => {

		const CATALOG_URL = 'https://example.org/catalog.json';

		function serve( files: Record<string, unknown> ): void {
			vi.stubGlobal( 'fetch', async ( url: string ) => url in files ?
				new Response( JSON.stringify( files[ url ] ) ) :
				new Response( 'Not found', { status: 404 } ) );
		}

		/**
		 * The name, description and what else it installs of each entry, in the list's order.
		 */
		function catalogEntries( wrapper: VueWrapper ): string[] {
			return wrapper.findAll( '.ext-neowiki-catalog-entries__text' ).map( ( text ) => text.findAll(
				'.ext-neowiki-catalog-entries__name, .ext-neowiki-catalog-entries__description, .ext-neowiki-catalog-entries__requires',
			).map( ( part ) => part.text() ).join( ' / ' ) );
		}

		/**
		 * What each entry offers to do, by its name.
		 */
		function entryActions( wrapper: VueWrapper ): string[][] {
			return wrapper.findAll( '.ext-neowiki-catalog-entries__entry' ).map( ( entry ) => [
				entry.find( '.ext-neowiki-catalog-entries__name' ).text(),
				entry.find( '.ext-neowiki-catalog-entries__action' ).text(),
			] );
		}

		function unreadWarning( wrapper: VueWrapper ): string {
			return wrapper.find( '.cdx-message--warning' ).text();
		}

		async function browse(): Promise<VueWrapper> {
			const wrapper = await mountPage();
			await openTab( wrapper, 'neowiki-bundle-tab-browse' );
			return wrapper;
		}

		const CATALOG = { bundles: [
			{ url: 'https://example.org/edm.json', name: 'EDM', description: 'Exports as EDM', kind: 'destination', requires: [ 'Agents' ] },
			{ url: 'https://example.org/agents.json', name: 'Agents', description: 'People and organisations' },
			{ url: 'https://example.org/vocabularies.json', name: 'Vocabularies' },
		] };

		beforeEach( () => {
			mockMw( { wgNeoWikiModelBundleCatalogs: [ CATALOG_URL ] } );
			serve( {
				[ CATALOG_URL ]: CATALOG,
				'https://example.org/agents.json': { bundle: { name: 'Agents', version: '1' }, schemas: { Agent: { propertyDefinitions: {} } } },
				'https://example.org/edm.json': { bundle: { name: 'EDM', version: '3' }, mappings: { EDM: { version: 1, schemas: {} } } },
			} );
		} );

		it( 'lists the bundles of the catalogs in their order, whatever their kind, with what else each installs', async () => {
			const wrapper = await browse();

			expect( catalogEntries( wrapper ) ).toEqual( [
				'EDM / Exports as EDM / neowiki-bundle-also-installsAgents',
				'Agents / People and organisations',
				'Vocabularies',
			] );
		} );

		it( 'offers to install what the wiki lacks, and says which it has installed', async () => {
			const wrapper = await browse();

			expect( entryActions( wrapper ) ).toEqual( [
				[ 'EDM', 'neowiki-bundle-install-button' ],
				[ 'Agents', 'neowiki-bundle-install-button' ],
				[ 'Vocabularies', 'neowiki-bundle-catalog-installed' ],
			] );
		} );

		it( 'leads from an installed bundle to its page', async () => {
			const wrapper = await browse();

			expect( wrapper.find( 'a.ext-neowiki-catalog-entries__name' ).attributes( 'href' ) ).toBe( '/wiki/Special:DataModel/bundle/Vocabularies' );
		} );

		it( 'leads to Browse, with the focus, from a wiki with no bundle installed', async () => {
			wiki.records = [];
			const wrapper = await mountPage();

			await click( wrapper, 'neowiki-bundle-browse-button' );

			expect( [ activeTab( wrapper ), document.activeElement?.textContent?.trim() ] )
				.toEqual( [ 'neowiki-bundle-tab-browse', 'neowiki-bundle-tab-browse' ] );
		} );

		it( 'keeps the install in the toolbar where Browse is offered', async () => {
			wiki.records = [];

			const wrapper = await mountPage();

			expect( toolbarButtons( wrapper ) ).toEqual( [ 'neowiki-bundle-install-button', 'neowiki-bundle-export-title' ] );
		} );

		it( 'says that the catalogs list nothing, with no search', async () => {
			serve( { [ CATALOG_URL ]: { bundles: [] } } );

			const wrapper = await browse();

			expect( [ emptyState( wrapper ), wrapper.find( 'input[type="search"]' ).exists() ] ).toEqual( [
				[ 'neowiki-bundle-catalog-empty', 'neowiki-bundle-catalog-empty-descriptionneowiki-bundle-install-button' ],
				false,
			] );
		} );

		it( 'says why no catalog could be read, with no search and no word of an empty catalog', async () => {
			serve( {} );

			const wrapper = await browse();

			expect( [
				unreadWarning( wrapper ).includes( `neowiki-bundle-catalog-http${ CATALOG_URL }404` ),
				wrapper.find( 'input[type="search"]' ).exists(),
				emptyState( wrapper ),
			] ).toEqual( [ true, false, [] ] );
		} );

		it( 'reads the catalogs again on asking', async () => {
			serve( {} );
			const wrapper = await browse();
			serve( { [ CATALOG_URL ]: { bundles: [ CATALOG.bundles[ 1 ] ] } } );

			await click( wrapper.find( '.cdx-message--warning' ), 'neowiki-bundle-catalog-retry' );

			expect( [ catalogEntries( wrapper ), wrapper.find( '.cdx-message--warning' ).exists() ] )
				.toEqual( [ [ 'Agents / People and organisations' ], false ] );
		} );

		it( 'keeps what it lists, and the search, while it reads the catalogs again', async () => {
			mockMw( { wgNeoWikiModelBundleCatalogs: [ CATALOG_URL, 'https://b.example/c.json' ] } );
			const wrapper = await browse();
			await wrapper.find( 'input[type="search"]' ).setValue( 'agents' );
			vi.stubGlobal( 'fetch', () => new Promise( () => { /* Never answers. */ } ) );

			await click( wrapper, 'neowiki-bundle-catalog-retry' );

			expect( [
				catalogEntries( wrapper ),
				wrapper.find<HTMLInputElement>( 'input[type="search"]' ).element.value,
				wrapper.find( '[role="progressbar"]' ).exists(),
			] ).toEqual( [ [ 'Agents / People and organisations' ], 'agents', true ] );
		} );

		it( 'reads the catalogs once at a time', async () => {
			const fetchCatalog = vi.fn( () => new Promise( () => { /* Never answers. */ } ) );
			vi.stubGlobal( 'fetch', fetchCatalog );
			const wrapper = await browse();

			await openTab( wrapper, 'neowiki-bundle-tab-installed' );
			await openTab( wrapper, 'neowiki-bundle-tab-browse' );

			expect( fetchCatalog ).toHaveBeenCalledTimes( 1 );
		} );

		it( 'puts the focus on Browse once asked to read the catalogs again', async () => {
			serve( {} );
			const wrapper = await browse();

			await click( wrapper, 'neowiki-bundle-catalog-retry' );

			expect( document.activeElement?.textContent?.trim() ).toBe( 'neowiki-bundle-tab-browse' );
		} );

		it( 'warns of every unread catalog in one message, beside what the others list', async () => {
			mockMw( { wgNeoWikiModelBundleCatalogs: [ 'https://a.example/c.json', CATALOG_URL, 'https://b.example/c.json' ] } );

			const wrapper = await browse();

			expect( [
				wrapper.findAll( '.cdx-message--warning' ).length,
				[ 'https://a.example/c.json', CATALOG_URL, 'https://b.example/c.json' ].filter( ( url ) => unreadWarning( wrapper ).includes( url ) ),
				catalogEntries( wrapper ).length,
			] ).toEqual( [ 1, [ 'https://a.example/c.json', 'https://b.example/c.json' ], 3 ] );
		} );

		it( 'names the search that no bundle matches', async () => {
			const wrapper = await browse();

			await wrapper.find( 'input[type="search"]' ).setValue( ' geology ' );

			expect( wrapper.find( '.ext-neowiki-catalog-entries' ).text() ).toBe( 'neowiki-bundle-find-nonegeology' );
		} );

		it( 'finds a bundle by its description', async () => {
			const wrapper = await browse();

			await wrapper.find( '.ext-neowiki-catalog-entries__find input' ).setValue( 'organisations' );

			expect( [ catalogEntries( wrapper ), wrapper.text().includes( 'neowiki-bundle-find-none' ) ] )
				.toEqual( [ [ 'Agents / People and organisations' ], false ] );
		} );

		it( 'installs a bundle with the bundles it requires at once, each with its own install record', async () => {
			wiki.mappings.clear();
			const wrapper = await browse();

			await wrapper.find( 'button[aria-label="neowiki-bundle-catalog-installEDM"]' ).trigger( 'click' );
			await flushPromises();

			expect( wiki.writes ).toEqual( [ 'save schema:Agent', 'save mapping:EDM' ] );
			expect( [ wiki.recordOf( 'Agents' )?.source, wiki.recordOf( 'EDM' )?.source ] )
				.toEqual( [ 'https://example.org/agents.json', 'https://example.org/edm.json' ] );
		} );

		it( 'installs nothing once cancelled while it reads the bundles', async () => {
			wiki.mappings.clear();
			const wrapper = await browse();
			const served = globalThis.fetch;
			let deliver = (): void => undefined;
			const delivered = new Promise<void>( ( resolve ) => {
				deliver = resolve;
			} );
			vi.stubGlobal( 'fetch', async ( url: string ) => {
				await delivered;
				return served( url );
			} );
			await wrapper.find( 'button[aria-label="neowiki-bundle-catalog-installEDM"]' ).trigger( 'click' );

			await click( wrapper, 'cancel' );
			deliver();
			await flushPromises();

			expect( wiki.writes ).toEqual( [] );
		} );

		it( 'reviews a bundle instead of installing it at once when this wiki has an item otherwise', async () => {
			wiki.mappings.set( 'EDM', { version: 1, schemas: { Person: {} } } );
			const wrapper = await browse();

			await wrapper.find( 'button[aria-label="neowiki-bundle-catalog-installEDM"]' ).trigger( 'click' );
			await flushPromises();

			expect( [ wiki.writes, rowCheckbox( wrapper, 'EDM' ).element.checked ] ).toEqual( [ [], false ] );
		} );

		it( 'reviews a bundle instead of installing it at once when an item cannot be installed', async () => {
			serve( {
				[ CATALOG_URL ]: CATALOG,
				'https://example.org/agents.json': { bundle: { name: 'Agents', version: '1' }, schemas: {
					Agent: { propertyDefinitions: {} },
					'Gender Types': { propertyDefinitions: {} },
				} },
			} );
			const wrapper = await browse();

			await wrapper.find( 'button[aria-label="neowiki-bundle-catalog-installAgents"]' ).trigger( 'click' );
			await flushPromises();

			expect( [ wiki.writes, wrapper.find( '.ext-neowiki-bundle-plans' ).exists() ] ).toEqual( [ [], true ] );
		} );

		it( 'updates an installed bundle from its source', async () => {
			wiki.records = [ vocabularies( { source: 'https://example.org/vocabularies.json' } ) ];
			serve( { [ CATALOG_URL ]: CATALOG, 'https://example.org/vocabularies.json': JSON.parse( bundleFile( '1.1', {} ) ) } );
			const wrapper = await browse();

			await click( wrapper.find( '.ext-neowiki-catalog-entries' ), 'neowiki-bundle-update-from-source' );

			expect( wrapper.find( '.ext-neowiki-bundle-install__title' ).text() ).toBe( 'neowiki-bundle-update-title-versionVocabularies1.1' );
		} );

		it( 'shows what installing a bundle does from its name, marking what it requires', async () => {
			wiki.mappings.clear();
			const wrapper = await browse();

			await wrapper.findAll( 'button.ext-neowiki-catalog-entries__name' ).find( ( name ) => name.text() === 'EDM' )!.trigger( 'click' );
			await flushPromises();

			expect( [ wiki.writes, requiredMarks( wrapper ) ] ).toEqual( [ [], [ 'neowiki-bundle-required-byEDM', null ] ] );
		} );

	} );

	describe( 'setting up the data model', () => {

		const CATALOG_URL = 'https://example.org/catalog.json';
		const FILES: Record<string, unknown> = {
			[ CATALOG_URL ]: { bundles: [
				{ url: 'https://example.org/core.json', name: 'Core', description: 'Agents and places' },
				{ url: 'https://example.org/museum.json', name: 'Museum', description: 'Objects in collections', requires: [ 'Core' ] },
				{ url: 'https://example.org/edm.json', name: 'EDM', description: 'Exports as EDM', kind: 'destination', requires: [ 'Core' ] },
				{ url: 'https://example.org/bibframe.json', name: 'BIBFRAME', kind: 'destination', requires: [ 'Library' ] },
				{ url: 'https://example.org/linked-art.json', name: 'Linked Art', kind: 'destination', requires: [ 'Core', 'Library' ] },
			] },
			'https://example.org/core.json': { bundle: { name: 'Core', version: '1' }, schemas: { Agent: { propertyDefinitions: {} } } },
			'https://example.org/museum.json': { bundle: { name: 'Museum', version: '1' }, schemas: { Artwork: { propertyDefinitions: {} } } },
			'https://example.org/edm.json': { bundle: { name: 'EDM', version: '1' }, mappings: { EDM: { version: 1, schemas: {} } } },
		};

		// What the browser keeps of the page for a reload, as its session storage keeps it.
		const sessionStore = new Map<string, string>();

		function setUp( setup: Partial<typeof SETUP> = {}, config: Record<string, unknown> = {} ): void {
			mockMw( {
				wgNeoWikiModelBundleCatalogs: [ CATALOG_URL ],
				wgNeoWikiModelBundlePreselection: [ 'Museum', 'EDM' ],
				wgNeoWikiModelBundlesSetup: { ...SETUP, wikiHasSchemas: false, ...setup },
				...config,
			} );
			Object.assign( mw, { storage: { session: {
				getObject: ( key: string ) => JSON.parse( sessionStore.get( key ) ?? 'null' ),
				setObject: ( key: string, value: unknown ) => sessionStore.set( key, JSON.stringify( value ) ).has( key ),
			} } } );
		}

		/**
		 * Each option of the step: its label, and whether it is chosen.
		 */
		function options( wrapper: VueWrapper ): [ string, boolean ][] {
			return wrapper.findAll( '.ext-neowiki-data-model-setup__option' ).map( ( option ) => [
				option.find( '.cdx-label__label__text' ).text(),
				option.find<HTMLInputElement>( 'input' ).element.checked,
			] );
		}

		/**
		 * The options of the step that carry the tag recommending them.
		 */
		function recommended( wrapper: VueWrapper ): string[] {
			return wrapper.findAll( '.ext-neowiki-data-model-setup__option' )
				.filter( ( option ) => option.find( '.ext-neowiki-data-model-setup__recommended' ).exists() )
				.map( ( option ) => option.find( '.cdx-label__label__text' ).text() );
		}

		async function chooseModel( wrapper: VueWrapper, label: string ): Promise<void> {
			const option = wrapper.findAll( '.ext-neowiki-data-model-setup__option' )
				.find( ( candidate ) => candidate.find( '.cdx-label__label__text' ).text() === label );

			expect( option, `option ${ label }` ).toBeDefined();
			await option!.find( 'input' ).setValue( true );
		}

		function shownStep( wrapper: VueWrapper ): string {
			return wrapper.find( 'h2' ).text();
		}

		/**
		 * The steps the step bar names, the current one in brackets.
		 */
		function stepBar( wrapper: VueWrapper ): string[] {
			return wrapper.findAll( '.ext-neowiki-setup-steps__step' ).map( ( step ) => {
				const label = step.find( '.ext-neowiki-setup-steps__label' ).text();
				return step.find( '[aria-current="step"]' ).exists() ? `[${ label }]` : label;
			} );
		}

		function stepButton( wrapper: VueWrapper, label: string ): DOMWrapper<HTMLButtonElement> {
			const found = wrapper.findAll<HTMLButtonElement>( '.ext-neowiki-setup-steps button' )
				.find( ( candidate ) => candidate.find( '.ext-neowiki-setup-steps__label' ).text() === label );

			expect( found, `step ${ label }` ).toBeDefined();
			return found!;
		}

		function plannedBundles( wrapper: VueWrapper ): string[] {
			return wrapper.findAll( '.ext-neowiki-data-model-setup__planned-name' ).map( ( name ) => name.text() );
		}

		/**
		 * Each bundle the review sums up: its name, what marks it as required by others, and whether it can be changed.
		 */
		function reviewRows( wrapper: VueWrapper ): [ string, string | null, boolean ][] {
			return wrapper.findAll( '.ext-neowiki-data-model-setup__planned' ).map( ( row ) => {
				const mark = row.find( '.ext-neowiki-data-model-setup__required' );
				return [
					row.find( '.ext-neowiki-data-model-setup__planned-name' ).text(),
					mark.exists() ? mark.text() : null,
					row.find( 'button' ).exists(),
				];
			} );
		}

		function actionLabels( wrapper: VueWrapper ): string[] {
			return wrapper.findAll( '.ext-neowiki-data-model-setup__actions button, .ext-neowiki-data-model-setup__actions a' )
				.map( ( action ) => action.text() );
		}

		function cancelLink( wrapper: VueWrapper ): DOMWrapper<Element> {
			const found = wrapper.findAll( 'a' ).find( ( link ) => link.text() === 'cancel' );

			expect( found ).toBeDefined();
			return found!;
		}

		/**
		 * The links that end the setup: their labels and targets, and whether each is the primary one.
		 */
		function endLinks( wrapper: VueWrapper ): [ string, string | undefined, boolean ][] {
			return wrapper.findAll( '.ext-neowiki-data-model-setup__actions a' ).map( ( link ) => [
				link.text(),
				link.attributes( 'href' ),
				link.classes( 'cdx-button--weight-primary' ),
			] );
		}

		const COMPOSERS_FILE = JSON.stringify( {
			bundle: { name: 'Composers' },
			schemas: { Composer: { propertyDefinitions: {} } },
			subjects: { [ COMPOSER_ID ]: { label: 'Ada', pageTitle: 'Ada Lovelace', schema: 'Composer', statements: {} } },
		} );

		async function chooseWikiType( wrapper: VueWrapper, type: 'page-first' | 'subject-first' ): Promise<void> {
			await wrapper.findAll( '.ext-neowiki-wiki-settings input[type="radio"]' )[ type === 'subject-first' ? 1 : 0 ].setValue( true );
		}

		function subjectCreates(): string[] {
			return wiki.writes.filter( ( write ) => write.startsWith( 'create subject' ) );
		}

		function holdInstall(): void {
			vi.spyOn( wiki, 'saveSchema' ).mockImplementationOnce( () => new Promise( () => {
				// The first write never ends, which holds the install.
			} ) );
		}

		/**
		 * Moves through the history as the browser does, and waits for the page to follow.
		 */
		async function traverse( move: () => unknown ): Promise<void> {
			const popped = new Promise( ( resolve ) => {
				window.addEventListener( 'popstate', resolve, { once: true } );
			} );
			move();
			await popped;
			await flushPromises();
		}

		beforeEach( () => {
			wiki.records = [];
			wiki.mappings.clear();
			sessionStore.clear();
			reloadPage.mockClear();
			history.replaceState( null, '', '/wiki/Special:DataModel/setup' );
			setUp();
			vi.stubGlobal( 'fetch', async ( url: string ) => url in FILES ?
				new Response( JSON.stringify( FILES[ url ] ) ) :
				new Response( 'Not found', { status: 404 } ) );
		} );

		it( 'offers it on a wiki without a data model', async () => {
			const wrapper = await mountPage();

			expect( [ emptyState( wrapper ), wrapper.find( '.ext-neowiki-data-model-empty-state a' ).attributes( 'href' ) ] ).toEqual( [
				[ 'neowiki-bundle-setup-empty-state', 'neowiki-bundle-setup-card-description', 'neowiki-bundle-setup-title' ],
				'/wiki/Special:DataModel/setup',
			] );
		} );

		it( 'says a wiki has no data model to a user who may not install, offering no setup', async () => {
			const wrapper = await mountPage( false );

			expect( emptyState( wrapper ) ).toEqual( [ 'neowiki-bundle-setup-empty-state' ] );
		} );

		it( 'leads with the install on a wiki without a data model that names no catalog', async () => {
			mockMw( { wgNeoWikiModelBundleCatalogs: [], wgNeoWikiModelBundlesSetup: { ...SETUP, wikiHasSchemas: false } } );

			const wrapper = await mountPage();

			expect( [ emptyState( wrapper ), toolbarButtons( wrapper ) ] ).toEqual( [
				[ 'neowiki-bundle-setup-empty-state', 'neowiki-bundle-none-installed-description', 'neowiki-bundle-install-button' ],
				[],
			] );
		} );

		it( 'opens the install from a wiki without a data model that names no catalog', async () => {
			mockMw( { wgNeoWikiModelBundleCatalogs: [], wgNeoWikiModelBundlesSetup: { ...SETUP, wikiHasSchemas: false } } );
			const wrapper = await mountPage();

			await click( wrapper, 'neowiki-bundle-install-button' );

			expect( wrapper.find( 'input[type="file"]' ).exists() ).toBe( true );
		} );

		it( 'opens no setup on its subpage on a wiki that names no catalog', async () => {
			mockMw( { wgNeoWikiModelBundleCatalogs: [], wgNeoWikiModelBundlesSetup: { ...SETUP, wikiHasSchemas: false } } );

			const wrapper = await mountPage( true, 'setup' );

			expect( wrapper.find( '.ext-neowiki-data-model-setup' ).exists() ).toBe( false );
		} );

		it( 'offers no export on a wiki without a data model', async () => {
			const wrapper = await mountPage();

			expect( exportLink( wrapper ) ).toBeUndefined();
		} );

		it( 'opens it on its subpage', async () => {
			const wrapper = await mountPage( true, 'setup' );

			expect( wrapper.find( '.ext-neowiki-data-model-setup' ).exists() ).toBe( true );
		} );

		it( 'reads no installed bundle\'s source for another version', async () => {
			wiki.records = [ vocabularies( { source: 'https://example.org/vocabularies.json' } ) ];
			const fetched = vi.fn( fetch );
			vi.stubGlobal( 'fetch', fetched );

			await mountPage( true, 'setup' );

			expect( fetched.mock.calls.map( ( [ url ] ) => url ) ).not.toContain( 'https://example.org/vocabularies.json' );
		} );

		it( 'offers the models of the catalogs and starting empty, the preselected model chosen', async () => {
			const wrapper = await mountPage( true, 'setup' );

			expect( options( wrapper ) ).toEqual( [ [ 'Core', false ], [ 'Museum', true ], [ 'neowiki-bundle-setup-empty', false ] ] );
		} );

		it( 'leaves starting empty to be chosen on a wiki that preselects no model', async () => {
			setUp( {}, { wgNeoWikiModelBundlePreselection: [] } );
			const wrapper = await mountPage( true, 'setup' );

			expect( options( wrapper ) ).toEqual( [ [ 'Core', false ], [ 'Museum', false ], [ 'neowiki-bundle-setup-empty', false ] ] );
		} );

		it( 'recommends the model the wiki preselects', async () => {
			const wrapper = await mountPage( true, 'setup' );

			expect( recommended( wrapper ) ).toEqual( [ 'Museum' ] );
		} );

		it( 'recommends the destinations the wiki preselects', async () => {
			const wrapper = await mountPage( true, 'setup' );

			await click( wrapper, 'neowiki-bundle-setup-continue' );

			expect( recommended( wrapper ) ).toEqual( [ 'EDM' ] );
		} );

		it( 'offers the destinations the chosen model serves, and no other, the preselected ones ticked', async () => {
			const wrapper = await mountPage( true, 'setup' );

			await click( wrapper, 'neowiki-bundle-setup-continue' );

			expect( options( wrapper ) ).toEqual( [ [ 'EDM', true ] ] );
		} );

		it( 'installs the chosen model and destinations, with what they require, each with its own record', async () => {
			const wrapper = await mountPage( true, 'setup' );

			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-install-button' );

			expect( wiki.writes ).toEqual( [ 'save schema:Agent', 'save schema:Artwork', 'save mapping:EDM' ] );
			expect( wiki.records.map( ( record ) => record.name ).sort() ).toEqual( [ 'Core', 'EDM', 'Museum' ] );
			expect( wrapper.find( 'a[href="/wiki/Special:CreateSubject"]' ).exists() ).toBe( true );
		} );

		it( 'leads on from the end to creating a subject, or to the data model', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );

			await click( wrapper, 'neowiki-bundle-install-button' );

			expect( endLinks( wrapper ) ).toEqual( [
				[ 'neowiki-bundle-setup-create-subject', '/wiki/Special:CreateSubject', true ],
				[ 'neowiki-bundle-setup-open-data-model', '/wiki/Special:DataModel', false ],
			] );
		} );

		it( 'installs nothing when starting empty, and says so', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await chooseModel( wrapper, 'neowiki-bundle-setup-empty' );

			await click( wrapper, 'neowiki-bundle-setup-finish' );

			expect( [ wiki.records, wrapper.find( '.ext-neowiki-data-model-setup' ).text() ] )
				.toEqual( [ [], expect.stringContaining( 'neowiki-bundle-setup-nothing-installed' ) ] );
		} );

		it( 'says nothing was installed only when it was', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );

			await click( wrapper, 'neowiki-bundle-install-button' );

			expect( wrapper.text() ).not.toContain( 'neowiki-bundle-setup-nothing-installed' );
		} );

		it( 'leads on from starting empty to creating a schema, or to the data model', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await chooseModel( wrapper, 'neowiki-bundle-setup-empty' );

			await click( wrapper, 'neowiki-bundle-setup-finish' );

			expect( endLinks( wrapper ) ).toEqual( [
				[ 'neowiki-bundle-setup-create-schema', '/wiki/Special:Schemas', true ],
				[ 'neowiki-bundle-setup-open-data-model', '/wiki/Special:DataModel', false ],
			] );
		} );

		it( 'asks how the wiki works first on a wiki without Subjects', async () => {
			setUp( { wikiHasSubjects: false } );

			const wrapper = await mountPage( true, 'setup' );

			expect( wrapper.find( '.ext-neowiki-wiki-settings' ).exists() ).toBe( true );
		} );

		it( 'leads back to the data model from the first step too', async () => {
			setUp( { wikiHasSubjects: false } );

			const wrapper = await mountPage( true, 'setup' );

			expect( cancelLink( wrapper ).attributes( 'href' ) ).toBe( '/wiki/Special:DataModel' );
		} );

		it( 'names the steps the choices lead through, marking the current one', async () => {
			setUp( { wikiHasSubjects: false } );

			const wrapper = await mountPage( true, 'setup' );

			expect( stepBar( wrapper ) ).toEqual( [
				'[neowiki-bundle-setup-settings]',
				'neowiki-bundle-setup-step-model',
				'neowiki-bundle-setup-step-destinations',
				'neowiki-bundle-setup-review',
			] );
		} );

		it( 'names no step after the model for starting empty', async () => {
			const wrapper = await mountPage( true, 'setup' );

			await chooseModel( wrapper, 'neowiki-bundle-setup-empty' );

			expect( stepBar( wrapper ) ).toEqual( [ '[neowiki-bundle-setup-step-model]' ] );
		} );

		it( 'returns to a completed step from the step bar, the choices kept', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await chooseModel( wrapper, 'Core' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );

			await stepButton( wrapper, 'neowiki-bundle-setup-step-model' ).trigger( 'click' );
			await flushPromises();

			expect( [ shownStep( wrapper ), options( wrapper ) ] ).toEqual( [
				'neowiki-bundle-setup-model',
				[ [ 'Core', true ], [ 'Museum', false ], [ 'neowiki-bundle-setup-empty', false ] ],
			] );
		} );

		it( 'returns to the step before on the browser\'s Back, the choices kept', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await checkboxLabelled( wrapper, 'EDM' ).setValue( false );
			await click( wrapper, 'neowiki-bundle-setup-continue' );

			await traverse( () => history.back() );

			expect( [ shownStep( wrapper ), options( wrapper ) ] ).toEqual( [ 'neowiki-bundle-setup-destinations', [ [ 'EDM', false ] ] ] );
		} );

		it( 'returns to the review on the browser\'s Forward as it was left', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-choose-items' );
			await rowCheckbox( wrapper, 'Agent' ).setValue( false );

			await traverse( () => history.back() );
			await traverse( () => history.forward() );

			expect( [ shownStep( wrapper ), rowCheckbox( wrapper, 'Agent' ).element.checked ] ).toEqual( [ 'neowiki-bundle-setup-review-heading', false ] );
		} );

		describe( 'with a catalog that could not be read', () => {

			const OTHER_URL = 'https://other.example/catalog.json';

			function serveCatalogs( catalogs: Record<string, unknown> ): void {
				vi.stubGlobal( 'fetch', async ( url: string ) => url in catalogs ?
					new Response( JSON.stringify( catalogs[ url ] ) ) :
					new Response( 'Not found', { status: 404 } ) );
			}

			function continueButton( wrapper: VueWrapper ): HTMLButtonElement {
				return button( wrapper, 'neowiki-bundle-setup-continue' ).element;
			}

			beforeEach( () => {
				serveCatalogs( {} );
			} );

			it( 'says why in one message, with that there is no model to offer', async () => {
				const wrapper = await mountPage( true, 'setup' );

				const warning = wrapper.find( '.cdx-message--warning' ).text();

				expect( [ warning.includes( CATALOG_URL ), warning.includes( 'neowiki-bundle-setup-no-catalog-read' ) ] ).toEqual( [ true, true ] );
			} );

			it( 'offers the models, the preselected one chosen, once reading again succeeds', async () => {
				const wrapper = await mountPage( true, 'setup' );
				serveCatalogs( FILES );

				await click( wrapper, 'neowiki-bundle-catalog-retry' );

				expect( [ options( wrapper ), wrapper.find( '.cdx-message--warning' ).exists() ] ).toEqual( [
					[ [ 'Core', false ], [ 'Museum', true ], [ 'neowiki-bundle-setup-empty', false ] ],
					false,
				] );
			} );

			it( 'moves the focus to the models once reading again succeeds', async () => {
				const wrapper = await mountPage( true, 'setup' );
				serveCatalogs( FILES );
				button( wrapper, 'neowiki-bundle-catalog-retry' ).element.focus();

				await click( wrapper, 'neowiki-bundle-catalog-retry' );

				expect( document.activeElement ).toBe( wrapper.find( '.ext-neowiki-data-model-setup__option input' ).element );
			} );

			it( 'keeps the choice made when the catalogs are read again', async () => {
				const wrapper = await mountPage( true, 'setup' );
				await chooseModel( wrapper, 'neowiki-bundle-setup-empty' );
				serveCatalogs( FILES );

				await click( wrapper, 'neowiki-bundle-catalog-retry' );

				expect( options( wrapper ) ).toEqual( [ [ 'Core', false ], [ 'Museum', false ], [ 'neowiki-bundle-setup-empty', true ] ] );
			} );

			it( 'drops the choice of a model that reading again no longer finds', async () => {
				setUp( {}, { wgNeoWikiModelBundleCatalogs: [ CATALOG_URL, OTHER_URL ] } );
				serveCatalogs( FILES );
				const wrapper = await mountPage( true, 'setup' );
				serveCatalogs( { [ OTHER_URL ]: { bundles: [ { url: 'https://other.example/x.json', name: 'Other' } ] } } );

				await click( wrapper, 'neowiki-bundle-catalog-retry' );

				expect( [ options( wrapper ), continueButton( wrapper ).disabled ] )
					.toEqual( [ [ [ 'Other', false ], [ 'neowiki-bundle-setup-empty', false ] ], true ] );
			} );

			it( 'waits for the catalogs before going on', async () => {
				setUp( {}, { wgNeoWikiModelBundleCatalogs: [ CATALOG_URL, OTHER_URL ] } );
				serveCatalogs( FILES );
				const wrapper = await mountPage( true, 'setup' );
				vi.stubGlobal( 'fetch', () => new Promise( () => { /* Never answers. */ } ) );

				await click( wrapper, 'neowiki-bundle-catalog-retry' );

				expect( [ continueButton( wrapper ).disabled, wrapper.find( '[role="progressbar"]' ).exists() ] ).toEqual( [ true, true ] );
			} );

		} );

		it( 'offers models without a word of unread catalogs once one was read', async () => {
			const wrapper = await mountPage( true, 'setup' );

			expect( wrapper.find( '.ext-neowiki-data-model-setup' ).text() ).not.toContain( 'neowiki-bundle-setup-no-catalog-read' );
		} );

		it( 'sums up the review by bundle, marking those the chosen ones require and offering to change the chosen ones', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );

			await click( wrapper, 'neowiki-bundle-setup-continue' );

			expect( reviewRows( wrapper ) ).toEqual( [
				[ 'Core', 'neowiki-bundle-required-byMuseum and EDM', false ],
				[ 'Museum', null, true ],
				[ 'EDM', null, true ],
			] );
		} );

		it.each( [
			[ 'Museum', 'neowiki-bundle-setup-model' ],
			[ 'EDM', 'neowiki-bundle-setup-destinations' ],
		] )( 'returns from the review to the step where %s was chosen, to change it', async ( bundleName, step ) => {
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			const row = wrapper.findAll( '.ext-neowiki-data-model-setup__planned' )
				.find( ( candidate ) => candidate.find( '.ext-neowiki-data-model-setup__planned-name' ).text() === bundleName );

			await row!.find( 'button' ).trigger( 'click' );

			// The step just before the review is returned to through the browser's history, which answers later.
			await vi.waitFor( () => expect( shownStep( wrapper ) ).toBe( step ) );
		} );

		it( 'asks what an update of an installed model asks, and installs once it is answered', async () => {
			wiki.records = [
				{ ...installed( [] ), name: 'Core', source: 'https://example.org/core.json' },
				{ ...installed( [], [], { declined: [ { type: 'schema', key: 'Artwork' } ] } ), name: 'Museum', source: 'https://example.org/museum.json' },
			];
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			const before = button( wrapper, 'neowiki-bundle-install-button' ).element.disabled;

			await wrapper.findAll( '.ext-neowiki-item-choice__option' )
				.find( ( option ) => option.find( '.ext-neowiki-item-choice__text' ).text() === 'neowiki-bundle-choice-install' )!
				.find( 'input' ).setValue( true );

			expect( [ before, button( wrapper, 'neowiki-bundle-install-button' ).element.disabled ] ).toEqual( [ true, false ] );
		} );

		describe( 'with an item this wiki has otherwise', () => {

			async function review(): Promise<VueWrapper> {
				wiki.withSchemas( newSchema( { title: 'Agent', description: 'Edited on this wiki' } ) );
				const wrapper = await mountPage( true, 'setup' );
				await click( wrapper, 'neowiki-bundle-setup-continue' );
				await click( wrapper, 'neowiki-bundle-setup-continue' );
				return wrapper;
			}

			it( 'shows the item unticked without being asked', async () => {
				const wrapper = await review();

				expect( rowCheckbox( wrapper, 'Agent' ).element.checked ).toBe( false );
			} );

			it( 'installs the others, leaving the item as this wiki has it', async () => {
				const wrapper = await review();

				await click( wrapper, 'neowiki-bundle-install-button' );

				expect( [ wiki.writes.length > 0, wiki.writes.filter( ( write ) => write.includes( 'schema:Agent' ) ) ] ).toEqual( [ true, [] ] );
			} );

		} );

		it( 'moves the focus to the items to choose once asked', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );

			await click( wrapper, 'neowiki-bundle-choose-items' );

			expect( document.activeElement ).toBe( wrapper.find( '.ext-neowiki-data-model-setup__items input' ).element );
		} );

		it( 'shows the items to choose only once asked', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			const before = wrapper.find( '.cdx-checkbox' ).exists();

			await click( wrapper, 'neowiki-bundle-choose-items' );

			expect( [ before, rowCheckbox( wrapper, 'Agent' ).element.checked ] ).toEqual( [ false, true ] );
		} );

		it( 'puts Back first, then Cancel, and the step\'s own button last', async () => {
			const wrapper = await mountPage( true, 'setup' );

			await click( wrapper, 'neowiki-bundle-setup-continue' );

			expect( actionLabels( wrapper ) ).toEqual( [ 'neowiki-bundle-setup-back', 'cancel', 'neowiki-bundle-setup-continue' ] );
		} );

		it( 'says the data model is set up, naming the bundles installed', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );

			await click( wrapper, 'neowiki-bundle-install-button' );

			expect( wrapper.find( '.ext-neowiki-data-model-setup__done' ).text() )
				.toBe( 'neowiki-bundle-setup-done neowiki-bundle-setup-installedCore, Museum and EDM3' );
		} );

		it( 'plans the review anew for the choices changed since', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await traverse( () => history.back() );
			await checkboxLabelled( wrapper, 'EDM' ).setValue( false );

			await click( wrapper, 'neowiki-bundle-setup-continue' );

			expect( plannedBundles( wrapper ) ).toEqual( [ 'Core', 'Museum' ] );
		} );

		it( 'goes back on the Back button as on the browser\'s, so that Forward returns', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );

			await traverse( () => button( wrapper, 'neowiki-bundle-setup-back' ).trigger( 'click' ) );
			await traverse( () => history.forward() );

			expect( shownStep( wrapper ) ).toBe( 'neowiki-bundle-setup-destinations' );
		} );

		it( 'shows the first step for a step the choices no longer lead to', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await traverse( () => history.back() );
			await chooseModel( wrapper, 'neowiki-bundle-setup-empty' );

			await traverse( () => history.forward() );

			expect( shownStep( wrapper ) ).toBe( 'neowiki-bundle-setup-model' );
		} );

		it( 'keeps the step and the choices through a reload', async () => {
			const before = await mountPage( true, 'setup' );
			await chooseModel( before, 'Core' );
			await click( before, 'neowiki-bundle-setup-continue' );
			await checkboxLabelled( before, 'EDM' ).setValue( false );
			before.unmount();

			const after = await mountPage( true, 'setup' );

			expect( [ shownStep( after ), options( after ) ] ).toEqual( [ 'neowiki-bundle-setup-destinations', [ [ 'EDM', false ] ] ] );
			await click( after, 'neowiki-bundle-setup-continue' );
			expect( plannedBundles( after ) ).toEqual( [ 'Core' ] );
		} );

		it( 'shows the step a reload left while it reads the catalogs', async () => {
			setUp( { wikiHasSubjects: false } );
			const before = await mountPage( true, 'setup' );
			await click( before, 'neowiki-bundle-setup-continue' );
			before.unmount();
			vi.stubGlobal( 'fetch', () => new Promise( () => {
				// The catalogs are still being read.
			} ) );

			const after = await mountPage( true, 'setup' );

			expect( shownStep( after ) ).toBe( 'neowiki-bundle-setup-model' );
		} );

		it( 'shows the first step rather than the end while it reads the catalogs after an install', async () => {
			const before = await mountPage( true, 'setup' );
			await click( before, 'neowiki-bundle-setup-continue' );
			await click( before, 'neowiki-bundle-setup-continue' );
			await click( before, 'neowiki-bundle-install-button' );
			before.unmount();
			vi.stubGlobal( 'fetch', () => new Promise( () => {
				// The catalogs are still being read.
			} ) );

			const after = await mountPage( true, 'setup' );

			expect( shownStep( after ) ).toBe( 'neowiki-bundle-setup-model' );
		} );

		it( 'starts afresh when opened anew', async () => {
			const before = await mountPage( true, 'setup' );
			await chooseModel( before, 'Core' );
			before.unmount();
			history.replaceState( null, '', '/wiki/Special:DataModel/setup' );

			const after = await mountPage( true, 'setup' );

			expect( options( after ) ).toEqual( [ [ 'Core', false ], [ 'Museum', true ], [ 'neowiki-bundle-setup-empty', false ] ] );
		} );

		it( 'reloads at the step before the review on the browser\'s Back once installed', async () => {
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-install-button' );

			await traverse( () => history.back() );

			expect( [ reloadPage.mock.calls.length, location.search ] ).toEqual( [ 1, '?step=destinations' ] );
		} );

		it( 'stays on the review while installing, whatever the browser\'s Back', async () => {
			holdInstall();
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-install-button' );

			await traverse( () => history.back() );

			expect( shownStep( wrapper ) ).toBe( 'neowiki-bundle-setup-review-heading' );
		} );

		it( 'offers no way out of the review while installing', async () => {
			holdInstall();
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-install-button' );

			expect( [ button( wrapper, 'neowiki-bundle-setup-back' ).element.disabled, cancelLink( wrapper ).attributes( 'href' ) ] )
				.toEqual( [ true, undefined ] );
		} );

		it( 'leads back to the data model on cancelling', async () => {
			const wrapper = await mountPage( true, 'setup' );

			expect( cancelLink( wrapper ).attributes( 'href' ) ).toBe( '/wiki/Special:DataModel' );
		} );

		it( 'asks how the wiki works before the first install from a file or URL too', async () => {
			setUp( { wikiHasSubjects: false } );
			const wrapper = await mountPage();

			await click( wrapper, 'neowiki-bundle-install-button' );

			expect( wrapper.find( '.ext-neowiki-wiki-settings' ).exists() ).toBe( true );
		} );

		it( 'installs as the wiki is after leaving the install, which saved nothing', async () => {
			setUp( { wikiHasSubjects: false } );
			const wrapper = await mountPage();
			await click( wrapper, 'neowiki-bundle-install-button' );
			await chooseWikiType( wrapper, 'subject-first' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'cancel' );

			await click( wrapper, 'neowiki-bundle-install-button' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await chooseFile( wrapper, COMPOSERS_FILE, 'composers.json' );
			await click( wrapper, 'neowiki-bundle-install-button' );

			expect( [ savedPages.length, subjectCreates() ] ).toEqual( [ 0, [ `create subject:${ COMPOSER_ID } on Ada Lovelace` ] ] );
		} );

		it( 'installs from a file as the wiki type chosen first, saving it as the install\'s first write', async () => {
			setUp( { wikiHasSubjects: false } );
			const wrapper = await mountPage();
			await click( wrapper, 'neowiki-bundle-install-button' );
			await chooseWikiType( wrapper, 'subject-first' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await chooseFile( wrapper, COMPOSERS_FILE, 'composers.json' );

			await click( wrapper, 'neowiki-bundle-install-button' );

			expect( [ wiki.writes[ 0 ], subjectCreates() ] ).toEqual( [ 'save page:MediaWiki:NeoWiki', [ `create subject:${ COMPOSER_ID }` ] ] );
		} );

		it( 'saves nothing when continuing from how the wiki works', async () => {
			setUp( { wikiHasSubjects: false } );
			const wrapper = await mountPage( true, 'setup' );
			await chooseWikiType( wrapper, 'subject-first' );

			await click( wrapper, 'neowiki-bundle-setup-continue' );

			expect( savedPages ).toEqual( [] );
		} );

		it( 'shows how the wiki will work on the review', async () => {
			setUp( { wikiHasSubjects: false } );
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );

			await click( wrapper, 'neowiki-bundle-setup-continue' );

			expect( wrapper.find( '.ext-neowiki-data-model-setup__settings' ).text() ).toContain( 'neowiki-bundle-setup-review-settings' );
		} );

		it( 'returns from the review to how the wiki works', async () => {
			setUp( { wikiHasSubjects: false } );
			const wrapper = await mountPage( true, 'setup' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );

			await wrapper.find( '.ext-neowiki-data-model-setup__settings button' ).trigger( 'click' );
			await flushPromises();

			expect( wrapper.find( '.ext-neowiki-wiki-settings' ).exists() ).toBe( true );
		} );

		it( 'saves how the wiki works as the install\'s first write', async () => {
			setUp( { wikiHasSubjects: false } );
			const wrapper = await mountPage( true, 'setup' );
			await chooseWikiType( wrapper, 'subject-first' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );

			await click( wrapper, 'neowiki-bundle-install-button' );

			expect( wiki.writes.slice( 0, 2 ) ).toEqual( [ 'save page:MediaWiki:NeoWiki', 'save schema:Agent' ] );
		} );

		it( 'installs nothing when how the wiki works could not be saved, saying why', async () => {
			setUp( { wikiHasSubjects: false } );
			const wrapper = await mountPage( true, 'setup' );
			await chooseWikiType( wrapper, 'subject-first' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			pageSaveFailure = 'Edit conflict';

			await click( wrapper, 'neowiki-bundle-install-button' );

			expect( [ wiki.writes, wrapper.find( '.cdx-message--error' ).text() ] ).toEqual( [ [], 'Edit conflict' ] );
		} );

		it( 'keeps how the wiki works through a reload', async () => {
			setUp( { wikiHasSubjects: false } );
			const before = await mountPage( true, 'setup' );
			await chooseWikiType( before, 'subject-first' );
			await click( before, 'neowiki-bundle-setup-continue' );
			before.unmount();

			const after = await mountPage( true, 'setup' );
			await click( after, 'neowiki-bundle-setup-continue' );
			await click( after, 'neowiki-bundle-setup-continue' );

			expect( after.find( '.ext-neowiki-data-model-setup__settings' ).text() ).toContain( 'neowiki-config-setting-subject-first-subject-first' );
		} );

		it( 'saves how the wiki works on Finish when starting empty', async () => {
			setUp( { wikiHasSubjects: false } );
			const wrapper = await mountPage( true, 'setup' );
			await chooseWikiType( wrapper, 'subject-first' );
			await click( wrapper, 'neowiki-bundle-setup-continue' );
			await chooseModel( wrapper, 'neowiki-bundle-setup-empty' );

			await click( wrapper, 'neowiki-bundle-setup-finish' );

			expect( [ savedPages.map( ( saved ) => saved.page ), wrapper.find( '.ext-neowiki-data-model-setup__done' ).text() ] )
				.toEqual( [ [ 'MediaWiki:NeoWiki' ], 'neowiki-bundle-setup-done neowiki-bundle-setup-nothing-installed' ] );
		} );

		it( 'heads how the wiki works, before the first install from a file or URL, as the install', async () => {
			setUp( { wikiHasSubjects: false } );
			const wrapper = await mountPage();

			await click( wrapper, 'neowiki-bundle-install-button' );

			expect( wrapper.find( 'h2' ).text() ).toBe( 'neowiki-bundle-install-title' );
		} );

		it( 'returns to the data model from how the wiki works, before the first install from a file or URL', async () => {
			setUp( { wikiHasSubjects: false } );
			const wrapper = await mountPage();
			await click( wrapper, 'neowiki-bundle-install-button' );

			await click( wrapper, 'cancel' );

			expect( wrapper.find( '.ext-neowiki-data-model__toolbar' ).exists() ).toBe( true );
		} );

	} );

	it( 'asks for the file to update a bundle installed from a URL from', async () => {
		wiki.records = [ vocabularies( { source: 'https://example.org/vocabularies.json' } ) ];
		vi.stubGlobal( 'fetch', async () => new Response( bundleFile( '1.1', {} ) ) );
		const wrapper = await mountPage();

		await updateFromFile( wrapper );

		expect( wrapper.find( 'input[type="file"]' ).exists() ).toBe( true );
	} );

	it( 'records the URL a bundle was installed from', async () => {
		wiki.records = [];
		vi.stubGlobal( 'fetch', async () => new Response( bundleFile( '1.0', {} ) ) );
		const wrapper = await mountPage();

		await click( wrapper, 'neowiki-bundle-install-button' );
		await wrapper.find( 'input[type="url"]' ).setValue( 'https://example.org/vocabularies.json' );
		await click( wrapper, 'neowiki-bundle-source-url-button' );
		await click( wrapper, 'neowiki-bundle-install-button' );

		expect( wiki.recordOf( 'Vocabularies' )?.source ).toBe( 'https://example.org/vocabularies.json' );
	} );

	it( 'refuses to update a bundle from a file that holds another', async () => {
		const wrapper = await mountPage();

		await updateFromFile( wrapper );
		await chooseFile( wrapper, JSON.stringify( { bundle: { name: 'Agents' }, schemas: { Agent: { propertyDefinitions: {} } } } ) );

		expect( wrapper.find( '.cdx-message--error' ).text() ).toBe( 'neowiki-bundle-other-bundleAgentsVocabularies' );
	} );

	it( 'exports the chosen Schemas as a model bundle named as the user names it', async () => {
		const wrapper = await mountPage( true, 'export' );

		await wrapper.find( '.ext-neowiki-bundle-export input[type="checkbox"]' ).setValue( false );
		await wrapper.findAll<HTMLInputElement>( '.ext-neowiki-bundle-export__schema input[type="checkbox"]' )[ 0 ].setValue( true );
		const textInputs = wrapper.findAll<HTMLInputElement>( '.ext-neowiki-bundle-export .cdx-text-input__input' );
		await textInputs[ 0 ].setValue( 'Vocabularies' );
		await textInputs[ 1 ].setValue( '2.0' );
		await click( wrapper, 'neowiki-bundle-export-button' );

		expect( downloads.map( ( download ) => download.fileName ) ).toEqual( [ 'Vocabularies-2.0.json' ] );
		const exported = JSON.parse( downloads[ 0 ].content );
		expect( exported.bundle ).toEqual( { name: 'Vocabularies', version: '2.0' } );
		expect( Object.keys( exported.schemas ) ).toEqual( [ 'Gender Types' ] );
	} );

	it( 'exports a model bundle of Mappings alone', async () => {
		wiki.mappings.set( 'CIDOC-CRM', { version: 1, schemas: {} } );
		const wrapper = await mountPage( true, 'export' );

		await checkboxLabelled( wrapper, 'neowiki-bundle-preview-all2' ).setValue( false );
		await checkboxLabelled( wrapper, 'CIDOC-CRM' ).setValue( false );
		await wrapper.findAll<HTMLInputElement>( '.ext-neowiki-bundle-export .cdx-text-input__input' )[ 0 ].setValue( 'ECHOLOT to EDM' );
		await click( wrapper, 'neowiki-bundle-export-button' );

		const exported = JSON.parse( downloads[ 0 ].content );
		expect( [ Object.keys( exported.schemas ), Object.keys( exported.mappings ) ] ).toEqual( [ [], [ 'EDM' ] ] );
	} );

	it( 'offers no export while no Schema and no Mapping is chosen', async () => {
		const wrapper = await mountPage( true, 'export' );

		await choosePlainExport( wrapper );
		await checkboxLabelled( wrapper, 'neowiki-bundle-preview-all2' ).setValue( false );
		await checkboxLabelled( wrapper, 'EDM' ).setValue( false );

		expect( button( wrapper, 'neowiki-bundle-export-button' ).element.disabled ).toBe( true );
	} );

	it( 'lets a user who may not install bundles name the export', async () => {
		const wrapper = await mountPage( false, 'export' );

		await wrapper.findAll<HTMLInputElement>( '.ext-neowiki-bundle-export .cdx-text-input__input' )[ 0 ].setValue( 'Vocabularies' );
		await click( wrapper, 'neowiki-bundle-export-button' );

		expect( JSON.parse( downloads[ 0 ].content ).bundle ).toEqual( { name: 'Vocabularies' } );
	} );

	it( 'reads no install record and no bundle\'s source for the export', async () => {
		wiki.records = [ vocabularies( { source: 'https://example.org/vocabularies.json' } ) ];
		const readRecords = vi.spyOn( wiki, 'getInstallRecords' );
		const fetched = vi.fn();
		vi.stubGlobal( 'fetch', fetched );

		await mountPage( true, 'export' );

		expect( [ readRecords.mock.calls.length, fetched.mock.calls.length ] ).toEqual( [ 0, 0 ] );
	} );

	it( 'links to the export on its subpage', async () => {
		const wrapper = await mountPage();

		expect( exportLink( wrapper )?.attributes( 'href' ) ).toBe( '/wiki/Special:DataModel/export' );
	} );

	it( 'leads back to the data model on cancelling the export', async () => {
		const wrapper = await mountPage( true, 'export' );

		const cancel = wrapper.findAll( '.ext-neowiki-bundle-export__actions a' ).find( ( link ) => link.text() === 'cancel' );

		expect( cancel?.attributes( 'href' ) ).toBe( '/wiki/Special:DataModel' );
	} );

	it( 'exports a plain export, named after the wiki, even once a name was typed', async () => {
		const wrapper = await mountPage( true, 'export' );

		await wrapper.findAll<HTMLInputElement>( '.ext-neowiki-bundle-export .cdx-text-input__input' )[ 0 ].setValue( 'Vocabularies' );
		await choosePlainExport( wrapper );
		await click( wrapper, 'neowiki-bundle-export-button' );

		expect( downloads.map( ( download ) => download.fileName ) ).toEqual( [ 'wiki.example.org-data-model.json' ] );
		expect( JSON.parse( downloads[ 0 ].content ) ).not.toHaveProperty( 'bundle' );
	} );

	describe( 'uninstalling a bundle', () => {

		async function chooseUninstall( wrapper: VueWrapper ): Promise<void> {
			await chooseFromMenu( wrapper, 'neowiki-bundle-more-actionsVocabularies', 'neowiki-bundle-uninstall' );
			await flushPromises();
		}

		function tickedItems( wrapper: VueWrapper ): string[] {
			return wrapper.findAll( '.ext-neowiki-item-list tbody tr' )
				.filter( ( row ) => row.find<HTMLInputElement>( 'input[type="checkbox"]' ).element.checked )
				.map( ( row ) => row.find( '.ext-neowiki-item-list__name' ).text() );
		}

		it( 'is offered to a user who may also delete pages', async () => {
			const wrapper = await mountPage();

			await wrapper.find( 'button[aria-label="neowiki-bundle-more-actionsVocabularies"]' ).trigger( 'click' );

			expect( wrapper.findAll( '.cdx-menu-item' ).map( ( item ) => item.text() ) ).toContain( 'neowiki-bundle-uninstall' );
		} );

		it( 'heads the review as an install, with the bundle\'s name, version and description as its row has them', async () => {
			wiki.records = [ vocabularies( { version: '1.2', description: 'Controlled lists' } ) ];
			const wrapper = await mountPage();

			await chooseUninstall( wrapper );

			expect( [
				wrapper.find( '.ext-neowiki-bundle-uninstall__title' ).text(),
				wrapper.find( '.ext-neowiki-bundle-summary__name' ).text(),
				wrapper.find( '.ext-neowiki-bundle-summary__version' ).text(),
				wrapper.find( '.ext-neowiki-bundle-summary__detail' ).text(),
			] ).toEqual( [ 'neowiki-bundle-uninstall-title', 'Vocabularies', '1.2', 'Controlled lists' ] );
		} );

		it( 'is not offered to a user who may not delete pages', async () => {
			mayDelete = false;
			const wrapper = await mountPage();

			await wrapper.find( 'button[aria-label="neowiki-bundle-more-actionsVocabularies"]' ).trigger( 'click' );

			expect( wrapper.findAll( '.cdx-menu-item' ).map( ( item ) => item.text() ) ).not.toContain( 'neowiki-bundle-uninstall' );
		} );

		it( 'ticks what the bundle created, leaving unticked what this wiki changed since', async () => {
			const wrapper = await mountPage();

			await chooseUninstall( wrapper );

			expect( tickedItems( wrapper ) ).toEqual( [ 'Gender Types', 'female' ] );
		} );

		it( 'removes what is ticked, with the install record', async () => {
			const wrapper = await mountPage();
			await chooseUninstall( wrapper );

			await rowCheckbox( wrapper, 'male (edited)' ).setValue( true );
			await click( wrapper, 'neowiki-bundle-uninstall-button' );

			expect( wiki.writes ).toEqual( [
				`delete subject:${ FEMALE_ID } with its page`,
				`delete subject:${ MALE_ID } with its page`,
				'delete schema:Gender Types',
			] );
			expect( wiki.records ).toEqual( [] );
		} );

		it( 'keeps a Subject left unticked, with the Schema it uses', async () => {
			const wrapper = await mountPage();
			await chooseUninstall( wrapper );

			await click( wrapper, 'neowiki-bundle-uninstall-button' );

			expect( wiki.writes ).toEqual( [ `delete subject:${ FEMALE_ID } with its page` ] );
			expect( [ wiki.subjects.has( MALE_ID ), wiki.schemas.has( 'Gender Types' ), wiki.records ] ).toEqual( [ true, true, [] ] );
		} );

		it( 'keeps every item, forgetting the bundle, when nothing is ticked', async () => {
			const wrapper = await mountPage();
			await chooseUninstall( wrapper );

			await rowCheckbox( wrapper, 'Gender Types' ).setValue( false );
			await rowCheckbox( wrapper, 'female' ).setValue( false );
			await click( wrapper, 'neowiki-bundle-uninstall-button' );

			expect( [ wiki.writes, wiki.subjects.size, wiki.records ] ).toEqual( [ [], 2, [] ] );
		} );

		it( 'says what it removed, and what it kept and why', async () => {
			const wrapper = await mountPage();
			await chooseUninstall( wrapper );

			await click( wrapper, 'neowiki-bundle-uninstall-button' );

			expect( wrapper.find( '.ext-neowiki-install-results' ).text() ).toContain( 'neowiki-bundle-uninstalledVocabularies: neowiki-bundle-count-removed1' );
			expect( wrapper.find( '.ext-neowiki-install-results__reason' ).text() ).toBe( 'neowiki-bundle-result-keptneowiki-bundle-remove-blocked-used' );
		} );

		it( 'says it removed nothing when nothing was ticked', async () => {
			const wrapper = await mountPage();
			await chooseUninstall( wrapper );
			await rowCheckbox( wrapper, 'Gender Types' ).setValue( false );
			await rowCheckbox( wrapper, 'female' ).setValue( false );

			await click( wrapper, 'neowiki-bundle-uninstall-button' );

			expect( wrapper.find( '.ext-neowiki-install-results' ).text() ).toBe( 'neowiki-bundle-uninstalledVocabularies: neowiki-bundle-count-nothing-removed' );
		} );

		it( 'lists what goes, unchanged since the bundle created it, without a status', async () => {
			const wrapper = await mountPage();

			await chooseUninstall( wrapper );

			expect( itemRow( wrapper, 'female' ).find( '.ext-neowiki-item-list__state' ).text() ).toBe( '' );
		} );

		it( 'marks what this wiki changed since the bundle created it', async () => {
			const wrapper = await mountPage();

			await chooseUninstall( wrapper );

			expect( itemRow( wrapper, 'male (edited)' ).find( '.ext-neowiki-item-list__state' ).text() ).toBe( 'neowiki-bundle-state-changed' );
		} );

		it( 'lists apart what stays, and why', async () => {
			wiki.records = [ found( vocabularies(), MALE_ID ) ];
			const wrapper = await mountPage();

			await chooseUninstall( wrapper );

			expect( stayRows( wrapper ) ).toEqual( [
				[ 'Gender Types', 'neowiki-bundle-remove-blocked-used' ],
				[ 'male (edited)', 'neowiki-bundle-stays-found' ],
			] );
		} );

		it( 'lists the installed bundles anew once one was uninstalled from among them', async () => {
			const wrapper = await mountPage();
			await chooseUninstall( wrapper );
			await click( wrapper, 'neowiki-bundle-uninstall-button' );

			await click( wrapper, 'neowiki-bundle-back' );

			expect( bundleRows( wrapper ) ).toEqual( [] );
		} );

		it( 'returns to the data model once a bundle was uninstalled from its page', async () => {
			vi.stubGlobal( 'location', { href: '' } );
			const wrapper = await mountPage( true, 'bundle', 'Vocabularies' );
			await chooseUninstall( wrapper );
			await click( wrapper, 'neowiki-bundle-uninstall-button' );

			await click( wrapper, 'neowiki-bundle-back' );

			expect( location.href ).toBe( '/wiki/Special:DataModel' );
		} );

		it( 'removes nothing when cancelled', async () => {
			const wrapper = await mountPage();
			await chooseUninstall( wrapper );

			await click( wrapper, 'cancel' );

			expect( [ wiki.writes, bundleRows( wrapper ).length ] ).toEqual( [ [], 1 ] );
		} );

	} );

} );
