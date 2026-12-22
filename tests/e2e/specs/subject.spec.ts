import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import {
	createSchema,
	createSchemaOfDependentSubjects,
	createSubjectPage,
	mintSubjectId,
	savePage,
	setStatement,
	storedSubject,
	subjectsOfPage,
	uniqueName
} from '../wikiApi';

const companyProperties = {
	Founded: { type: 'number' },
	Motto: { type: 'text' }
};

test( 'a Subject created on a new page shows its values there', async ( { page, request } ) => {
	const schemaName = uniqueName( 'Company' );
	await createSchema( request, schemaName, companyProperties );

	await page.goto( 'index.php?title=Special:CreateSubject' );
	const dialog = page.getByRole( 'dialog', { name: 'Creating subject' } );
	await dialog.getByRole( 'combobox', { name: 'Schema' } ).pressSequentially( schemaName );
	await page.getByRole( 'option', { name: schemaName } ).click();
	await dialog.getByRole( 'textbox', { name: 'Label (optional)' } ).fill( uniqueName( 'Acme' ) );
	await dialog.getByRole( 'spinbutton', { name: 'Founded (optional)' } ).fill( '1999' );
	await dialog.getByRole( 'group', { name: 'Motto (optional)' } ).getByRole( 'textbox' ).fill( 'Make things' );
	await dialog.getByRole( 'button', { name: 'Create subject' } ).click();

	await expect( infoboxValue( page, 'Founded' ) ).toHaveText( '1999' );
	await expect( infoboxValue( page, 'Motto' ) ).toHaveText( 'Make things' );
} );

test( 'an edited Subject shows and keeps its new value without losing the rest', async ( { page, request } ) => {
	const { pageTitle } = await createCompanyPage( request );

	const dialog = await openEditorOn( page, pageTitle );
	await dialog.getByRole( 'spinbutton', { name: 'Founded (optional)' } ).fill( '2001' );
	await dialog.getByRole( 'button', { name: 'Save changes' } ).click();
	await expect( dialog ).toBeHidden();

	await expect( infoboxValue( page, 'Founded' ) ).toHaveText( '2001' );

	await page.reload();

	await expect( infoboxValue( page, 'Founded' ) ).toHaveText( '2001' );
	await expect( infoboxValue( page, 'Motto' ) ).toHaveText( 'Make things' );
	await expect( page.getByRole( 'heading', { name: 'Acme Corporation' } ) ).toBeVisible();
} );

test( 'a value written before its property changed type is saved as the new type once edited', async ( { page, request } ) => {
	const { schemaName, pageTitle } = await createCompanyPage( request );
	await createSchema( request, schemaName, { ...companyProperties, Founded: { type: 'date', minPrecision: 'year' } } );

	const dialog = await openEditorOn( page, pageTitle );
	await expect( dialog.getByText( 'Saved value: 1999' ) ).toBeVisible();
	await dialog.getByRole( 'textbox', { name: 'Founded (optional)' } ).fill( '15 June 1999' );
	await dialog.getByRole( 'button', { name: 'Save changes' } ).click();
	await expect( dialog ).toBeHidden();
	await page.reload();

	await expect( infoboxValue( page, 'Founded' ) ).toHaveText( '15 June 1999' );
} );

test( 'a Subject edited on Special:Subject shows its new value', async ( { page, request } ) => {
	const { subjectId } = await createCompanyPage( request );

	await page.goto( `index.php?title=Special:Subject/${ subjectId }` );
	await saveFoundedAs2001( page );

	await expect( subjectRowValue( page, 'Founded' ) ).toHaveText( '2001' );
} );

test( 'a Subject edited from its page\'s list of Subjects shows its new value', async ( { page, request } ) => {
	const { pageTitle } = await createCompanyPage( request );

	await page.goto( subjectsListOf( pageTitle ) );
	await saveFoundedAs2001( page );

	await expect( subjectRowValue( page, 'Founded' ) ).toHaveText( '2001' );
} );

test( 'a Subject created on a page without one becomes the page\'s Main Subject', async ( { page, request } ) => {
	const schemaName = uniqueName( 'Company' );
	const pageTitle = uniqueName( 'Acme' );
	await createSchema( request, schemaName, companyProperties );
	await savePage( request, pageTitle, 'A page about a company.' );

	await page.goto( subjectsListOf( pageTitle ) );
	await page.getByRole( 'button', { name: 'Create subject' } ).click();
	await createSubjectWithTheCreator( page, schemaName, 'Acme Corporation' );

	const onPage = await subjectsOfPage( request, pageTitle );
	expect( onPage.subjects[ onPage.mainSubjectId ?? '' ]?.label ).toBe( 'Acme Corporation' );
} );

