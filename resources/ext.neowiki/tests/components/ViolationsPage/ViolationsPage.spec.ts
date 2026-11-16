import { flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import ViolationsPage from '@/components/ViolationsPage/ViolationsPage.vue';
import ViolationsTable from '@/components/ViolationsPage/ViolationsTable.vue';
import { Service } from '@/NeoWikiServices.ts';
import { useSchemaStore } from '@/stores/SchemaStore.ts';
import { createI18nMock, setupMwMock } from '../../VueTestHelpers.ts';
import type { ListedSchemaViolation } from '@/application/ViolationLookup.ts';

const LEFT_OUT: ListedSchemaViolation = {
	schema: 'Company', propertyName: 'Founded', code: 'unreadable-property-definition', args: [],
};

let getSchemaViolations: ReturnType<typeof vi.fn>;

function mountPage( initialSchema: string | null = null, stubs: Record<string, boolean> = { CdxIcon: true } ): VueWrapper {
	setupMwMock( { functions: [ 'config', 'msg', 'message', 'util', 'notify', 'language' ] } );
	const pinia = createPinia();
	setActivePinia( pinia );
	useSchemaStore().fetchAllSchemaSummaries = vi.fn().mockResolvedValue( [] );

	return mount( ViolationsPage, {
		props: { initialSchema },
		global: {
			plugins: [ pinia ],
			mocks: { $i18n: createI18nMock() },
			provide: {
				[ Service.ViolationLookup ]: {
					getViolations: vi.fn().mockResolvedValue( { violations: [], nextCursor: null } ),
					getSchemaViolations,
				},
			},
			stubs,
		},
	} );
}

function subjectsCaption( wrapper: VueWrapper ): string {
	return wrapper.find( '.ext-neowiki-violations-table .cdx-table__header__caption' ).text();
}

async function chooseSeverityOfSubjects( wrapper: VueWrapper, severity: string ): Promise<void> {
	wrapper.find( '.ext-neowiki-violations-table__controls' ).findAllComponents( { name: 'CdxSelect' } )[ 1 ]
		.vm.$emit( 'update:selected', severity );
	await flushPromises();
}

describe( 'ViolationsPage', () => {

	beforeEach( () => {
		getSchemaViolations = vi.fn().mockResolvedValue( [ LEFT_OUT ] );
	} );

	afterEach( () => {
		vi.restoreAllMocks();
	} );

	it( 'lists what the server leaves out of the Schemas above the Subjects', async () => {
		const wrapper = mountPage();
		await flushPromises();

		const text = wrapper.text();

		expect( text.indexOf( 'Founded' ) ).toBeGreaterThan( -1 );
		expect( text.indexOf( 'Founded' ) ).toBeLessThan( text.indexOf( 'neowiki-violations-empty' ) );
	} );

	it( 'says a Schema problem is an error', async () => {
		const wrapper = mountPage( null, {} );
		await flushPromises();

		expect( wrapper.find( '.ext-neowiki-schema-violations-table tbody' ).text() ).toContain( 'neowiki-severity-error' );
	} );

	it( 'shows no Schemas table while no Schema has Violations', async () => {
		getSchemaViolations.mockResolvedValue( [] );
		const wrapper = mountPage();
		await flushPromises();

		expect( wrapper.text() ).not.toContain( 'neowiki-violations-schemas' );
	} );

	it( 'captions the Subjects table while Schemas are listed', async () => {
		const wrapper = mountPage();
		await flushPromises();

		expect( subjectsCaption( wrapper ) ).toBe( 'neowiki-violations-subjects' );
	} );

	it( 'leaves the Subjects table uncaptioned while no Schema has Violations', async () => {
		getSchemaViolations.mockResolvedValue( [] );
		const wrapper = mountPage();
		await flushPromises();

		expect( subjectsCaption( wrapper ) ).toBe( '' );
	} );

	it( 'keeps the Schemas and the caption whatever severity the Subjects are filtered by', async () => {
		const wrapper = mountPage();
		await flushPromises();

		await chooseSeverityOfSubjects( wrapper, 'warning' );

		expect( [ wrapper.text().includes( 'Founded' ), subjectsCaption( wrapper ) ] )
			.toEqual( [ true, 'neowiki-violations-subjects' ] );
	} );

	it( 'asks for the Schema problems once, whatever Schema the Subjects are filtered by', async () => {
		const wrapper = mountPage();
		await flushPromises();

		wrapper.findComponent( ViolationsTable ).vm.$emit( 'update:schema', 'Person' );
		await flushPromises();

		expect( getSchemaViolations ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'puts the chosen Schema in the URL', async () => {
		const replaceState = vi.spyOn( window.history, 'replaceState' );
		const wrapper = mountPage();
		await flushPromises();

		wrapper.findComponent( ViolationsTable ).vm.$emit( 'update:schema', 'Company' );

		expect( replaceState ).toHaveBeenLastCalledWith( window.history.state, '', '/wiki/Special:Violations/Company' );
	} );

	it( 'takes the Schema out of the URL for every Schema', async () => {
		const replaceState = vi.spyOn( window.history, 'replaceState' );
		const wrapper = mountPage( 'Company' );
		await flushPromises();

		wrapper.findComponent( ViolationsTable ).vm.$emit( 'update:schema', null );

		expect( replaceState ).toHaveBeenLastCalledWith( window.history.state, '', '/wiki/Special:Violations' );
	} );

	it( 'says when the Schema problems could not be loaded', async () => {
		getSchemaViolations.mockRejectedValue( new Error( 'Error fetching schema violations' ) );
		mountPage();
		await flushPromises();

		expect( mw.notify ).toHaveBeenCalledWith( 'Error fetching schema violations', { type: 'error' } );
	} );

} );
