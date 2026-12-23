import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { createSchema, createSubjectPage, savePage, uniqueName } from '../wikiApi';

type MediaWikiGlobal = {
	config: { get: ( name: string ) => string[] | null };
	loader: { getState: ( moduleName: string ) => string | null };
};

test( 'a Subject shows on its page when the page content arrives after NeoWiki\'s scripts have run', async ( { page, request } ) => {
	const pageTitle = uniqueName( 'Acme' );
	await createMottoSubjectPage( request, pageTitle );
	await holdBackContentUntilNeoWikiScriptsRan( page, pageTitle );

	await page.goto( `index.php?title=${ encodeURIComponent( pageTitle ) }` );

	await expect( page.locator( '.ext-neowiki-infobox__value' ) ).toHaveText( 'Make things' );
	await expect( page.locator( 'script[src="content-gate.js"]' ) ).toBeAttached();
} );

test( 'a Subject page loads no editing code while the viewer only reads it', async ( { page, request } ) => {
	const pageTitle = uniqueName( 'Acme' );
	await createMottoSubjectPage( request, pageTitle );

	await page.goto( `index.php?title=${ encodeURIComponent( pageTitle ) }` );
	await expect( page.locator( '.ext-neowiki-infobox__value' ) ).toHaveText( 'Make things' );
	await waitForNeoWikiScripts( page );

	expect( await moduleState( page, 'ext.neowiki.editing' ) ).toBe( 'registered' );
} );

test( 'a first edit on a Subject page loads the Subject editor alone', async ( { page, request } ) => {
	const pageTitle = uniqueName( 'Acme' );
	await createMottoSubjectPage( request, pageTitle );
	await page.goto( `index.php?title=${ encodeURIComponent( pageTitle ) }` );

	await page.getByRole( 'button', { name: 'Edit' } ).first().click();

	await expect( page.getByRole( 'dialog' ) ).toBeVisible();
	await page.waitForLoadState( 'networkidle' );
	expect( await moduleState( page, 'ext.neowiki.pages' ) ).toBe( 'registered' );
} );

test( 'a page with a Subject creator button loads no editing code until the viewer reaches for it', async ( { page, request } ) => {
	const schemaName = uniqueName( 'Company' );
	const pageTitle = uniqueName( 'Companies' );
	await createSchema( request, schemaName, { Motto: { type: 'text' } } );
	await savePage( request, pageTitle, `{{#create_subject: schema=${ schemaName } | page=new}}` );

	await page.goto( `index.php?title=${ encodeURIComponent( pageTitle ) }` );
	const button = page.locator( '.ext-neowiki-create-subject-button button' );
	await expect( button ).toBeVisible();
	await waitForNeoWikiScripts( page );
	const editingCodeBeforeClick = await moduleState( page, 'ext.neowiki.editing' );
	await button.click();

	await expect( page.getByRole( 'dialog' ) ).toBeVisible();
	expect( editingCodeBeforeClick ).toBe( 'registered' );
} );

test( 'a page outside the content namespaces shows the progress while its Subject creator loads', async ( { page, request } ) => {
	const schemaName = uniqueName( 'Company' );
	const pageTitle = `Help:${ uniqueName( 'Companies' ) }`;
	await createSchema( request, schemaName, { Motto: { type: 'text' } } );
	await savePage( request, pageTitle, `{{#create_subject: schema=${ schemaName } | page=new}}` );
	const editingCode = Promise.withResolvers<void>();
	await page.route( /load\.php.*modules=[^&]*ext\.neowiki\.editing/, async ( route ) => {
		await editingCode.promise;
		await route.continue();
	} );

	await page.goto( `index.php?title=${ encodeURIComponent( pageTitle ) }` );
	await page.locator( '.ext-neowiki-create-subject-button button' ).click();

	// Codex hides its progress bar from assistive technology, which hears the dialog take the focus instead.
	await expect( page.getByRole( 'progressbar', { name: 'Opening the editor', includeHidden: true } ) ).toBeVisible();
	editingCode.resolve();
	await expect( page.getByRole( 'dialog' ) ).toBeVisible();
} );

async function createMottoSubjectPage( request: APIRequestContext, pageTitle: string ): Promise<void> {
	const schemaName = uniqueName( 'Company' );

	await createSchema( request, schemaName, { Motto: { type: 'text' } } );
	await createSubjectPage( request, {
		pageTitle,
		label: 'Acme',
		schema: schemaName,
		statements: {
			Motto: { propertyType: 'text', value: [ 'Make things' ] }
		}
	} );
}

/**
 * Stops the browser parsing the page just before its content, as when that part of the HTML is still on a slow
 * connection, while scripts loaded so far keep running.
 */
async function holdBackContentUntilNeoWikiScriptsRan( page: Page, pageTitle: string ): Promise<void> {
	await page.route( ( url ) => url.searchParams.get( 'title' ) === pageTitle, async ( route ) => {
		const response = await route.fetch();
		const body = ( await response.text() )
			.replace( '<div id="mw-content-text"', '<script src="content-gate.js"></script>$&' );

		await route.fulfill( { response, body } );
	} );

	await page.route( '**/content-gate.js', async ( route ) => {
		await waitForNeoWikiScripts( page );
		await route.fulfill( { contentType: 'text/javascript', body: '' } );
	} );
}

/**
 * NeoWiki's UI waits for the module that starts it and the frontend modules of other extensions.
 */
async function waitForNeoWikiScripts( page: Page ): Promise<void> {
	await page.waitForFunction( () => {
		const mw = ( window as unknown as { mw?: MediaWikiGlobal } ).mw;

		if ( mw === undefined ) {
			return false;
		}

		return [ 'ext.neowiki', ...( mw.config.get( 'wgNeoWikiFrontendModules' ) ?? [] ) ]
			.every( ( moduleName ) => mw.loader.getState( moduleName ) === 'ready' );
	} );
}

async function moduleState( page: Page, moduleName: string ): Promise<string | null> {
	return page.evaluate(
		( name ) => ( window as unknown as { mw: MediaWikiGlobal } ).mw.loader.getState( name ),
		moduleName
	);
}