test( 'a Subject created on a page with a Main Subject is added beside it', async ( { page, request } ) => {
	const { schemaName, pageTitle, subjectId } = await createCompanyPage( request );

	await page.goto( `index.php?title=${ encodeURIComponent( pageTitle ) }` );
	// NeoWiki handles the creator's link once it shows the page.
	await expect( infoboxValue( page, 'Founded' ) ).toHaveText( '1999' );
	await clickLinkPlacedInThePage( page, 'Create subject', { 'data-mw-neowiki-action': 'open-subject-creator' } );
	await createSubjectWithTheCreator( page, schemaName, 'Acme Holdings' );

	const onPage = await subjectsOfPage( request, pageTitle );
	expect( onPage.mainSubjectId ).toBe( subjectId );
	expect( Object.values( onPage.subjects ).map( ( subject ) => subject.label ) ).toContain( 'Acme Holdings' );
} );

test( 'a Subject created from a relation field is saved, with the relation pointing at it', async ( { page, request } ) => {
	const companySchema = uniqueName( 'Company' );
	const personSchema = uniqueName( 'Person' );
	const pageTitle = uniqueName( 'Ada' );
	await createSchema( request, companySchema, {} );
	await createSchema( request, personSchema, { Employer: { type: 'relation', targetSchemas: [ companySchema ] } } );
	const personId = await createSubjectPage( request, { pageTitle, label: 'Ada', schema: personSchema, statements: {} } );

	const dialog = await openEditorOn( page, pageTitle );
	const employer = dialog.getByRole( 'group', { name: 'Employer (optional)' } );
	await employer.getByRole( 'combobox' ).pressSequentially( 'Acme Corporation' );
	const createAcme = `Create "Acme Corporation" as a new ${ companySchema }`;
	// The search's answer puts its row above the create option, and Codex 2 reuses that option's element for it.
	await expect( employer.getByRole( 'option' ) ).toHaveText( [ 'No subjects found', createAcme ] );
	await employer.getByRole( 'option', { name: createAcme } ).click();
	await dialog.getByRole( 'button', { name: 'Save changes' } ).click();
	await expect( dialog ).toBeHidden();

	const employerId = ( await storedSubject( request, personId ) ).statements.Employer.value[ 0 ].target;
	expect( ( await storedSubject( request, employerId ) ).label ).toBe( 'Acme Corporation' );
} );

test( 'a Dependent Subject added in the editor is saved with its Host Subject', async ( { page, request } ) => {
	const visitSchema = uniqueName( 'Visit' );
	const venueSchema = uniqueName( 'Venue' );
	const pageTitle = uniqueName( 'Hall' );
	await createSchemaOfDependentSubjects( request, visitSchema, { Visitors: { type: 'number' } } );
	await createSchema( request, venueSchema, { Attendance: { type: 'relation', targetSchemas: [ visitSchema ], multiple: true } } );
	const venueId = await createSubjectPage( request, { pageTitle, label: 'Hall', schema: venueSchema, statements: {} } );

	const dialog = await openEditorOn( page, pageTitle );
	await dialog.getByRole( 'button', { name: `Add ${ visitSchema }` } ).click();
	await dialog.getByRole( 'spinbutton', { name: /^Visitors/ } ).fill( '1234' );
	await dialog.getByRole( 'button', { name: 'Save changes' } ).click();
	await expect( dialog ).toBeHidden();

	const visitId = ( await storedSubject( request, venueId ) ).statements.Attendance.value[ 0 ].target;
	expect( ( await storedSubject( request, visitId ) ).statements.Visitors.value ).toBe( 1234 );
} );

test( 'an extension saves the label typed for a page\'s Main Subject through the Subject store', async ( { page, request } ) => {
	const { pageTitle, subjectId } = await createCompanyPage( request );
	await page.goto( `index.php?title=${ encodeURIComponent( pageTitle ) }` );
	// NeoWiki shows the page once every frontend module, RedHerb's among them, has settled.
	await expect( infoboxValue( page, 'Founded' ) ).toHaveText( '1999' );

	await clickLinkPlacedInThePage( page, 'Edit main subject', { class: 'ext-redherb-edit-main-subject-trigger' } );
	const dialog = page.getByRole( 'dialog', { name: 'Edit main subject' } );
	// The form shows once the Subject and its Schema are read: a label typed earlier is replaced, and Save finds no form.
	await expect( dialog.getByRole( 'spinbutton', { name: /^Founded/ } ) ).toBeVisible();
	await dialog.getByRole( 'textbox', { name: 'Label' } ).fill( 'Acme Holdings' );
	await dialog.getByRole( 'button', { name: 'Save' } ).click();
	await expect( dialog ).toBeHidden();

	const company = await storedSubject( request, subjectId );
	expect( company.label ).toBe( 'Acme Holdings' );
	expect( company.statements.Motto.value ).toEqual( [ 'Make things' ] );
} );

