import { enableAutoUnmount, mount, VueWrapper, flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { CdxButton, CdxCard, CdxMessage } from '@wikimedia/codex';
import OverviewPage from '@/components/OverviewPage/OverviewPage.vue';
import type { RegisteredCardStatus, RegisteredNotice } from '@/presentation/FrontendRegistrar.ts';
import RecentSubjectsTable from '@/components/SubjectsTable/RecentSubjectsTable.vue';
import SubjectCreatorDialog from '@/components/SubjectCreator/SubjectCreatorDialog.vue';
import { createI18nMock, precedes, setupMwMock } from '../../VueTestHelpers.ts';

let grantedRight = true;
const canCreateSubjectPageRef = ref( false );
const checkCreateSubjectPagePermissionMock = vi.fn( async (): Promise<void> => {
	canCreateSubjectPageRef.value = grantedRight;
} );

vi.mock( '@/composables/useSubjectPermissions.ts', () => ( {
	useSubjectPermissions: () => ( {
		canCreateSubjectPage: canCreateSubjectPageRef,
		checkCreateSubjectPagePermission: checkCreateSubjectPagePermissionMock,
	} ),
} ) );

// A page left mounted would re-render under the next test's mw, which may lack what the page reads.
enableAutoUnmount( afterEach );

const SubjectCreatorDialogStub = {
	template: '<div class="subject-creator-stub" />',
	props: [ 'hostPage', 'open' ],
	emits: [ 'update:open' ],
};

// The pages the map holds whatever the reader may do. The permission-dependent ones are appended.
const ALWAYS_MAPPED = [
	'/wiki/Special:Subjects', '/wiki/Special:Schemas', '/wiki/Special:Violations', '/wiki/Special:Mappings', '/wiki/Special:Layouts',
];

let pinia: ReturnType<typeof createPinia>;

// A notice that takes the place of the first steps, as the setup of a data model does on a wiki without one.
const FIRST_STEPS_REPLACEMENT: RegisteredNotice = { component: { render: () => h( 'p', 'Set up your data model' ) }, replacesNote: true };

interface OverviewProps {
	canManageGraphStores: boolean;
	canEditConfiguration: boolean;
	wikiHasSubjects: boolean;
	extensionLinks: { page: string; label: string; description: string }[];
	notices: RegisteredNotice[];
	cardStatuses: RegisteredCardStatus[];
}

function mountPage( offered: Partial<OverviewProps> = {} ): VueWrapper {
	return mount( OverviewPage, {
		props: { canManageGraphStores: false, canEditConfiguration: false, wikiHasSubjects: true, extensionLinks: [], notices: [], cardStatuses: [], ...offered },
		global: {
			plugins: [ pinia ],
			mocks: { $i18n: createI18nMock() },
			stubs: { SubjectCreatorDialog: SubjectCreatorDialogStub, RecentSubjectsTable: true, CdxIcon: true },
		},
	} );
}

function findCreateSubjectButton( wrapper: VueWrapper ): VueWrapper | undefined {
	return wrapper.findAllComponents( CdxButton )
		.find( ( button ) => button.text().includes( 'neowiki-createsubject-button' ) );
}

function findFirstSteps( wrapper: VueWrapper ): VueWrapper | undefined {
	return wrapper.findAllComponents( CdxMessage )
		.find( ( message ) => message.text().includes( 'neowiki-overview-first-steps' ) );
}

function isShown( component: VueWrapper | undefined ): boolean {
	return component !== undefined && component.exists() && component.isVisible();
}

/**
 * Where each card in the map goes, in the order the map shows them. A card given a url is itself
 * the link, so its own href is the destination.
 */
function mappedPages( wrapper: VueWrapper ): ( string | undefined )[] {
	return wrapper.findAllComponents( CdxCard ).map( ( card ) => card.attributes( 'href' ) );
}

function findCard( wrapper: VueWrapper, href: string ): VueWrapper | undefined {
	return wrapper.findAllComponents( CdxCard ).find( ( card ) => card.attributes( 'href' ) === href );
}

describe( 'OverviewPage', () => {
	beforeEach( () => {
		setupMwMock( { functions: [ 'util', 'msg' ] } );
		grantedRight = true;
		canCreateSubjectPageRef.value = false;
		pinia = createPinia();
		setActivePinia( pinia );
	} );

	it( 'offers to create a subject to a user who may', async () => {
		const wrapper = mountPage();
		await flushPromises();

		expect( findCreateSubjectButton( wrapper ) ).toBeDefined();
	} );

	it( 'offers creating a subject as the primary action', async () => {
		const wrapper = mountPage( { wikiHasSubjects: false } );
		await flushPromises();

		expect( findCreateSubjectButton( wrapper )!.classes( 'cdx-button--weight-primary' ) ).toBe( true );
	} );

	it( 'offers creating a subject as a secondary action while a notice takes the place of the first steps', async () => {
		const wrapper = mountPage( { wikiHasSubjects: false, notices: [ FIRST_STEPS_REPLACEMENT ] } );
		await flushPromises();

		expect( findCreateSubjectButton( wrapper )!.classes( 'cdx-button--weight-primary' ) ).toBe( false );
	} );

	it( 'offers no way to create a subject to a user who may not', async () => {
		grantedRight = false;
		const wrapper = mountPage();
		await flushPromises();

		expect( findCreateSubjectButton( wrapper ) ).toBeUndefined();
	} );

	it( 'opens the creator from the create button', async () => {
		const wrapper = mountPage();
		await flushPromises();

		await findCreateSubjectButton( wrapper )!.trigger( 'click' );

		expect( wrapper.findComponent( SubjectCreatorDialog ).props( 'open' ) ).toBe( true );
	} );

	it( 'hands the creator no page of its own to offer', async () => {
		const wrapper = mountPage();
		await flushPromises();

		expect( wrapper.findComponent( SubjectCreatorDialog ).props( 'hostPage' ) ).toBeNull();
	} );

	it( 'closes the creator when the dialog closes', async () => {
		const wrapper = mountPage();
		await flushPromises();
		await findCreateSubjectButton( wrapper )!.trigger( 'click' );

		wrapper.findComponent( SubjectCreatorDialog ).vm.$emit( 'update:open', false );
		await flushPromises();

		expect( wrapper.findComponent( SubjectCreatorDialog ).props( 'open' ) ).toBe( false );
	} );

	it( 'maps the other NeoWiki pages, and nothing the reader may not open', async () => {
		grantedRight = false;
		const wrapper = mountPage();
		await flushPromises();

		expect( mappedPages( wrapper ) ).toEqual( ALWAYS_MAPPED );
	} );

	it( 'maps the graph stores for a user who may manage them', async () => {
		const wrapper = mountPage( { canManageGraphStores: true } );
		await flushPromises();

		expect( mappedPages( wrapper ) ).toEqual( [ ...ALWAYS_MAPPED, '/wiki/Special:GraphStores' ] );
	} );

	it( 'maps the configuration page for a user who may edit it', async () => {
		const wrapper = mountPage( { canEditConfiguration: true } );
		await flushPromises();

		expect( mappedPages( wrapper ) ).toEqual( [ ...ALWAYS_MAPPED, '/wiki/MediaWiki:NeoWiki' ] );
	} );

	it( 'maps the pages other extensions add after NeoWiki\'s own', async () => {
		const wrapper = mountPage( {
			canManageGraphStores: true,
			extensionLinks: [ { page: 'Special:DataModel', label: 'Data model', description: 'Install model bundles.' } ],
		} );
		await flushPromises();

		expect( mappedPages( wrapper ) ).toEqual( [ ...ALWAYS_MAPPED, '/wiki/Special:DataModel', '/wiki/Special:GraphStores' ] );
	} );

	it( 'offers a card for a page another extension adds, under the label and description it gives', async () => {
		const wrapper = mountPage( {
			extensionLinks: [ { page: 'Special:DataModel', label: 'Data model', description: 'Install model bundles.' } ],
		} );
		await flushPromises();

		expect( findCard( wrapper, '/wiki/Special:DataModel' )!.text() ).toMatch( /Data model.*Install model bundles\./s );
	} );

	it( 'shows the status an extension registers for its page below the description of that page\'s card', async () => {
		const wrapper = mountPage( {
			extensionLinks: [ { page: 'Special:DataModel', label: 'Data model', description: 'Install model bundles.' } ],
			cardStatuses: [ { page: 'Special:DataModel', component: { render: () => h( 'span', 'Updates available' ) } } ],
		} );
		await flushPromises();

		expect( findCard( wrapper, '/wiki/Special:DataModel' )!.text() ).toMatch( /Install model bundles\..*Updates available/s );
	} );

	it( 'shows every status registered for a page, in the order they were registered', async () => {
		const wrapper = mountPage( {
			extensionLinks: [ { page: 'Special:DataModel', label: 'Data model', description: 'Install model bundles.' } ],
			cardStatuses: [
				{ page: 'Special:DataModel', component: { render: () => h( 'span', 'Updates available' ) } },
				{ page: 'Special:DataModel', component: { render: () => h( 'span', 'Checked today' ) } },
			],
		} );
		await flushPromises();

		expect( findCard( wrapper, '/wiki/Special:DataModel' )!.text() ).toMatch( /Updates available.*Checked today/s );
	} );

	it( 'shows a status in no card but that of the page it is registered for', async () => {
		const wrapper = mountPage( {
			extensionLinks: [ { page: 'Special:DataModel', label: 'Data model', description: 'Install model bundles.' } ],
			cardStatuses: [ { page: 'Special:DataModel', component: { render: () => h( 'span', 'Updates available' ) } } ],
		} );
		await flushPromises();

		expect( wrapper.findAllComponents( CdxCard ).filter( ( card ) => card.text().includes( 'Updates available' ) ) ).toHaveLength( 1 );
	} );

	it( 'offers a card that leads to the schemas, in the reader\'s language', async () => {
		setupMwMock( {
			functions: [ 'util', 'msg' ],
			messages: { 'neowiki-special-schemas': 'Schemas', 'neowiki-overview-schemas-description': 'Define the types of subjects.' },
		} );
		const wrapper = mountPage();
		await flushPromises();

		expect( findCard( wrapper, '/wiki/Special:Schemas' )!.text() ).toMatch( /Schemas.*Define the types of subjects\./s );
	} );

	it( 'shows the create button, then the map, then the recent Subjects', async () => {
		const wrapper = mountPage();
		await flushPromises();

		const createButton = findCreateSubjectButton( wrapper )!.element;
		const map = wrapper.findComponent( CdxCard ).element;
		const recentSubjects = wrapper.findComponent( RecentSubjectsTable ).element;

		expect( precedes( createButton, map ) ).toBe( true );
		expect( precedes( map, recentSubjects ) ).toBe( true );
	} );

	it( 'shows the notices other extensions register above the map', async () => {
		const wrapper = mountPage( { notices: [
			{ component: { render: () => h( 'p', { class: 'test-notice' }, 'Updates are available' ) }, replacesNote: false },
		] } );
		await flushPromises();

		expect( precedes( wrapper.find( '.test-notice' ).element, wrapper.findComponent( CdxCard ).element ) ).toBe( true );
	} );

	it( 'leaves out the first steps while a notice takes their place', async () => {
		const wrapper = mountPage( { wikiHasSubjects: false, notices: [ FIRST_STEPS_REPLACEMENT ] } );
		await flushPromises();

		expect( isShown( findFirstSteps( wrapper ) ) ).toBe( false );
	} );

	it( 'loads no recent Subjects while a notice takes the place of the first steps', async () => {
		const wrapper = mountPage( { wikiHasSubjects: false, notices: [ FIRST_STEPS_REPLACEMENT ] } );
		await flushPromises();

		expect( wrapper.findComponent( RecentSubjectsTable ).exists() ).toBe( false );
	} );

	it( 'shows first steps on a wiki without Subjects to a user who may create one', async () => {
		const wrapper = mountPage( { wikiHasSubjects: false } );
		await flushPromises();

		expect( isShown( findFirstSteps( wrapper ) ) ).toBe( true );
	} );

	it( 'shows the first steps between the create button and the map', async () => {
		const wrapper = mountPage( { wikiHasSubjects: false } );
		await flushPromises();

		const createButton = findCreateSubjectButton( wrapper )!.element;
		const firstSteps = findFirstSteps( wrapper )!.element;
		const map = wrapper.findComponent( CdxCard ).element;

		expect( precedes( createButton, firstSteps ) ).toBe( true );
		expect( precedes( firstSteps, map ) ).toBe( true );
	} );

	// Left out rather than hidden: the table loads its Subjects as soon as it is there.
	it( 'loads no recent Subjects while it shows first steps', async () => {
		const wrapper = mountPage( { wikiHasSubjects: false } );
		await flushPromises();

		expect( wrapper.findComponent( RecentSubjectsTable ).exists() ).toBe( false );
	} );

	it( 'waits for the permission check before loading the recent Subjects of a wiki without any', async () => {
		checkCreateSubjectPagePermissionMock.mockReturnValueOnce( new Promise( () => {
			// Never settles.
		} ) );
		const wrapper = mountPage( { wikiHasSubjects: false } );
		await flushPromises();

		expect( wrapper.findComponent( RecentSubjectsTable ).exists() ).toBe( false );
	} );

	it( 'shows the recent Subjects rather than first steps on a wiki that has some', async () => {
		const wrapper = mountPage();
		await flushPromises();

		expect( isShown( wrapper.findComponent( RecentSubjectsTable ) ) ).toBe( true );
		expect( isShown( findFirstSteps( wrapper ) ) ).toBe( false );
	} );

	it( 'shows an empty wiki\'s recent Subjects rather than first steps to a user who may not create a subject', async () => {
		grantedRight = false;
		const wrapper = mountPage( { wikiHasSubjects: false } );
		await flushPromises();

		expect( isShown( wrapper.findComponent( RecentSubjectsTable ) ) ).toBe( true );
		expect( isShown( findFirstSteps( wrapper ) ) ).toBe( false );
	} );
} );
