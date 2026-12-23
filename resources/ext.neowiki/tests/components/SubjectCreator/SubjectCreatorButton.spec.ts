import { mount, VueWrapper, flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import SubjectCreatorButton from '@/components/SubjectCreator/SubjectCreatorButton.vue';
import SubjectCreatorDialog from '@/components/SubjectCreator/SubjectCreatorDialog.vue';
import { CdxDialogStub, createI18nMock, holdAnotherEditorOpening, lazyComponentsRendered, setupMwMock } from '../../VueTestHelpers.ts';
import type { InitialPage } from '@/components/SubjectCreator/InitialPage.ts';
import { Service } from '@/NeoWikiServices.ts';
import { editorOpening } from '@/presentation/EditorOpening.ts';
import { newSchema } from '@/TestHelpers.ts';

const canCreateSubjectPage = ref( true );
const canCreateMainSubject = ref( true );
const checkCreateSubjectPagePermission = vi.fn();
const checkPermissions = vi.fn();
const getSchema = vi.fn();

vi.mock( '@/composables/useSubjectPermissions.ts', () => ( {
	useSubjectPermissions: () => ( {
		canCreateSubjectPage,
		canCreateMainSubject,
		checkCreateSubjectPagePermission,
		checkPermissions,
	} ),
} ) );

const NEW_PAGE: InitialPage = { choice: 'newPage', fixed: false };
const THIS_PAGE: InitialPage = { choice: 'thisPage', fixed: true };
const EXISTING_PAGE: InitialPage = {
	choice: 'anotherPage',
	page: { pageId: 42, title: 'The target page' },
	fixed: true,
};

describe( 'SubjectCreatorButton', () => {
	let pinia: ReturnType<typeof createPinia>;

	beforeEach( () => {
		setupMwMock();
		pinia = createPinia();
		setActivePinia( pinia );
		canCreateSubjectPage.value = true;
		canCreateMainSubject.value = true;
		checkCreateSubjectPagePermission.mockClear();
		checkPermissions.mockClear();
		getSchema.mockReset().mockImplementation( async ( name: string ) => newSchema( { title: name } ) );
	} );

	async function mountButton( props: Record<string, unknown> = {} ): Promise<VueWrapper> {
		const wrapper = mount( SubjectCreatorButton, {
			props: {
				hostPage: null,
				initialPage: NEW_PAGE,
				...props,
			},
			global: {
				plugins: [ pinia ],
				provide: { [ Service.SchemaRepository ]: { getSchema } },
				stubs: {
					CdxButton: { template: '<button class="cdx-button-stub"><slot /></button>' },
					CdxIcon: true,
					CdxDialog: CdxDialogStub,
					// The creator loads once first needed, so its loader renders for the stub to stand in for it.
					LazySubjectCreatorDialog: false,
					SubjectCreatorDialog: true,
				},
				mocks: { $i18n: createI18nMock() },
			},
		} );

		await flushPromises();

		return wrapper;
	}

	async function clickButton( wrapper: VueWrapper ): Promise<void> {
		await wrapper.find( '.cdx-button-stub' ).trigger( 'click' );
		await lazyComponentsRendered();
	}

	it( 'asks whether the user may create a Subject page', async () => {
		await mountButton();

		expect( checkCreateSubjectPagePermission ).toHaveBeenCalled();
	} );

	it( 'shows its button to a user who may not create a Subject page', async () => {
		canCreateSubjectPage.value = false;

		const wrapper = await mountButton();

		expect( wrapper.find( '.cdx-button-stub' ).exists() ).toBe( true );
	} );

	it( 'states nothing until its button is clicked', async () => {
		canCreateSubjectPage.value = false;

		const wrapper = await mountButton();

		expect( wrapper.find( '.cdx-dialog-stub' ).exists() ).toBe( false );
	} );

	it( 'states the wiki\'s reason instead of opening the creator when the user may not create', async () => {
		canCreateSubjectPage.value = false;
		setupMwMock( { config: { wgNeoWikiCreateSubjectPageDeniedReason: 'Limited to the group: Administrators.' } } );

		const wrapper = await mountButton();
		await wrapper.find( '.cdx-button-stub' ).trigger( 'click' );

		expect( wrapper.find( '.cdx-dialog-stub' ).text() ).toContain( 'Limited to the group: Administrators.' );
		expect( wrapper.findComponent( SubjectCreatorDialog ).exists() ).toBe( false );
	} );

	it( 'states a generic reason when the wiki gave none', async () => {
		canCreateSubjectPage.value = false;

		const wrapper = await mountButton();
		await wrapper.find( '.cdx-button-stub' ).trigger( 'click' );

		expect( wrapper.find( '.cdx-dialog-stub' ).text() ).toContain( 'neowiki-create-subject-denied' );
	} );

	it( 'opens its own dialog when clicked', async () => {
		const wrapper = await mountButton();

		await clickButton( wrapper );

		expect( wrapper.findComponent( SubjectCreatorDialog ).props( 'open' ) ).toBe( true );
	} );

	// Until it has, a failed load shows the reload message and other editors wait.
	it( 'keeps the editor opening while the creator\'s code loads', async () => {
		const wrapper = await mountButton();

		await wrapper.find( '.cdx-button-stub' ).trigger( 'click' );
		const whileLoading = editorOpening.inProgress.value;
		await lazyComponentsRendered();

		expect( whileLoading ).toBe( true );
		expect( editorOpening.inProgress.value ).toBe( false );
	} );

	// Its code comes with the editors, which a reader who never clicks does not download.
	it( 'renders no creator before its button is first clicked', async () => {
		const wrapper = await mountButton();

		expect( wrapper.findComponent( SubjectCreatorDialog ).exists() ).toBe( false );
	} );

	it( 'marks its button as an editing control for a user who may create', async () => {
		const wrapper = await mountButton();

		expect( wrapper.find( '.cdx-button-stub' ).attributes() ).toHaveProperty( 'data-mw-neowiki-editing-control' );
	} );

	it( 'leaves its button unmarked for a user who may not create', async () => {
		canCreateSubjectPage.value = false;

		const wrapper = await mountButton();

		expect( wrapper.find( '.cdx-button-stub' ).attributes() ).not.toHaveProperty( 'data-mw-neowiki-editing-control' );
	} );

	it( 'opens no dialog while an editor is opening', async () => {
		const wrapper = await mountButton();
		holdAnotherEditorOpening();

		await clickButton( wrapper );

		expect( wrapper.findComponent( SubjectCreatorDialog ).exists() ).toBe( false );
	} );

	it( 'asks whether the user may edit the page being viewed when storing on it', async () => {
		setupMwMock( { config: { wgArticleId: 7 } } );

		await mountButton( { initialPage: THIS_PAGE } );

		expect( checkPermissions ).toHaveBeenCalledWith( 7 );
	} );

	it( 'opens the creator on this page for a user who may edit it but not create pages', async () => {
		canCreateSubjectPage.value = false;

		const wrapper = await mountButton( { initialPage: THIS_PAGE } );
		await clickButton( wrapper );

		expect( wrapper.findComponent( SubjectCreatorDialog ).props( 'open' ) ).toBe( true );
	} );

	it( 'states a reason on this page for a user who may not edit it', async () => {
		canCreateMainSubject.value = false;

		const wrapper = await mountButton( { initialPage: THIS_PAGE } );
		await wrapper.find( '.cdx-button-stub' ).trigger( 'click' );

		expect( wrapper.find( '.cdx-dialog-stub' ).exists() ).toBe( true );
		expect( wrapper.findComponent( SubjectCreatorDialog ).exists() ).toBe( false );
	} );

	it( 'asks whether the user may edit the existing page it stores on', async () => {
		await mountButton( { initialPage: EXISTING_PAGE } );

		expect( checkPermissions ).toHaveBeenCalledWith( 42 );
	} );

	it( 'opens the creator on an existing page for a user who may edit but not create pages', async () => {
		canCreateSubjectPage.value = false;

		const wrapper = await mountButton( { initialPage: EXISTING_PAGE } );
		await clickButton( wrapper );

		expect( wrapper.findComponent( SubjectCreatorDialog ).props( 'open' ) ).toBe( true );
	} );

	it( 'still requires creating pages to store on a page that does not exist yet', async () => {
		canCreateSubjectPage.value = false;

		const wrapper = await mountButton( {
			initialPage: { choice: 'newPage', page: { pageId: null, title: 'Not a page yet' }, fixed: true },
		} );
		await wrapper.find( '.cdx-button-stub' ).trigger( 'click' );

		expect( wrapper.find( '.cdx-dialog-stub' ).exists() ).toBe( true );
		expect( wrapper.findComponent( SubjectCreatorDialog ).exists() ).toBe( false );
	} );

	it( 'labels itself after the Schema when one is given', async () => {
		const wrapper = await mountButton( { schemaName: 'Person' } );

		expect( wrapper.find( '.cdx-button-stub' ).text() ).toContain( 'neowiki-schema-create-subject' );
		expect( wrapper.find( '.cdx-button-stub' ).text() ).toContain( 'Person' );
	} );

	it( 'shows itself under the Schema name while the Schema is still being read', async () => {
		getSchema.mockReturnValue( new Promise( () => {
			// Never settles.
		} ) );

		const wrapper = await mountButton( { schemaName: 'Person' } );

		expect( wrapper.find( '.cdx-button-stub' ).text() ).toBe( 'neowiki-schema-create-subjectPerson' );
	} );

	it( 'labels itself after the Schema\'s label in the reader\'s language', async () => {
		getSchema.mockResolvedValue( newSchema( { title: 'Person', labels: { en: 'Human being' } } ) );

		const wrapper = await mountButton( { schemaName: 'Person' } );

		expect( wrapper.find( '.cdx-button-stub' ).text() ).toBe( 'neowiki-schema-create-subjectHuman being' );
	} );

	it( 'labels itself after the Schema name when the Schema cannot be read', async () => {
		getSchema.mockRejectedValue( new Error( 'Not found' ) );

		const wrapper = await mountButton( { schemaName: 'Person' } );

		expect( wrapper.find( '.cdx-button-stub' ).text() ).toBe( 'neowiki-schema-create-subjectPerson' );
	} );

	it( 'reads no Schema when its label is given', async () => {
		await mountButton( { schemaName: 'Person', text: 'Add a person' } );

		expect( getSchema ).not.toHaveBeenCalled();
	} );

	it( 'labels itself generically without a Schema', async () => {
		const wrapper = await mountButton();

		expect( wrapper.find( '.cdx-button-stub' ).text() ).toContain( 'neowiki-create-subject-default-label' );
	} );

	it( 'prefers the text prop over the Schema label', async () => {
		const wrapper = await mountButton( { schemaName: 'Person', text: 'Add a person' } );

		expect( wrapper.find( '.cdx-button-stub' ).text() ).toBe( 'Add a person' );
	} );

	it( 'passes its props to the dialog', async () => {
		const wrapper = await mountButton( {
			schemaName: 'Person',
			hostPage: { hasMainSubject: true },
			initialPage: EXISTING_PAGE,
		} );
		await clickButton( wrapper );

		const dialog = wrapper.findComponent( SubjectCreatorDialog );
		expect( dialog.props( 'initialSchemaName' ) ).toBe( 'Person' );
		expect( dialog.props( 'initialPage' ) ).toEqual( EXISTING_PAGE );
		expect( dialog.props( 'hostPage' ) ).toEqual( { hasMainSubject: true } );
	} );

	it( 'closes its creator when the creator asks to close', async () => {
		const wrapper = await mountButton();
		await clickButton( wrapper );

		wrapper.findComponent( SubjectCreatorDialog ).vm.$emit( 'update:open', false );
		await flushPromises();

		expect( wrapper.findComponent( SubjectCreatorDialog ).props( 'open' ) ).toBe( false );
	} );

	it( 'closes the denial when it is dismissed', async () => {
		canCreateSubjectPage.value = false;
		const wrapper = await mountButton();
		await wrapper.find( '.cdx-button-stub' ).trigger( 'click' );

		wrapper.findComponent( CdxDialogStub ).vm.$emit( 'update:open', false );
		await flushPromises();

		expect( wrapper.find( '.cdx-dialog-stub' ).exists() ).toBe( false );
	} );

	it( 'closes the denial from its close action', async () => {
		canCreateSubjectPage.value = false;
		const wrapper = await mountButton();
		await wrapper.find( '.cdx-button-stub' ).trigger( 'click' );

		wrapper.findComponent( CdxDialogStub ).vm.$emit( 'default' );
		await flushPromises();

		expect( wrapper.find( '.cdx-dialog-stub' ).exists() ).toBe( false );
	} );
} );
