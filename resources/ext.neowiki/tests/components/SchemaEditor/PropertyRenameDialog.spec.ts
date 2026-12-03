import { DOMWrapper, enableAutoUnmount, flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { CdxDialog } from '@wikimedia/codex';
import PropertyRenameDialog from '@/components/SchemaEditor/PropertyRenameDialog.vue';
import SummaryAction from '@/components/common/SummaryAction.vue';
import type { PropertyToRename } from '@/components/SchemaEditor/PropertyRenaming.ts';
import { Service } from '@/NeoWikiServices.ts';
import { accessibleName, afterQueuedTasks, createI18nMock, pressHeaderClose, pressOn, selectedText, setupMwMock } from '../../VueTestHelpers.ts';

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

	const FOUNDED: PropertyToRename = { savedName: 'Founded', currentName: 'Founded', otherPropertyNames: [ 'Website' ] };

	async function mountDialog( subjectsMayUseSchema: boolean, property: PropertyToRename = FOUNDED ): Promise<VueWrapper> {
		const wrapper = mount( PropertyRenameDialog, {
			props: { schemaName: 'Company', property, subjectsMayUseSchema },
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

	function inputNamed( wrapper: VueWrapper, name: string ): DOMWrapper<HTMLInputElement> | undefined {
		return wrapper.findAll<HTMLInputElement>( 'input' ).find( ( input ) => accessibleName( input.element ).includes( name ) );
	}

	function nameInput( wrapper: VueWrapper ): DOMWrapper<HTMLInputElement> {
		return inputNamed( wrapper, 'neowiki-property-rename-new-name' )!;
	}

	function confirmationInput( wrapper: VueWrapper ): DOMWrapper<HTMLInputElement> | undefined {
		return inputNamed( wrapper, 'neowiki-property-rename-confirm' );
	}

	function renameButton( wrapper: VueWrapper ): DOMWrapper<HTMLButtonElement> {
		return wrapper.findAll<HTMLButtonElement>( 'button' ).find( ( button ) => button.text() === 'neowiki-property-rename-button' )!;
	}

	async function typeName( wrapper: VueWrapper, name: string ): Promise<void> {
		await nameInput( wrapper ).setValue( name );
	}

	async function typeConfirmation( wrapper: VueWrapper, text: string ): Promise<void> {
		await confirmationInput( wrapper )!.setValue( text );
	}

	function textToType( wrapper: VueWrapper ): DOMWrapper<HTMLButtonElement> {
		return wrapper.findAll<HTMLButtonElement>( 'button' ).find( ( button ) => button.text() === 'Company/Founded' )!;
	}

	it( 'opens with the property\'s name selected, so that typing replaces it', async () => {
		const wrapper = await mountDialog( true );

		expect( selectedText( nameInput( wrapper ).element ) ).toBe( 'Founded' );
	} );

	it( 'says the rename is safe, and asks for no confirmation, when no Subject uses the Schema', async () => {
		const wrapper = await mountDialog( false );

		await typeName( wrapper, 'Date founded' );

		expect( wrapper.text() ).toContain( 'neowiki-property-rename-safe' );
		expect( confirmationInput( wrapper ) ).toBeUndefined();
		expect( renameButton( wrapper ).element.disabled ).toBe( false );
	} );

	it( 'warns how many Subjects use the Schema, and asks for confirmation, when Subjects may use it', async () => {
		const wrapper = await mountDialog( true );

		await typeName( wrapper, 'Date founded' );

		expect( wrapper.text() ).toContain( 'neowiki-property-rename-breaking-subjects-count3Founded' );
		expect( confirmationInput( wrapper ) ).toBeDefined();
	} );

	it( 'warns without a number while the count of Subjects lags behind with none', async () => {
		subjectCounts = async () => new Map();
		const wrapper = await mountDialog( true );

		await typeName( wrapper, 'Date founded' );

		expect( wrapper.text() ).toContain( 'neowiki-property-rename-breaking-subjectsFounded' );
		expect( wrapper.text() ).not.toContain( 'neowiki-property-rename-breaking-subjects-count' );
	} );

	it( 'keeps Rename disabled until the confirmation matches the Schema and saved name exactly', async () => {
		const wrapper = await mountDialog( true );
		await typeName( wrapper, 'Date founded' );

		await typeConfirmation( wrapper, 'company/founded' );

		expect( renameButton( wrapper ).element.disabled ).toBe( true );
	} );

	it( 'enables Rename once the confirmation matches the Schema and saved name', async () => {
		const wrapper = await mountDialog( true );
		await typeName( wrapper, 'Date founded' );

		await typeConfirmation( wrapper, 'Company/Founded' );

		expect( renameButton( wrapper ).element.disabled ).toBe( false );
	} );

	it( 'enables Rename when spaces surround the confirmation typed', async () => {
		const wrapper = await mountDialog( true );
		await typeName( wrapper, 'Date founded' );

		await typeConfirmation( wrapper, ' Company/Founded  ' );

		expect( renameButton( wrapper ).element.disabled ).toBe( false );
	} );

	it( 'asks for the Schema and saved name, and warns of values under the saved name, after an earlier rename', async () => {
		const wrapper = await mountDialog( true, { ...FOUNDED, currentName: 'Date founded' } );

		await typeName( wrapper, 'Founding date' );

		expect( textToType( wrapper ) ).toBeDefined();
		expect( wrapper.text() ).toContain( 'neowiki-property-rename-breaking-subjects-count3Founded' );
	} );

	it( 'names the confirmation field after the text to type', async () => {
		const wrapper = await mountDialog( true );

		expect( accessibleName( confirmationInput( wrapper )!.element ) ).toContain( 'Company/Founded' );
	} );

	it( 'copies the text to type when it is clicked', async () => {
		const writeText = vi.fn().mockResolvedValue( undefined );
		vi.stubGlobal( 'navigator', { clipboard: { writeText } } );
		const wrapper = await mountDialog( true );

		await textToType( wrapper ).trigger( 'click' );

		expect( writeText ).toHaveBeenCalledWith( 'Company/Founded' );
	} );

	it( 'puts the focus in the confirmation field once the text to type is copied, ready for pasting', async () => {
		vi.stubGlobal( 'navigator', { clipboard: { writeText: vi.fn().mockResolvedValue( undefined ) } } );
		const wrapper = await mountDialog( true );

		await textToType( wrapper ).trigger( 'click' );
		await flushPromises();

		expect( document.activeElement ).toBe( confirmationInput( wrapper )!.element );
	} );

	it( 'treats renaming a property back to its saved name as safe', async () => {
		const wrapper = await mountDialog( true, { ...FOUNDED, currentName: 'Date founded' } );

		await typeName( wrapper, 'Founded' );

		expect( wrapper.text() ).toContain( 'neowiki-property-rename-restores' );
		expect( confirmationInput( wrapper ) ).toBeUndefined();
		expect( renameButton( wrapper ).element.disabled ).toBe( false );
	} );

	it( 'says that no Subject uses the Schema when a property of such a Schema is renamed back', async () => {
		const wrapper = await mountDialog( false, { ...FOUNDED, currentName: 'Date founded' } );

		await typeName( wrapper, 'Founded' );

		expect( wrapper.text() ).toContain( 'neowiki-property-rename-safe' );
	} );

	it( 'keeps Rename disabled while the name is unchanged', async () => {
		const wrapper = await mountDialog( false );

		expect( renameButton( wrapper ).element.disabled ).toBe( true );
	} );

	it( 'says why the property cannot take the name typed', async () => {
		const wrapper = await mountDialog( false );

		await typeName( wrapper, 'Website' );

		expect( wrapper.text() ).toContain( 'neowiki-property-editor-name-takenWebsite' );
		expect( renameButton( wrapper ).element.disabled ).toBe( true );
	} );

	it( 'renames the property to the canonical form of the name typed', async () => {
		const wrapper = await mountDialog( false );
		await typeName( wrapper, ' Date\u{00A0}founded' );

		await renameButton( wrapper ).trigger( 'click' );

		expect( wrapper.emitted( 'rename' ) ).toEqual( [ [ 'Date founded' ] ] );
	} );

	it( 'renames on Enter in the name field', async () => {
		const wrapper = await mountDialog( false );
		await typeName( wrapper, 'Date founded' );

		await pressOn( nameInput( wrapper ), 'Enter' );

		expect( wrapper.emitted( 'rename' ) ).toEqual( [ [ 'Date founded' ] ] );
	} );

	it( 'renames on Enter in the confirmation field once it matches', async () => {
		const wrapper = await mountDialog( true );
		await typeName( wrapper, 'Date founded' );
		await typeConfirmation( wrapper, 'Company/Founded' );

		await pressOn( confirmationInput( wrapper )!, 'Enter' );

		expect( wrapper.emitted( 'rename' ) ).toEqual( [ [ 'Date founded' ] ] );
	} );

	it( 'does not rename on Enter while the confirmation is not typed', async () => {
		const wrapper = await mountDialog( true );
		await typeName( wrapper, 'Date founded' );

		await pressOn( nameInput( wrapper ), 'Enter' );

		expect( wrapper.emitted( 'rename' ) ).toBeUndefined();
	} );

	// Such as the Enter that copies the text to type, released in the confirmation field the copy puts the focus in.
	it( 'does not rename on the release of an Enter pressed elsewhere', async () => {
		const wrapper = await mountDialog( false );
		await typeName( wrapper, 'Date founded' );

		await nameInput( wrapper ).trigger( 'keyup', { key: 'Enter' } );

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
		const wrapper = await mountDialog( false );
		await typeName( wrapper, 'Date founded' );

		await close( wrapper );

		expect( wrapper.emitted( 'close' ) ).toHaveLength( 1 );
		expect( wrapper.emitted( 'rename' ) ).toBeUndefined();
	} );

	it( 'keeps the save key from the dialog behind it while open', async () => {
		const wrapper = mount(
			{
				components: { SummaryAction, PropertyRenameDialog },
				template: '<SummaryAction help-text="" save-button-label="Save schema" :save-disabled="false" />' +
					'<PropertyRenameDialog schema-name="Company" :property="property" :subjects-may-use-schema="false" />',
				data: () => ( { property: FOUNDED } ),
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
