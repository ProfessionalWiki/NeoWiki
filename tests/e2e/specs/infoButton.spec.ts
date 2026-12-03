import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { createSchema, createSubjectPage, uniqueName } from '../wikiApi';

test( 'an info button sits on the space after its field\'s label text, outside the field\'s name', async ( { page, request } ) => {
	const dialog = await editSubjectWithDescribedProperty( page, request );

	const button = dialog.getByRole( 'button', { name: 'About Founded' } );
	const field = dialog.locator( '.cdx-field', { has: page.getByRole( 'spinbutton', { name: 'Founded (optional)' } ) } );

	expect( await distanceBetweenCentres( button, field.locator( '.ext-neowiki-info-button-space' ) ) ).toBeLessThan( 1 );
} );

// The text lies over the field's input, or over the next field's control, which the press must not reach.
test( 'a press on an info text closes it and reaches nothing under it', async ( { page, request } ) => {
	const dialog = await editSubjectWithDescribedProperty( page, request );
	await dialog.getByRole( 'button', { name: 'About Founded' } ).click();
	const input = dialog.getByRole( 'spinbutton', { name: 'Founded (optional)' } );
	// The text shown, not its copy that screen readers read.
	const shownText = dialog.locator( '.ext-neowiki-info-button__tooltip' );
	await expect( shownText ).toBeVisible();
	const press = await centreOf( shownText );

	await page.mouse.click( press.x, press.y );

	await expect( shownText ).toHaveCount( 0 );
	await expect( input ).not.toBeFocused();
} );

async function editSubjectWithDescribedProperty( page: Page, request: APIRequestContext ): Promise<Locator> {
	const schemaName = uniqueName( 'Company' );
	const pageTitle = uniqueName( 'Acme' );
	await createSchema( request, schemaName, { Founded: { type: 'number', description: 'The year it began' } } );
	await createSubjectPage( request, {
		pageTitle,
		label: pageTitle,
		schema: schemaName,
		statements: { Founded: { propertyType: 'number', value: 1999 } }
	} );

	await page.goto( `index.php?title=${ encodeURIComponent( pageTitle ) }` );
	await page.getByRole( 'button', { name: 'Edit', exact: true } ).click();

	return page.getByRole( 'dialog', { name: 'Edit subject' } );
}

async function centreOf( element: Locator ): Promise<{ x: number; y: number }> {
	const box = await element.boundingBox();

	return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
}

async function distanceBetweenCentres( element: Locator, other: Locator ): Promise<number> {
	const centre = await centreOf( element );
	const otherCentre = await centreOf( other );

	return Math.hypot( centre.x - otherCentre.x, centre.y - otherCentre.y );
}