test.describe( 'a Subject saved elsewhere while it is being edited', () => {
	async function editFoundedWhileChangedElsewhere(
		page: Page,
		request: APIRequestContext,
		propertyName: string,
		statement: object
	): Promise<Locator> {
		const { pageTitle, subjectId } = await createCompanyPage( request );

		const dialog = await openEditorOn( page, pageTitle );
		await dialog.getByRole( 'spinbutton', { name: 'Founded (optional)' } ).fill( '2001' );

		await setStatement( request, subjectId, propertyName, statement );

		await dialog.getByRole( 'button', { name: 'Save changes' } ).click();

		return dialog;
	}

	test( 'keeps a change made elsewhere to another field beside the save', async ( { page, request } ) => {
		const dialog = await editFoundedWhileChangedElsewhere( page, request, 'Motto', { propertyType: 'text', value: [ 'Changed elsewhere' ] } );

		await expect( dialog ).toBeHidden();
		await page.reload();

		await expect( infoboxValue( page, 'Founded' ) ).toHaveText( '2001' );
		await expect( infoboxValue( page, 'Motto' ) ).toHaveText( 'Changed elsewhere' );
	} );

	test.describe( 'when both changed the same field', () => {
		// The first save is refused with this status.
		test.use( { expectedErrorStatus: 409 } );

		test( 'saves the value chosen', async ( { page, request } ) => {
			const dialog = await editFoundedWhileChangedElsewhere( page, request, 'Founded', { propertyType: 'number', value: 2002 } );
			await expect( dialog.getByText( 'Acme Corporation changed while you were editing' ) ).toBeVisible();

			await dialog.locator( 'label', { hasText: 'Yours' } ).click();
			await dialog.getByRole( 'button', { name: 'Save changes' } ).click();
			await expect( dialog ).toBeHidden();
			await page.reload();

			await expect( infoboxValue( page, 'Founded' ) ).toHaveText( '2001' );
		} );
	} );

	test.describe( 'in a save that stops at another Subject both changed', () => {
		test.use( { expectedErrorStatus: 409 } );

		test( 'keeps what was merged into it and into its Dependent Subjects when it is saved again', async ( { page, request } ) => {
			const { venueTitle, venueId, companyId, visitId } = await createHallOperatedByAcme( request );

			// The venue is written first, with what others changed meanwhile merged in, and the company's write is refused.
			const dialog = await openEditorOn( page, venueTitle );
			await dialog.getByRole( 'spinbutton', { name: 'Rating (optional)' } ).fill( '4' );
			await dialog.getByRole( 'button', { name: 'Open Acme Corporation' } ).click();
			await dialog.getByRole( 'group', { name: 'Motto (optional)' } ).getByRole( 'textbox' ).fill( 'Make more' );
			await setStatement( request, venueId, 'Nickname', { propertyType: 'text', value: [ 'The Hall' ] } );
			await setStatement( request, visitId, 'Visitors', { propertyType: 'number', value: 200 } );
			await setStatement( request, companyId, 'Motto', { propertyType: 'text', value: [ 'Make better things' ] } );
			await dialog.getByRole( 'button', { name: 'Save changes' } ).click();
			await expect( dialog.getByText( 'Saved 1 of 2 subjects.', { exact: false } ) ).toBeVisible();
			await dialog.locator( 'label', { hasText: 'Yours' } ).click();
			await dialog.getByRole( 'button', { name: 'Edit in the form' } ).click();
			await dialog.getByRole( 'listbox', { name: 'Subjects being edited' } ).getByRole( 'option', { name: /Hall/ } ).click();

			await dialog.getByRole( 'spinbutton', { name: /^Year/ } ).fill( '2021' );
			await dialog.getByRole( 'button', { name: 'Save changes' } ).click();
			await expect( dialog ).toBeHidden();

			expect( ( await storedSubject( request, venueId ) ).statements.Nickname.value ).toEqual( [ 'The Hall' ] );
			const visit = await storedSubject( request, visitId );
			expect( visit.statements.Visitors.value ).toBe( 200 );
			expect( visit.statements.Year.value ).toBe( 2021 );
		} );
	} );
} );

async function createCompanyPage( request: APIRequestContext ): Promise<{ schemaName: string; pageTitle: string; subjectId: string }> {
	const schemaName = uniqueName( 'Company' );
	const pageTitle = uniqueName( 'Acme' );
	await createSchema( request, schemaName, companyProperties );
	const subjectId = await createSubjectPage( request, {
		pageTitle,
		// Differs from the page title, which a Subject without a label shows instead.
		label: 'Acme Corporation',
		schema: schemaName,
		statements: {
			Founded: { propertyType: 'number', value: 1999 },
			Motto: { propertyType: 'text', value: [ 'Make things' ] }
		}
	} );

	return { schemaName, pageTitle, subjectId };
}

