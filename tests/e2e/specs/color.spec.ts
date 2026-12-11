import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { createLayout, createSchema, createSubjectPage, pageJson, uniqueName } from '../wikiApi';

test( 'a color shows its code in rgb when its Schema says so', async ( { page, request } ) => {
	const pageTitle = await createPaintingPage( request, { Accent: '#ff5733' }, { codeNotation: 'rgb' } );

	await page.goto( `index.php?title=${ encodeURIComponent( pageTitle ) }` );

	await expect( page.locator( '.ext-redherb-color-display' ) ).toHaveText( 'rgb(255, 87, 51)' );
} );

test( 'a color shows its code in hsl, whatever its hue, when its Schema says so', async ( { page, request } ) => {
	const pageTitle = await createPaintingPage(
		request,
		{ Red: '#ff5733', Green: '#33cc66', Blue: '#3366cc', Grey: '#808080' },
		{ codeNotation: 'hsl' }
	);

	await page.goto( `index.php?title=${ encodeURIComponent( pageTitle ) }` );

	await expect( page.locator( '.ext-redherb-color-display' ) ).toHaveText( [
		'hsl(11, 100%, 60%)',
		'hsl(140, 60%, 50%)',
		'hsl(220, 60%, 50%)',
		'hsl(0, 0%, 50%)'
	] );
} );

test( 'a color whose Schema hides the code shows its swatch alone, named by the code', async ( { page, request } ) => {
	const pageTitle = await createPaintingPage( request, { Accent: '#ff5733' }, { showCode: false } );

	await page.goto( `index.php?title=${ encodeURIComponent( pageTitle ) }` );

	const display = page.locator( '.ext-redherb-color-display' );
	await expect( display ).toHaveText( '' );
	await expect( display.getByRole( 'img', { name: '#ff5733' } ) ).toBeVisible();
} );

test( 'a color\'s swatch keeps its color in forced colors mode', async ( { page, request } ) => {
	const pageTitle = await createPaintingPage( request, { Accent: '#ff5733' }, { showCode: false } );
	await page.emulateMedia( { forcedColors: 'active' } );

	await page.goto( `index.php?title=${ encodeURIComponent( pageTitle ) }` );

	await expect( page.getByRole( 'img', { name: '#ff5733' } ) ).toHaveCSS( 'background-color', 'rgb(255, 87, 51)' );
} );

test( 'the Layout editor stores the notation picked for a color', async ( { page, request } ) => {
	const layoutName = await createPaintingLayout( request, {}, {} );

	const dialog = await openAccentInLayoutEditor( page, layoutName );
	await dialog.getByRole( 'combobox', { name: 'Written as' } ).click();
	await page.getByRole( 'option', { name: /^RGB/ } ).click();
	await saveLayout( dialog );

	expect( await displayRules( request, layoutName ) ).toEqual( [
		{ property: 'Accent', displayAttributes: { codeNotation: 'rgb' } }
	] );
} );

test( 'the Layout editor stores nothing once the Schema\'s settings are picked again', async ( { page, request } ) => {
	const layoutName = await createPaintingLayout( request, { codeNotation: 'rgb' }, { showCode: false, codeNotation: 'hsl' } );

	const dialog = await openAccentInLayoutEditor( page, layoutName );
	await dialog.getByRole( 'checkbox', { name: 'Show the color code' } ).check();
	await dialog.getByRole( 'combobox', { name: 'Written as' } ).click();
	await page.getByRole( 'option', { name: /^RGB \(default\)/ } ).click();
	await saveLayout( dialog );

	expect( await displayRules( request, layoutName ) ).toEqual( [ { property: 'Accent' } ] );
} );

test( 'hiding a color\'s code in the Layout editor hides how it is written and stores that', async ( { page, request } ) => {
	const layoutName = await createPaintingLayout( request, {}, {} );

	const dialog = await openAccentInLayoutEditor( page, layoutName );
	const writtenAs = dialog.getByRole( 'combobox', { name: 'Written as' } );
	await expect( writtenAs ).toBeVisible();
	await dialog.getByRole( 'checkbox', { name: 'Show the color code' } ).uncheck();
	await expect( writtenAs ).toBeHidden();
	await saveLayout( dialog );

	expect( await displayRules( request, layoutName ) ).toEqual( [
		{ property: 'Accent', displayAttributes: { showCode: false } }
	] );
} );

test( 'the Schema editor stores a color\'s code hidden and how it is written', async ( { page, request } ) => {
	const schemaName = await createPaintingSchema( request, {} );

	const dialog = await openAccentInSchemaEditor( page, schemaName );
	await dialog.getByRole( 'combobox', { name: 'Written as' } ).click();
	await page.getByRole( 'option', { name: /^HSL/ } ).click();
	await dialog.getByRole( 'checkbox', { name: 'Show the color code' } ).uncheck();
	await saveSchema( dialog );

	expect( await accentDefinition( request, schemaName ) ).toMatchObject( { showCode: false, codeNotation: 'hsl' } );
} );

