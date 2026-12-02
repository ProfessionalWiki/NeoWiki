import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { createLayout, createSchema, uniqueName } from '../wikiApi';

// What the editors' keys do with the real Codex around them: its menus, dialogs and focus trap.

test( 'Escape in a property\'s fields goes back to its row in the Schema editor', async ( { page, request } ) => {
	const dialog = await openSchemaEditor( page, request );
	await dialog.getByRole( 'option', { name: 'Beta' } ).click();

	await page.keyboard.press( 'Escape' );

	await expect( dialog.getByRole( 'option', { name: 'Beta' } ) ).toBeFocused();
} );

test( 'the confirmation to discard changes opens on keeping them', async ( { page, request } ) => {
	const dialog = await openSchemaEditor( page, request );
	await dialog.getByRole( 'option', { name: 'Alpha' } ).focus();
	await page.keyboard.press( 'Delete' );

	await page.keyboard.press( 'Escape' );

	await expect( page.getByRole( 'button', { name: 'Keep editing' } ) ).toBeFocused();
} );

test( 'Escape that closes a menu in a property\'s Display Attributes leaves them open', async ( { page, request } ) => {
	const dialog = await openAccentInLayoutEditor( page, request );
	await dialog.getByRole( 'combobox', { name: 'Written as' } ).click();
	await expect( page.getByRole( 'option', { name: /^RGB/ } ) ).toBeVisible();

	await page.keyboard.press( 'Escape' );

	await expect( dialog.getByRole( 'combobox', { name: 'Written as' } ) ).toBeFocused();
	await expect( dialog.locator( '.ext-neowiki-display-rule-editor' ) ).toBeVisible();
} );

test( 'Tab pressed while a property\'s Display Attributes slide in stays in the dialog', async ( { page, request } ) => {
	const dialog = await openLayoutEditor( page, request );
	await dialog.locator( 'li[data-mw-neowiki-property="Accent"]' ).focus();

	await page.keyboard.press( 'Enter' );
	for ( let tab = 0; tab < 4; tab++ ) {
		await page.keyboard.press( 'Tab' );
	}

	// Once the list has gone, where a focus left in it would have dropped to the page.
	await expect( dialog.locator( 'li[data-mw-neowiki-property="Accent"]' ) ).toBeHidden();
	expect( await page.evaluate( () => document.activeElement?.closest( '[role="dialog"]' ) !== null ) ).toBe( true );
} );

async function openSchemaEditor( page: Page, request: APIRequestContext ): Promise<Locator> {
	const schemaName = uniqueName( 'Keys' );
	await createSchema( request, schemaName, {
		Alpha: { type: 'text' },
		Beta: { type: 'text' },
		Gamma: { type: 'text' },
	} );

	await page.goto( `index.php?title=Schema:${ encodeURIComponent( schemaName ) }` );
	await page.getByRole( 'button', { name: 'Edit schema' } ).click();

	return page.getByRole( 'dialog', { name: `Editing ${ schemaName } schema` } );
}

async function openLayoutEditor( page: Page, request: APIRequestContext ): Promise<Locator> {
	const schemaName = uniqueName( 'Painting' );
	const layoutName = uniqueName( 'Painting card' );
	await createSchema( request, schemaName, { Accent: { type: 'color' }, Title: { type: 'text' } } );
	await createLayout( request, layoutName, {
		schema: schemaName,
		type: 'infobox',
		displayRules: [ { property: 'Accent' }, { property: 'Title' } ],
	} );

	await page.goto( `index.php?title=Layout:${ encodeURIComponent( layoutName ) }` );
	await page.getByRole( 'button', { name: 'Edit layout' } ).click();
	const dialog = page.getByRole( 'dialog' );
	await expect( dialog.locator( 'li[data-mw-neowiki-property="Accent"]' ) ).toBeVisible();

	return dialog;
}

async function openAccentInLayoutEditor( page: Page, request: APIRequestContext ): Promise<Locator> {
	const dialog = await openLayoutEditor( page, request );
	await dialog.locator( 'li[data-mw-neowiki-property="Accent"]' ).click();

	return dialog;
}
