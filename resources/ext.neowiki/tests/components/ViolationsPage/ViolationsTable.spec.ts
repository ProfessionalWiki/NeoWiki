import { flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import ViolationsTable from '@/components/ViolationsPage/ViolationsTable.vue';
import { Service } from '@/NeoWikiServices.ts';
import { useSchemaStore } from '@/stores/SchemaStore.ts';
import { createI18nMock, findNextPageButton, setupMwMock } from '../../VueTestHelpers.ts';
import type { ListedViolation, ViolationList, ViolationQuery } from '@/application/ViolationLookup.ts';
import { SubjectSummarySearchTimeoutError } from '@/application/SubjectSummarySearchTimeoutError.ts';
import { ViolationListDeniedError } from '@/application/ViolationListDeniedError.ts';

function violation( subjectId: string, overrides: Partial<ListedViolation> = {} ): ListedViolation {
	return {
		subject: {
			id: subjectId, displayName: `Name ${ subjectId }`, displayNameIsGenerated: false, hostSubject: null,
			schema: 'Person', pageId: 1, pageTitle: 'Some page', lastEdited: '2026-10-01T14:02:00Z',
		},
		propertyName: 'Born',
		code: 'required',
		args: [],
		severity: 'error',
		...overrides,
	};
}

function listingOf( ...violations: ListedViolation[] ): ViolationList {
	return { violations, nextCursor: null };
}

const FULL_PAGE: ViolationList = {
	violations: Array.from( { length: 10 }, ( _value, index ) => violation( `s1aada11111111${ index }` ) ),
	nextCursor: 'page-2',
};

let pinia: ReturnType<typeof createPinia>;
let getViolations: ReturnType<typeof vi.fn>;

function mountTable( props: Record<string, unknown> = {}, stubs: Record<string, boolean> = { CdxIcon: true } ): VueWrapper {
	setupMwMock( {
		functions: [ 'config', 'msg', 'message', 'util', 'notify', 'language' ],
		config: { wgUserLanguage: 'en', wgContentLanguage: 'en' },
	} );

	return mount( ViolationsTable, {
		props,
		global: {
			plugins: [ pinia ],
			mocks: { $i18n: createI18nMock() },
			provide: { [ Service.ViolationLookup ]: { getViolations } },
			stubs,
		},
	} );
}

function lastQuery(): ViolationQuery {
	return getViolations.mock.lastCall![ 0 ];
}

function menus( wrapper: VueWrapper ): VueWrapper[] {
	return wrapper.find( '.ext-neowiki-violations-table__controls' ).findAllComponents( { name: 'CdxSelect' } );
}

async function chooseSchema( wrapper: VueWrapper, schema: string ): Promise<void> {
	menus( wrapper )[ 0 ].vm.$emit( 'update:selected', schema );
	await flushPromises();
}

async function chooseSeverity( wrapper: VueWrapper, severity: string ): Promise<void> {
	menus( wrapper )[ 1 ].vm.$emit( 'update:selected', severity );
	await flushPromises();
}

async function searchFor( wrapper: VueWrapper, text: string ): Promise<void> {
	await wrapper.find( 'input[type="search"]' ).setValue( text );
	vi.advanceTimersByTime( 300 );
	await flushPromises();
}

async function goToNextPage( wrapper: VueWrapper ): Promise<void> {
	await findNextPageButton( wrapper ).trigger( 'click' );
	await flushPromises();
}

async function choosePageSize( wrapper: VueWrapper, size: number ): Promise<void> {
	wrapper.find( '.cdx-table-pager' ).findComponent( { name: 'CdxSelect' } ).vm.$emit( 'update:selected', size );
	await flushPromises();
}

function cellsOfFirstRow( wrapper: VueWrapper ): string[] {
	return wrapper.find( 'tbody tr' ).findAll( 'td' ).map( ( td ) => td.text() );
}

function columnLabels( wrapper: VueWrapper ): string[] {
	return wrapper.findAll( 'thead th' ).map( ( th ) => th.text() );
}

function pagerText( wrapper: VueWrapper ): string {
	return wrapper.find( '.cdx-table-pager' ).text();
}

describe( 'ViolationsTable', () => {

	beforeEach( () => {
		vi.useFakeTimers();
		pinia = createPinia();
		setActivePinia( pinia );
		useSchemaStore().fetchAllSchemaSummaries = vi.fn().mockResolvedValue( [
			{ name: 'Person', description: '', propertyCount: 1, subjectsAreDependent: false },
		] );
		getViolations = vi.fn().mockResolvedValue( listingOf( violation( 's1aada111111111' ) ) );
	} );

	afterEach( () => {
		vi.useRealTimers();
	} );

	it( 'asks for the first page of every Schema and severity', async () => {
		mountTable();
		await flushPromises();

		expect( lastQuery() ).toEqual( { schema: null, severity: null, search: '', cursor: null, limit: 10 } );
	} );

	it( 'starts on the Schema it is given', async () => {
		mountTable( { initialSchema: 'Person' } );
		await flushPromises();

		expect( lastQuery().schema ).toBe( 'Person' );
	} );

	it( 'shows each Violation\'s Subject, Schema, property and problem', async () => {
		const wrapper = mountTable();
		await flushPromises();

		const cells = cellsOfFirstRow( wrapper );

		expect( cells[ 0 ] ).toBe( 'Name s1aada111111111' );
		expect( cells[ 1 ] ).toContain( 'Person' );
		expect( cells[ 2 ] ).toBe( 'Born' );
		expect( cells[ 3 ] ).toContain( 'neowiki-field-required' );
	} );

	it( 'calls the property by its label', async () => {
		getViolations.mockResolvedValue( listingOf( violation( 's1aada111111111', { propertyLabels: { en: 'Date of birth' } } ) ) );
		const wrapper = mountTable();
		await flushPromises();

		expect( cellsOfFirstRow( wrapper )[ 2 ] ).toBe( 'Date of birth' );
	} );

	it( 'says a warning is a warning', async () => {
		getViolations.mockResolvedValue( listingOf( violation( 's1aada111111111', { severity: 'warning' } ) ) );
		const wrapper = mountTable( {}, {} );
		await flushPromises();

		expect( cellsOfFirstRow( wrapper )[ 3 ] ).toContain( 'neowiki-severity-warning' );
	} );

	it( 'says an error is an error', async () => {
		const wrapper = mountTable( {}, {} );
		await flushPromises();

		expect( cellsOfFirstRow( wrapper )[ 3 ] ).toContain( 'neowiki-severity-error' );
	} );

	it( 'leaves out the Schema column once one Schema is chosen', async () => {
		const wrapper = mountTable( { initialSchema: 'Person' } );
		await flushPromises();

		expect( columnLabels( wrapper ) ).toEqual( [
			'neowiki-subjects-column-subject', 'neowiki-violations-column-property', 'neowiki-violations-column-problem',
		] );
	} );

	it( 'offers every Schema and the wiki\'s Schemas in the Schema menu', async () => {
		const wrapper = mountTable( { initialSchema: 'Person' } );
		await flushPromises();

		expect( menus( wrapper )[ 0 ].text() ).toContain( 'neowiki-subjects-all-schemas' );
		expect( menus( wrapper )[ 0 ].text() ).toContain( 'Person' );
	} );

	it( 'captions the table when asked to', async () => {
		const wrapper = mountTable( { showCaption: true } );
		await flushPromises();

		expect( wrapper.find( '.cdx-table__header' ).text() ).toContain( 'neowiki-violations-subjects' );
	} );

	it( 'lists the Violations of the severity chosen', async () => {
		const wrapper = mountTable();
		await flushPromises();

		await chooseSeverity( wrapper, 'warning' );

		expect( lastQuery().severity ).toBe( 'warning' );
	} );

	it( 'lists both severities again once both are chosen', async () => {
		const wrapper = mountTable();
		await flushPromises();
		await chooseSeverity( wrapper, 'warning' );

		await chooseSeverity( wrapper, '' );

		expect( lastQuery().severity ).toBeNull();
	} );

	it( 'lists the Violations of the Schema chosen, and says which it is', async () => {
		const wrapper = mountTable();
		await flushPromises();

		await chooseSchema( wrapper, 'Person' );

		expect( [ lastQuery().schema, wrapper.emitted( 'update:schema' ) ] ).toEqual( [ 'Person', [ [ 'Person' ] ] ] );
	} );

	it( 'lists every Schema again once every Schema is chosen', async () => {
		const wrapper = mountTable( { initialSchema: 'Person' } );
		await flushPromises();

		await chooseSchema( wrapper, '' );

		expect( lastQuery().schema ).toBeNull();
	} );

	it( 'searches for the text typed, without its surrounding spaces', async () => {
		const wrapper = mountTable();
		await flushPromises();

		await searchFor( wrapper, ' ada ' );

		expect( lastQuery().search ).toBe( 'ada' );
	} );

	it( 'goes on from the cursor the last page ended at', async () => {
		getViolations.mockResolvedValue( FULL_PAGE );
		const wrapper = mountTable();
		await flushPromises();

		await goToNextPage( wrapper );

		expect( lastQuery().cursor ).toBe( 'page-2' );
	} );

	it( 'returns to the first page when the severity changes on a later page', async () => {
		getViolations.mockResolvedValue( FULL_PAGE );
		const wrapper = mountTable();
		await flushPromises();
		await goToNextPage( wrapper );

		await chooseSeverity( wrapper, 'warning' );

		expect( pagerText( wrapper ) ).toContain( '1–10' );
	} );

	it( 'learns where the listing ends from a full page with no next one', async () => {
		getViolations.mockResolvedValue( { ...FULL_PAGE, nextCursor: null } );
		const wrapper = mountTable();
		await flushPromises();

		expect( findNextPageButton( wrapper ).attributes( 'disabled' ) ).toBeDefined();
	} );

	it( 'starts again from the first page when asked for rows no page led to', async () => {
		getViolations.mockImplementation( async ( query: ViolationQuery ) => ( {
			violations: Array.from( { length: query.limit }, ( _value, index ) => violation( `s1demo1aaaa${ 1000 + index }` ) ),
			nextCursor: 'more',
		} ) );
		const wrapper = mountTable();
		await flushPromises();
		await choosePageSize( wrapper, 20 );
		await goToNextPage( wrapper );
		await goToNextPage( wrapper );
		await choosePageSize( wrapper, 10 );

		await wrapper.find( '.cdx-table-pager button[aria-label="Previous page"]' ).trigger( 'click' );
		await flushPromises();

		expect( pagerText( wrapper ) ).toContain( '1–10' );
	} );

	it( 'ignores a response that a newer request overtook', async () => {
		let answerFirst: ( value: ViolationList ) => void = () => undefined;
		getViolations
			.mockReturnValueOnce( new Promise( ( resolve ) => {
				answerFirst = resolve;
			} ) )
			.mockResolvedValueOnce( listingOf( violation( 's1newer11111111' ) ) );
		const wrapper = mountTable();
		await searchFor( wrapper, 'n' );

		answerFirst( listingOf( violation( 's1older11111111' ) ) );
		await flushPromises();

		expect( wrapper.find( 'tbody' ).text() ).not.toContain( 's1older11111111' );
	} );

	it( 'says nothing about an empty list while the first rows load', async () => {
		getViolations.mockReturnValue( new Promise<ViolationList>( () => {
			// Intentionally never settles.
		} ) );
		const wrapper = mountTable();
		await flushPromises();

		expect( wrapper.text() ).not.toContain( 'neowiki-violations-empty' );
	} );

	it( 'says when no Violations are found', async () => {
		getViolations.mockResolvedValue( listingOf() );
		const wrapper = mountTable();
		await flushPromises();

		expect( wrapper.find( 'tbody' ).text() ).toBe( 'neowiki-violations-empty' );
	} );

	it( 'shows no rows of the last listing once a new one fails', async () => {
		const wrapper = mountTable();
		await flushPromises();
		getViolations.mockRejectedValue( new Error( 'down' ) );

		await chooseSeverity( wrapper, 'warning' );

		expect( wrapper.find( 'tbody' ).text() ).toBe( 'neowiki-violations-load-error' );
	} );

	it( 'says when the reader may not list the Violations', async () => {
		getViolations.mockRejectedValue( new ViolationListDeniedError() );
		const wrapper = mountTable();
		await flushPromises();

		expect( wrapper.find( 'tbody' ).text() ).toBe( 'neowiki-violations-denied' );
	} );

	it( 'suggests choosing a Schema when a search over every Schema took too long', async () => {
		getViolations.mockRejectedValue( new SubjectSummarySearchTimeoutError() );
		const wrapper = mountTable();
		await flushPromises();

		expect( wrapper.find( 'tbody' ).text() ).toBe( 'neowiki-subjects-search-timeout' );
	} );

	it( 'says only that the search took too long when a Schema is chosen', async () => {
		const wrapper = mountTable();
		await flushPromises();
		await chooseSchema( wrapper, 'Person' );
		getViolations.mockRejectedValue( new SubjectSummarySearchTimeoutError() );

		await searchFor( wrapper, 'zx' );

		expect( wrapper.find( 'tbody' ).text() ).toBe( 'neowiki-subjects-search-timeout-schema' );
	} );

	it( 'stops saying the search took too long once a later search answers', async () => {
		const wrapper = mountTable();
		await flushPromises();
		getViolations
			.mockRejectedValueOnce( new SubjectSummarySearchTimeoutError() )
			.mockResolvedValueOnce( listingOf() );
		await searchFor( wrapper, 'z' );

		await searchFor( wrapper, 'zx' );

		expect( wrapper.find( 'tbody' ).text() ).toBe( 'neowiki-violations-no-matchzx' );
	} );

} );
