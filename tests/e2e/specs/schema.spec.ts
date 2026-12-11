import type { Locator, Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { createSchema, createSubjectPage, pageJson, uniqueName } from '../wikiApi';

test( 'a new Schema saves a Relation property with its target Schema', async ( { page, request } ) => {
	const targetName = uniqueName( 'Target' );
	const schemaName = uniqueName( 'Source' );
	await createSchema( request, targetName, {} );

	await page.goto( 'index.php?title=Special:Schemas' );
	await page.getByRole( 'button', { name: 'Create schema' } ).click();
	const dialog = schemaCreator( page );
	// The Schema's name, in the pane of the Schema row the dialog opens on.
	await dialog.getByRole( 'textbox', { name: 'Name', exact: true } ).fill( schemaName );
	await dialog.getByRole( 'button', { name: 'Add property definition' } ).click();
	await dialog.getByRole( 'textbox', { name: 'Name', exact: true } ).fill( 'Employer' );
	await typeSelect( dialog ).click();
	await page.getByRole( 'option', { name: 'Relation' } ).click();
	const targetSchemas = dialog.getByRole( 'combobox', { name: 'Target schemas' } );
	// Codex 2 hides a menu that opens wholly past the bottom of the pane its field scrolls in.
	await targetSchemas.evaluate( ( input ) => input.scrollIntoView( { block: 'start' } ) );
	// The lookup searches as keys are typed; fill() would set the text without a search.
	await targetSchemas.pressSequentially( targetName );
	await page.getByRole( 'option', { name: targetName, exact: true } ).click();
	await page.keyboard.press( 'Tab' );
	await dialog.getByRole( 'button', { name: 'Create schema' } ).click();
	await expect( dialog ).toBeHidden();

	expect( await pageJson( request, `Schema:${ schemaName }` ) ).toMatchObject( {
		propertyDefinitions: {
			Employer: { type: 'relation', targetSchemas: [ targetName ] }
		}
	} );
} );

test( 'a Schema saves the labels given in the pane of its own row', async ( { page, request } ) => {
	const schemaName = uniqueName( 'Labelled' );
	await createSchema( request, schemaName, {} );

	const dialog = await openSchemaEditor( page, schemaName );
	await dialog.getByRole( 'option', { name: 'Schema', exact: true } ).click();
	await dialog.getByRole( 'textbox', { name: 'Labels text 1' } ).fill( 'Firm' );
	await dialog.getByRole( 'button', { name: 'Save schema' } ).click();
	await expect( dialog ).toBeHidden();

	expect( await pageJson( request, `Schema:${ schemaName }` ) ).toMatchObject( { labels: { en: 'Firm' } } );
} );

test( 'a property of a Schema that Subjects use is renamed once the rename is confirmed and the Schema saved', async ( { page, request } ) => {
	const schemaName = uniqueName( 'Firm' );
	await createSchema( request, schemaName, { Founded: { type: 'number' } } );
	await createSubjectPage( request, {
		pageTitle: uniqueName( 'Acme' ),
		label: 'Acme',
		schema: schemaName,
		statements: { Founded: { propertyType: 'number', value: 1990 } }
	} );

	const dialog = await openSchemaEditor( page, schemaName );
	await renameFounded( dialog, 'Enter' );
	const renameDialog = page.getByRole( 'dialog', { name: 'Rename property' } );
	const rename = renameDialog.getByRole( 'button', { name: 'Rename', exact: true } );
	await expect( rename ).toBeDisabled();
	await renameDialog.getByRole( 'textbox', { name: `To confirm, type ${ schemaName }/Founded` } ).fill( `${ schemaName }/Founded` );
	await rename.click();
	await dialog.getByRole( 'button', { name: 'Save schema' } ).click();
	await expect( dialog ).toBeHidden();

	const saved = await pageJson( request, `Schema:${ schemaName }` ) as { propertyDefinitions: Record<string, object> };
	expect( Object.keys( saved.propertyDefinitions ) ).toEqual( [ 'Date founded' ] );
} );

for ( const key of [ 'Enter', 'Tab' ] ) {
	test( `closing the rename dialog gives the focus back to the button that renames the property, after ${ key }`, async ( { page, request } ) => {
		const schemaName = uniqueName( 'Firm' );
		await createSchema( request, schemaName, { Founded: { type: 'number' } } );
		await createSubjectPage( request, { pageTitle: uniqueName( 'Acme' ), label: 'Acme', schema: schemaName, statements: {} } );

		const dialog = await openSchemaEditor( page, schemaName );
		await renameFounded( dialog, key );
		await page.getByRole( 'dialog', { name: 'Rename property' } ).getByRole( 'button', { name: 'Cancel' } ).click();

		await expect( dialog.getByRole( 'button', { name: 'Rename property' } ) ).toBeFocused();
	} );
}

// A menu opening past the bottom of the pane it is in escapes the pane's scrolling, as Codex intends for
// menus in a dialog; nothing between it and the dialog may mask it either.
test( 'the property editor shows a menu that runs past the bottom of its pane', async ( { page, request } ) => {
	const schemaName = uniqueName( 'Menus' );
	await createSchema( request, schemaName, { Founded: { type: 'number' } } );
	await page.setViewportSize( { width: 1280, height: 600 } );

	const dialog = await openSchemaEditor( page, schemaName );
	// Lower in the pane, the menu may open upwards, and then never runs past the pane's bottom.
	await typeSelect( dialog ).evaluate( ( select ) => select.scrollIntoView( { block: 'start' } ) );
	await typeSelect( dialog ).click();
	const lastOption = page.getByRole( 'option' ).last();
	await lastOption.scrollIntoViewIfNeeded();

	const placement = await lastOption.evaluate( ( option ) => {
		const pane = option.closest( '.ext-neowiki-editor-panes__pane' ) as Element;
		const box = option.getBoundingClientRect();
		const masking: string[] = [];
		for ( let element = option.parentElement; element !== null && !element.classList.contains( 'cdx-dialog' ); element = element.parentElement ) {
			if ( getComputedStyle( element ).maskImage !== 'none' ) {
				masking.push( element.className );
			}
		}
		return {
			pastPane: box.bottom > pane.getBoundingClientRect().bottom,
			onTop: option.contains( document.elementFromPoint( box.left + box.width / 2, box.top + box.height / 2 ) ),
			masking
		};
	} );

	// What makes the test mean anything: the option lies past the pane's bottom edge.
	expect( placement.pastPane ).toBe( true );
	// Nothing covers it, and nothing masks it, which hit-testing need not see.
	expect( placement.onTop ).toBe( true );
	expect( placement.masking ).toEqual( [] );
} );

test( 'the property editor fades its pane by as much as the content runs past each edge', async ( { page, request } ) => {
	const schemaName = uniqueName( 'Fades' );
	await createSchema( request, schemaName, { Founded: { type: 'number' } } );
	await page.setViewportSize( { width: 1280, height: 500 } );

	const pane = ( await openSchemaEditor( page, schemaName ) ).locator( '.ext-neowiki-editor-panes__pane' ).last();

	await scrollTo( pane, 10 );
	await expect.poll( () => fadeDepths( pane ) ).toEqual( { start: 10, end: 24 } );

	await scrollTo( pane, Infinity );
	await expect.poll( () => fadeDepths( pane ) ).toEqual( { start: 24, end: 0 } );
} );

test( 'the Create schema dialog scrolls its property editor with the wheel', async ( { page } ) => {
	await page.setViewportSize( { width: 1280, height: 600 } );

	await page.goto( 'index.php?title=Special:Schemas' );
	await page.getByRole( 'button', { name: 'Create schema' } ).click();
	const dialog = schemaCreator( page );
	await dialog.getByRole( 'button', { name: 'Add property definition' } ).click();
	const pane = dialog.locator( '.ext-neowiki-editor-panes__pane' ).last();
	const scrollTop = (): Promise<number> => pane.evaluate( ( element ) => element.scrollTop );

	// What makes the test mean anything: the property editor has more to show than fits.
	expect( await pane.evaluate( ( element ) => element.scrollHeight > element.clientHeight ) ).toBe( true );

	await dialog.getByRole( 'textbox', { name: 'Name', exact: true } ).hover();
	const scrollTopBefore = await scrollTop();
	await page.mouse.wheel( 0, 100 );

	await expect.poll( scrollTop ).toBeGreaterThan( scrollTopBefore );
} );

// Titled with the Schema's name once one is entered.
async function openSchemaEditor( page: Page, schemaName: string ): Promise<Locator> {
	await page.goto( `index.php?title=Schema:${ schemaName }` );
	await page.getByRole( 'button', { name: 'Edit schema' } ).click();
	return page.getByRole( 'dialog', { name: `Editing ${ schemaName } schema` } );
}

async function renameFounded( dialog: Locator, key: string ): Promise<void> {
	await dialog.getByRole( 'button', { name: 'Rename property' } ).click();
	const name = dialog.getByRole( 'textbox', { name: 'Name', exact: true } );
	await name.fill( 'Date founded' );
	await name.press( key );
}

function schemaCreator( page: Page ): Locator {
	return page.getByRole( 'dialog', { name: /^Creating (.+ )?schema$/ } );
}

// Its label does not name the select, so it is found through the field.
function typeSelect( dialog: Locator ): Locator {
	return dialog.locator( '.cdx-field', { has: dialog.page().getByText( 'Type', { exact: true } ) } ).getByRole( 'combobox' );
}

async function scrollTo( scroller: Locator, top: number ): Promise<void> {
	await scroller.evaluate( ( element, scrollTop ) => {
		element.scrollTop = Math.min( scrollTop, element.scrollHeight );
	}, top );
}

async function fadeDepths( scroller: Locator ): Promise<{ start: number; end: number }> {
	return scroller.evaluate( ( element ) => {
		const depth = ( pseudoElement: string ): number => {
			const style = getComputedStyle( element, pseudoElement );
			return Math.round( new DOMMatrixReadOnly( style.transform ).d * parseFloat( style.height ) );
		};
		return { start: depth( '::before' ), end: depth( '::after' ) };
	} );
}
