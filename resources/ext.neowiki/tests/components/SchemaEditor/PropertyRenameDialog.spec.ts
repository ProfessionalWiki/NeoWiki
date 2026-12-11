import { DOMWrapper, enableAutoUnmount, flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { CdxDialog } from '@wikimedia/codex';
import PropertyRenameDialog from '@/components/SchemaEditor/PropertyRenameDialog.vue';
import SummaryAction from '@/components/common/SummaryAction.vue';
import { Service } from '@/NeoWikiServices.ts';
import { accessibleName, afterQueuedTasks, createI18nMock, pressHeaderClose, pressOn, setupMwMock } from '../../VueTestHelpers.ts';

enableAutoUnmount( afterEach );

describe( 'PropertyRenameDialog', () => {
	// How many Subjects each Schema has, as the wiki counts them.
	let subjectCounts: () => Promise<Map<string, number>>;

	afterEach( () => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	} );

	beforeEach( () => {
		subjectCounts = async () => new Map( [ [ 'Company', 3 ] ] );
		setupMwMock( {
			config: { wgNeoWikiSubjectCountsAvailable: true },
			functions: [ 'config', 'message', 'msg', 'notify', 'language' ],
			messages: { 'accesskey-save': 's' },
		} );
	} );

	async function mountDialog(): Promise<VueWrapper> {
		const wrapper = mount( PropertyRenameDialog, {
			props: { schemaName: 'Company', savedName: 'Founded' },
			attachTo: document.body,
			global: {
				mocks: { $i18n: createI18nMock() },
				stubs: { teleport: true },
				provide: { [ Service.SubjectCountLookup ]: { getSubjectCounts: () => subjectCounts() } },
			},
		} );
		await flushPromises();
		await afterQueuedTasks();

		return wrapper;
	}

	function confirmationInput( wrapper: VueWrapper ): DOMWrapper<HTMLInputElement> {
		return wrapper.findAll<HTMLInputElement>( 'input' )
			.find( ( input ) => accessibleName( input.element ).includes( 'neowiki-property-rename-confirm' ) )!;
	}

	function renameButton( wrapper: VueWrapper ): DOMWrapper<HTMLButtonElement> {
		return wrapper.findAll<HTMLButtonElement>( 'button' ).find( ( button ) => button.text() === 'neowiki-property-rename-button' )!;
	}

	async function typeConfirmation( wrapper: VueWrapper, text: string ): Promise<void> {
		await confirmationInput( wrapper ).setValue( text );
	}

	function textToType( wrapper: VueWrapper ): DOMWrapper<HTMLButtonElement> {
		return wrapper.findAll<HTMLButtonElement>( 'button' ).find( ( button ) => button.text() === 'Company/Founded' )!;
	}

	it( 'opens with the focus in the confirmation field', async () => {
		const wrapper = await mountDialog();

		expect( document.activeElement ).toBe( confirmationInput( wrapper ).element );
	} );

	it( 'warns how many Subjects use the Schema', async () => {
		const wrapper = await mountDialog();

		expect( wrapper.text() ).toContain( 'neowiki-property-rename-breaking-subjects-count3Founded' );
	} );

	it( 'warns without a number while the count of Subjects lags behind with none', async () => {
		subjectCounts = async () => new Map();
		const wrapper = await mountDialog();

		expect( wrapper.text() ).toContain( 'neowiki-property-rename-breaking-subjectsFounded' );
		expect( wrapper.text() ).not.toContain( 'neowiki-property-rename-breaking-subjects-count' );
	} );

	it( 'keeps Rename disabled until the confirmation matches the Schema and saved name exactly', async () => {
		const wrapper = await mountDialog();

		await typeConfirmation( wrapper, 'company/founded' );

		expect( renameButton( wrapper ).element.disabled ).toBe( true );
	} );

	it( 'enables Rename once the confirmation matches the Schema and saved name', async () => {
		const wrapper = await mountDialog();

		await typeConfirmation( wrapper, 'Company/Founded' );

		expect( renameButton( wrapper ).element.disabled ).toBe( false );
	} );

	it( 'enables Rename when spaces surround the confirmation typed', async () => {
		const wrapper = await mountDialog();

		await typeConfirmation( wrapper, ' Company/Founded  ' );

		expect( renameButton( wrapper ).element.disabled ).toBe( false );
	} );

	it( 'names the confirmation field after the text to type', async () => {
		const wrapper = await mountDialog();

		expect( accessibleName( confirmationInput( wrapper ).element ) ).toContain( 'Company/Founded' );
	} );

	it( 'copies the text to type when it is clicked', async () => {
		const writeText = vi.fn().mockResolvedValue( undefined );
		vi.stubGlobal( 'navigator', { clipboard: { writeText } } );
		const wrapper = await mountDialog();

		await textToType( wrapper ).trigger( 'click' );

		expect( writeText ).toHaveBeenCalledWith( 'Company/Founded' );
	} );

	it( 'puts the focus in the confirmation field once the text to type is copied, ready for pasting', async () => {
		vi.stubGlobal( 'navigator', { clipboard: { writeText: vi.fn().mockResolvedValue( undefined ) } } );
		const wrapper = await mountDialog();
		textToType( wrapper ).element.focus();

		await textToType( wrapper ).trigger( 'click' );
		await flushPromises();

		expect( document.activeElement ).toBe( confirmationInput( wrapper ).element );
	} );

	it( 'renames on Rename once the confirmation matches', async () => {
		const wrapper = await mountDialog();
		await typeConfirmation( wrapper, 'Company/Founded' );

		await renameButton( wrapper ).trigger( 'click' );

		expect( wrapper.emitted( 'rename' ) ).toHaveLength( 1 );
	} );

	it( 'renames on Enter in the confirmation field once it matches', async () => {
		const wrapper = await mountDialog();
		await typeConfirmation( wrapper, 'Company/Founded' );

		await pressOn( confirmationInput( wrapper ), 'Enter' );

		expect( wrapper.emitted( 'rename' ) ).toHaveLength( 1 );
	} );

	it( 'does not rename on Enter while the confirmation is not typed', async () => {
		const wrapper = await mountDialog();

		await pressOn( confirmationInput( wrapper ), 'Enter' );

		expect( wrapper.emitted( 'rename' ) ).toBeUndefined();
	} );

	// Such as the Enter that copies the text to type, released in the confirmation field the copy puts the focus in.
	it( 'does not rename on the release of an Enter pressed elsewhere', async () => {
		const wrapper = await mountDialog();
		await typeConfirmation( wrapper, 'Company/Founded' );

		await confirmationInput( wrapper ).trigger( 'keyup', { key: 'Enter' } );

		expect( wrapper.emitted( 'rename' ) ).toBeUndefined();
	} );

	it.each( [
		[ 'from its header', pressHeaderClose ],
		[ 'on Cancel', async ( wrapper: VueWrapper ): Promise<void> => {
			await wrapper.findAll( 'button' ).find( ( button ) => button.text() === 'cancel' )!.trigger( 'click' );
		} ],
		// As on Escape.
		[ 'when the dialog asks to close', async ( wrapper: VueWrapper ): Promise<void> => {
			wrapper.findComponent( CdxDialog ).vm.$emit( 'update:open', false );
		} ],
	] )( 'closes without renaming %s', async ( _case, close ) => {
		const wrapper = await mountDialog();
		await typeConfirmation( wrapper, 'Company/Founded' );

		await close( wrapper );

		expect( wrapper.emitted( 'close' ) ).toHaveLength( 1 );
		expect( wrapper.emitted( 'rename' ) ).toBeUndefined();
	} );

	it( 'keeps the save key from the dialog behind it while open', async () => {
		const wrapper = mount(
			{
				components: { SummaryAction, PropertyRenameDialog },
				template: '<SummaryAction help-text="" save-button-label="Save schema" :save-disabled="false" />' +
					'<PropertyRenameDialog schema-name="Company" saved-name="Founded" />',
			},
			{
				global: {
					mocks: { $i18n: createI18nMock() },
					stubs: { teleport: true },
					provide: { [ Service.SubjectCountLookup ]: { getSubjectCounts: () => subjectCounts() } },
				},
			},
		);
		await nextTick();

		expect( wrapper.findAll( 'button' ).find( ( button ) => button.text() === 'Save schema' )!.attributes( 'accesskey' ) ).toBeUndefined();
	} );
} );