test( 'the Schema editor stores nothing for a color set back to how colors show by default', async ( { page, request } ) => {
	const schemaName = await createPaintingSchema( request, { showCode: false, codeNotation: 'rgb' } );

	const dialog = await openAccentInSchemaEditor( page, schemaName );
	await dialog.getByRole( 'checkbox', { name: 'Show the color code' } ).check();
	await dialog.getByRole( 'combobox', { name: 'Written as' } ).click();
	await page.getByRole( 'option', { name: /^Hex \(default\)/ } ).click();
	await saveSchema( dialog );

	const accent = await accentDefinition( request, schemaName );
	expect( accent ).not.toHaveProperty( 'showCode' );
	expect( accent ).not.toHaveProperty( 'codeNotation' );
} );

test( 'the Schema editor stores the severity picked for a color\'s allowed palette', async ( { page, request } ) => {
	const schemaName = await createPaintingSchema( request, { allowedColors: [ '#ff5733' ] } );

	const dialog = await openAccentInSchemaEditor( page, schemaName );
	await dialog.getByRole( 'button', { name: /Allowed palette/ } ).click();
	await dialog.getByRole( 'option', { name: /^Error/ } ).click();
	await saveSchema( dialog );

	expect( await accentDefinition( request, schemaName ) ).toMatchObject( {
		allowedColors: { value: [ '#ff5733' ], severity: 'error' }
	} );
} );

/**
 * @param colors The color of each property, keyed by its name
 */
async function createPaintingPage(
	request: APIRequestContext,
	colors: Record<string, string>,
	displayAttributes: object
): Promise<string> {
	const schemaName = uniqueName( 'Painting' );
	const pageTitle = uniqueName( 'The Starry Night' );
	const names = Object.keys( colors );

	await createSchema( request, schemaName, Object.fromEntries(
		names.map( ( name ) => [ name, { type: 'color', ...displayAttributes } ] )
	) );
	await createSubjectPage( request, {
		pageTitle,
		label: 'The Starry Night',
		schema: schemaName,
		statements: Object.fromEntries(
			names.map( ( name ) => [ name, { propertyType: 'color', value: [ colors[ name ] ] } ] )
		)
	} );

	return pageTitle;
}

async function createPaintingSchema( request: APIRequestContext, attributes: object ): Promise<string> {
	const schemaName = uniqueName( 'Painting' );
	await createSchema( request, schemaName, { Accent: { type: 'color', ...attributes } } );
	return schemaName;
}

async function createPaintingLayout(
	request: APIRequestContext,
	schemaDisplayAttributes: object,
	layoutDisplayAttributes: object
): Promise<string> {
	const schemaName = await createPaintingSchema( request, schemaDisplayAttributes );
	const layoutName = uniqueName( 'Painting card' );

	await createLayout( request, layoutName, {
		schema: schemaName,
		type: 'infobox',
		displayRules: [ { property: 'Accent', displayAttributes: layoutDisplayAttributes } ]
	} );

	return layoutName;
}

async function openAccentInLayoutEditor( page: Page, layoutName: string ): Promise<Locator> {
	await page.goto( `index.php?title=Layout:${ encodeURIComponent( layoutName ) }` );
	await page.getByRole( 'button', { name: 'Edit layout' } ).click();
	const dialog = page.getByRole( 'dialog' );
	await dialog.locator( 'li[data-mw-neowiki-property="Accent"]' ).click();
	return dialog;
}

async function openAccentInSchemaEditor( page: Page, schemaName: string ): Promise<Locator> {
	await page.goto( `index.php?title=Schema:${ encodeURIComponent( schemaName ) }` );
	await page.getByRole( 'button', { name: 'Edit schema' } ).click();
	const dialog = page.getByRole( 'dialog', { name: `Editing ${ schemaName } schema` } );
	await dialog.getByRole( 'option', { name: 'Accent' } ).click();
	return dialog;
}

async function saveSchema( dialog: Locator ): Promise<void> {
	await dialog.getByRole( 'button', { name: 'Save schema' } ).click();
	await expect( dialog ).toBeHidden();
}

async function accentDefinition( request: APIRequestContext, schemaName: string ): Promise<object> {
	return ( await pageJson( request, `Schema:${ schemaName }` ) as { propertyDefinitions: { Accent: object } } )
		.propertyDefinitions.Accent;
}

async function saveLayout( dialog: Locator ): Promise<void> {
	await dialog.getByRole( 'button', { name: 'Save layout' } ).click();
	await expect( dialog ).toBeHidden();
}

async function displayRules( request: APIRequestContext, layoutName: string ): Promise<unknown> {
	return ( await pageJson( request, `Layout:${ layoutName }` ) as { displayRules: unknown } ).displayRules;
}
