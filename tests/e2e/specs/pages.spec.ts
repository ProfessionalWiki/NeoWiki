import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { moduleState } from '../resourceLoader';
import { createSchema, createSubjectPage, savePage, uniqueName } from '../wikiApi';

const APPS = [
	'schema-display',
	'layout-display',
	'schemas',
	'subjects',
	'layouts',
	'mappings',
	'manage-subjects',
	'create-subject',
	'overview',
	'config-editor'
];

test( 'wikitext that copies the elements NeoWiki\'s own pages mount on gets none of their apps', async ( { page, request } ) => {
	const schemaName = uniqueName( 'Company' );
	const pageTitle = uniqueName( 'Acme' );
	await createSchema( request, schemaName, {} );
	await createSubjectPage( request, { pageTitle, label: 'Acme', schema: schemaName, statements: {} } );
	await savePage( request, pageTitle, APPS.map( ( app ) =>
		`<div class="copied-mount" id="ext-neowiki-${ app }" data-mw-neowiki-app="${ app }"></div>`
	).join( '\n' ) );

	// The Schema and Layout displays read the page's revision before they mount.
	const revisionRequests: string[] = [];
	page.on( 'request', ( sent ) => {
		if ( sent.url().includes( '/v1/revision/' ) ) {
			revisionRequests.push( sent.url() );
		}
	} );

	await page.goto( `index.php?title=${ encodeURIComponent( pageTitle ) }` );
	await page.getByRole( 'button', { name: 'Edit', exact: true } ).click();
	await loadPagesModuleFromSchemaBadge( page, schemaName );

	await expect( page.locator( '.copied-mount' ) ).toHaveCount( APPS.length );
	await expect( page.locator( '.copied-mount.ext-neowiki-ui' ) ).toHaveCount( 0 );
	expect( revisionRequests ).toEqual( [] );
} );

// Other specs open the remaining pages.
for ( const [ title, appRoot ] of [
	[ 'Special:Subjects', '.ext-neowiki-subjects-page' ],
	[ 'Special:Layouts', '.ext-neowiki-layouts-page' ],
	[ 'Special:Mappings', '.ext-neowiki-mappings-page' ],
	[ 'Special:NeoWiki', '.ext-neowiki-overview' ]
] ) {
	test( `${ title } shows its app`, async ( { page } ) => {
		await page.goto( `index.php?title=${ title }` );

		await expect( page.locator( appRoot ) ).toBeVisible();
	} );
}

test.describe( 'the settings page', () => {
	// Until its first save, MediaWiki answers with this status, and the form shows all the same.
	test.use( { expectedErrorStatus: 404 } );

	test( 'shows its app', async ( { page } ) => {
		await page.goto( 'index.php?title=MediaWiki:NeoWiki' );

		await expect( page.locator( '.ext-neowiki-config-editor' ) ).toBeVisible();
	} );
} );

/**
 * On a content page, the Subject editor's Schema badge loads the module that holds the apps of NeoWiki's own pages.
 */
async function loadPagesModuleFromSchemaBadge( page: Page, schemaName: string ): Promise<void> {
	const badge = page.getByRole( 'dialog', { name: 'Edit subject' } ).getByRole( 'link', { name: schemaName } );

	// The badge loads nothing until the viewer's rights are known.
	await expect( async () => {
		await page.mouse.move( 0, 0 );
		await badge.hover();
		expect( await moduleState( page, 'ext.neowiki.pages' ) ).not.toBe( 'registered' );
	} ).toPass();
	await expect.poll( () => moduleState( page, 'ext.neowiki.pages' ) ).toBe( 'ready' );
}