async function createHallOperatedByAcme(
	request: APIRequestContext
): Promise<{ venueTitle: string; venueId: string; companyId: string; visitId: string }> {
	const companySchema = uniqueName( 'Company' );
	const visitSchema = uniqueName( 'Visit' );
	const venueSchema = uniqueName( 'Venue' );
	await createSchema( request, companySchema, companyProperties );
	await createSchemaOfDependentSubjects( request, visitSchema, { Year: { type: 'number' }, Visitors: { type: 'number' } } );
	await createSchema( request, venueSchema, {
		Operator: { type: 'relation', targetSchemas: [ companySchema ] },
		Attendance: { type: 'relation', targetSchemas: [ visitSchema ], multiple: true },
		Nickname: { type: 'text' },
		Rating: { type: 'number' }
	} );
	const companyId = await createSubjectPage( request, {
		pageTitle: uniqueName( 'Acme' ),
		label: 'Acme Corporation',
		schema: companySchema,
		statements: { Motto: { propertyType: 'text', value: [ 'Make things' ] } }
	} );
	const visitId = await mintSubjectId( request );
	const venueTitle = uniqueName( 'Hall' );
	const venueId = await createSubjectPage( request, {
		pageTitle: venueTitle,
		label: 'Hall',
		schema: venueSchema,
		statements: {
			Operator: { propertyType: 'relation', value: [ { target: companyId } ] },
			Attendance: { propertyType: 'relation', value: [ { target: visitId } ] }
		},
		dependentSubjects: [ {
			id: visitId,
			schema: visitSchema,
			statements: { Year: { propertyType: 'number', value: 2020 }, Visitors: { propertyType: 'number', value: 100 } }
		} ]
	} );

	return { venueTitle, venueId, companyId, visitId };
}

async function openEditorOn( page: Page, pageTitle: string ): Promise<Locator> {
	await page.goto( `index.php?title=${ encodeURIComponent( pageTitle ) }` );
	return openEditor( page );
}

async function openEditor( page: Page ): Promise<Locator> {
	await page.getByRole( 'button', { name: 'Edit', exact: true } ).click();
	return page.getByRole( 'dialog', { name: 'Edit subject' } );
}

function subjectsListOf( pageTitle: string ): string {
	return `index.php?title=${ encodeURIComponent( pageTitle ) }&action=subjects`;
}

async function saveFoundedAs2001( page: Page ): Promise<void> {
	const dialog = await openEditor( page );
	await dialog.getByRole( 'spinbutton', { name: 'Founded (optional)' } ).fill( '2001' );
	await dialog.getByRole( 'button', { name: 'Save changes' } ).click();
	await expect( dialog ).toBeHidden();
}

// CI's wiki has no skin, so no sidebar or page tools hold the links extensions add there; a link placed in the page
// reaches the same handler.
async function clickLinkPlacedInThePage( page: Page, name: string, attributes: Record<string, string> ): Promise<void> {
	const content = page.locator( '#mw-content-text' );
	await content.evaluate( ( element, [ linkName, linkAttributes ] ) => {
		const link = document.createElement( 'a' );
		link.href = '#';
		link.textContent = linkName;
		Object.entries( linkAttributes ).forEach( ( [ attribute, value ] ) => link.setAttribute( attribute, value ) );
		element.append( link );
	}, [ name, attributes ] as const );
	await content.getByRole( 'link', { name } ).click();
}

async function createSubjectWithTheCreator( page: Page, schemaName: string, label: string ): Promise<void> {
	const dialog = page.getByRole( 'dialog', { name: 'Creating subject' } );
	await dialog.getByRole( 'combobox', { name: 'Schema' } ).pressSequentially( schemaName );
	await page.getByRole( 'option', { name: schemaName } ).click();
	await dialog.getByRole( 'textbox', { name: 'Label (optional)' } ).fill( label );
	await dialog.getByRole( 'button', { name: 'Create subject' } ).click();
	await expect( dialog ).toBeHidden();
}

function subjectRowValue( page: Page, propertyName: string ): Locator {
	return page.locator( '.ext-neowiki-subject-statements__item' )
		.filter( { has: page.getByRole( 'term' ).filter( { hasText: propertyName } ) } )
		.getByRole( 'definition' );
}

// The infobox lists its values in plain elements, with no table or list roles to find them by.
function infoboxValue( page: Page, propertyName: string ): Locator {
	return page.locator( '.ext-neowiki-infobox__item' )
		.filter( { has: page.locator( '.ext-neowiki-infobox__property', { hasText: propertyName } ) } )
		.locator( '.ext-neowiki-infobox__value' );
}
