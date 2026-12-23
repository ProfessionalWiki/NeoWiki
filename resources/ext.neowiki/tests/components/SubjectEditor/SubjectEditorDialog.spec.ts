import { mount, VueWrapper, DOMWrapper, enableAutoUnmount, flushPromises } from '@vue/test-utils';
import { inject, nextTick, proxyRefs } from 'vue';
import type { ComponentInternalInstance } from 'vue';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi, type Mock } from 'vitest';
import SubjectEditorDialog from '@/components/SubjectEditor/SubjectEditorDialog.vue';
import { loadSchemaEditor } from '@/components/SubjectEditor/loadSchemaEditor.ts';
import { Subject } from '@/domain/Subject.ts';
import { SubjectId } from '@/domain/SubjectId.ts';
import { StatementList } from '@/domain/StatementList.ts';
import { Statement } from '@/domain/Statement.ts';
import { PropertyName } from '@/domain/PropertyDefinition.ts';
import { newRelation, newStringValue, RelationValue } from '@/domain/Value.ts';
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { Schema } from '@/domain/Schema.ts';
import { PropertyDefinitionList } from '@/domain/PropertyDefinitionList.ts';
import { createPropertyDefinitionFromJson } from '@/domain/PropertyDefinition.ts';
import { TextType } from '@/domain/propertyTypes/Text.ts';
import { createPinia, setActivePinia } from 'pinia';
import { useSubjectStore } from '@/stores/SubjectStore.ts';
import type { DependentSubjects, NewSubject, SubjectEdit } from '@/domain/SubjectEdit.ts';
import { Service } from '@/NeoWikiServices.ts';
import { NeoWikiTestServices } from '../../NeoWikiTestServices.ts';
import SchemaEditorDialog from '@/components/SchemaEditor/SchemaEditorDialog.vue';
import SubjectEditor from '@/components/SubjectEditor/SubjectEditor.vue';
import SubjectEditPane, { type SubjectEditPaneExposes } from '@/components/SubjectEditor/SubjectEditPane.vue';
import EditConflictEditor from '@/components/SubjectEditor/EditConflictEditor.vue';
import type { Choice, EditConflict } from '@/domain/EditConflict';
import DependentSubjectEditor from '@/components/SubjectEditor/DependentSubjectEditor.vue';
import OpenSubjectList from '@/components/SubjectEditor/OpenSubjectList.vue';
import PaneDivider from '@/components/common/PaneDivider.vue';
import EditorPanes from '@/components/common/EditorPanes.vue';
import SummaryAction from '@/components/common/SummaryAction.vue';
import CloseConfirmationDialog from '@/components/common/CloseConfirmationDialog.vue';
import DialogHeader from '@/components/common/DialogHeader.vue';
import { CdxDialog, CdxLookup, CdxMessage } from '@wikimedia/codex';
import type { MenuItemData } from '@wikimedia/codex';
import { clickIsFollowed, createI18nMock, deferred, expectOpeningHeldWhileCodeLoads, holdAnotherEditorOpening, installEscapeLayers, lazyComponentsRendered, listenForDialogKeys, pressHeaderClose, pressKey, pressOn, setupMwMock, statusInWords, stubUpdateTooltipAccessKeys } from '../../VueTestHelpers.ts';
import { ValidationFailedError } from '@/persistence/ValidationFailedError';
import { EditConflictError } from '@/persistence/EditConflictError';
import type { SubjectViolation } from '@/domain/SubjectViolation';
import type { EditNotice } from '@/domain/EditNotice';
import type { SaveBlocker } from '@/components/common/SaveBlocker.ts';
import { newRelationStatements, newSubject, unresolvedPage, newSchema } from '@/TestHelpers.ts';
import { StubSubjectRepository } from '@/domain/SubjectRepository.ts';
import { SubjectCreationKey, type SubjectCreation } from '@/components/common/SubjectCreation.ts';
import { SubjectIdInUseError } from '@/persistence/SubjectIdInUseError';
import { WriteRefusedError } from '@/components/SubjectEditor/WriteRefusedError.ts';
import { PageIdentifiers } from '@/domain/PageIdentifiers.ts';
import { PageSubjects } from '@/domain/PageSubjects.ts';
import { InMemorySchemaLookup } from '@/application/SchemaLookup.ts';
import { useSchemaStore } from '@/stores/SchemaStore.ts';
import { editorOpening } from '@/presentation/EditorOpening.ts';

const $i18n = createI18nMock();

// The real Teleport, which some tests run, moves each dialog into <body>, where it outlives its
// test unless unmounted, ids and all.
enableAutoUnmount( afterEach );

// The reason the stubbed editor reports for holding the save. Reset per test by the
// beforeEach below.
let editorSaveBlocker: SaveBlocker | null = null;
// Keyed by Schema name, so a multi-pane test can block one pane while the others stay
// saveable.
let editorSaveBlockerBySchema: Record<string, SaveBlocker | null> = {};
// What the stubbed editor reports its fields hold, keyed by Schema name, so a test can make
// one pane's form yield a real relation. Empty means no values at all.
let editorStatementsBySchema: Record<string, Statement[]> = {};
// What the stubbed editor reports as its Dependent Subjects, keyed by Schema name.
let editorDependentSubjectsBySchema: Record<string, Subject[]> = {};
// What mw.config answers, read at each call, so a test can switch the wiki to subject-first.
let wikiConfig: Record<string, unknown> = {};

const SubjectEditorStub = {
	template: '<div class="subject-editor-stub"></div>',
	props: [ 'statements', 'schema', 'serverViolations' ],
	emits: [ 'change', 'relation-change', 'clear-server-violation' ],
	setup( props: { schema?: Schema } ) {
		const getSubjectData = (): StatementList => new StatementList(
			editorStatementsBySchema[ props.schema?.getName() ?? '' ] ?? [],
		);
		const saveBlocker = (): SaveBlocker | null => {
			const schemaName = props.schema?.getName();
			if ( schemaName !== undefined && schemaName in editorSaveBlockerBySchema ) {
				return editorSaveBlockerBySchema[ schemaName ];
			}
			return editorSaveBlocker;
		};
		const getDependentSubjects = (): Subject[] =>
			editorDependentSubjectsBySchema[ props.schema?.getName() ?? '' ] ?? [];
		const violationsBlockSaving = (): boolean => false;
		return { getSubjectData, getDependentSubjects, saveBlocker, violationsBlockSaving };
	},
};

const SummaryActionStub = {
	template: '<div class="edit-summary-stub"><slot name="actions" /></div>',
	props: [ 'helpText', 'footerText', 'saveButtonLabel', 'saveDisabled' ],
	emits: [ 'save' ],
};

// An `error` the dry-run says the edit introduced, which the wiki refuses a save over under enforcement.
function introducedError( propertyName: string ): SubjectViolation {
	return { propertyName, code: 'max-length', args: [ 5 ], severity: 'error', valuePartIndex: null, introduced: true };
}

function storedError( propertyName: string ): SubjectViolation {
	return { ...introducedError( propertyName ), introduced: false };
}

function saveDisabled( wrapper: VueWrapper ): boolean {
	return wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) as boolean;
}

function successToasts(): unknown[] {
	return ( mw.notify as Mock ).mock.calls.filter(
		( call ) => typeof call[ 0 ] === 'string' && call[ 0 ].includes( 'neowiki-subject-editor-success' ),
	);
}

const CloseConfirmationDialogStub = {
	template: '<div class="close-confirmation-stub"></div>',
	props: [ 'open' ],
	emits: [ 'discard', 'keep-editing' ],
};

// Spied on rather than replaced: the other tests open the real Schema editor through it.
vi.mock( '@/components/SubjectEditor/loadSchemaEditor.ts', { spy: true } );

describe( 'SubjectEditorDialog', () => {
	beforeEach( () => {
		editorSaveBlocker = null;
		editorSaveBlockerBySchema = {};
		editorStatementsBySchema = {};
		editorDependentSubjectsBySchema = {};
		// Debounce 0 is blur-only mode: the dry-run fires on blur / pre-save
		// (via flush()), which runs synchronously in tests.
		wikiConfig = { wgNeoWikiValidationDebounceMs: 0, wgArticleId: 42 };
		setupMwMock( {
			// 'util' for the relation fields and a nested pane's storage line: both call mw.util.getUrl.
			functions: [ 'message', 'msg', 'notify', 'config', 'util', 'language' ],
			config: wikiConfig,
		} );
		stubUpdateTooltipAccessKeys();
		vi.mocked( loadSchemaEditor ).mockReset();
	} );

	let pinia: ReturnType<typeof createPinia>;
	let schemaPermissionHints: any;

	const mockSchema = newSchema( {
		title: 'TestSchema',
		description: 'A test schema',
		properties: new PropertyDefinitionList( [] ),
	} );

	const mockSubject = newSubject( {
		id: 's1demo5sssssss1',
		label: 'Test Subject',
		schemaName: 'TestSchema',
		pageIdentifiers: unresolvedPage(),
	} );

	const labellessSubject = newSubject( {
		id: 's1demo5sssssss2',
		label: null,
		displayName: 'Host Page',
		schemaName: 'TestSchema',
		pageIdentifiers: unresolvedPage(),
	} );

	const rootSubjectId = mockSubject.getId().text;

	const mountComponent = (
		canEditSchema: boolean,
		stubs: Record<string, any>,
		onSave?: ( edit: SubjectEdit, dependentSubjects: DependentSubjects, comment: string ) => Promise<boolean | void>,
		schema: Schema = mockSchema,
		provide: Record<string, unknown> = {},
		subject: Subject = mockSubject,
		// Passed by the focus tests alone: an element must be in the document to hold focus.
		attachTo: Element | undefined = undefined,
		// Left out by every host that cannot create Subjects, which is what the dialog reads
		// to decide whether the relation fields are offered creation at all.
		onCreate: (
			( subject: Required<NewSubject>, pageId: number, dependentSubjects: DependentSubjects, comment: string ) => Promise<void>
		) | undefined = undefined,
		extraProps: Record<string, unknown> = {},
		slots: Record<string, string> = {},
	): VueWrapper => {
		schemaPermissionHints = {
			canEditSchema: vi.fn().mockResolvedValue( canEditSchema ),
		};

		return mount( SubjectEditorDialog, {
			attachTo,
			slots,
			props: {
				subject,
				schema,
				onSave: onSave ?? vi.fn(),
				onSaveSchema: vi.fn(),
				onCreate,
				open: true,
				...extraProps,
			},
			global: {
				mocks: {
					$i18n,
				},
				plugins: [ pinia ],
				provide: {
					...NeoWikiTestServices.getServices(),
					[ Service.ComponentRegistry ]: NeoWikiExtension.getInstance().getTypeSpecificComponentRegistry(),
					[ Service.SchemaPermissionHints ]: schemaPermissionHints,
					[ Service.PropertyTypeRegistry ]: NeoWikiExtension.getInstance().getPropertyTypeRegistry(),
					...provide,
				},
				stubs: {
					teleport: true,
					...stubs,
				},
			},
		} );
	};

	beforeEach( () => {
		pinia = createPinia();
		setActivePinia( pinia );

		// The dry-run validation runs alongside the live validators; stub it so
		// it does not reach the network and stays out of the way of these tests.
		useSubjectStore().validateSubjectUpdate = vi.fn().mockResolvedValue( [] );
	} );

	const HANDLER_PARAMETERS = {
		save: [ 'edit', 'dependentSubjects', 'comment' ],
		create: [ 'subject', 'pageId', 'dependentSubjects', 'comment' ],
	};

	function callsTo( handler: Mock, kind: keyof typeof HANDLER_PARAMETERS ): Record<string, unknown>[] {
		return handler.mock.calls.map( ( args ) =>
			Object.fromEntries( HANDLER_PARAMETERS[ kind ].map( ( name, index ) => [ name, args[ index ] ] ) ) );
	}

	function schemaWithProperty( propertyName: string ): Schema {
		return newSchema( {
			title: 'TestSchema',
			description: 'A test schema',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( propertyName, { type: TextType.typeName } ),
			] ),
		} );
	}

	// What a host whose onSave or onCreate writes through the Subject store leaves there.
	function storeAsWritten( subject: Subject ): void {
		useSubjectStore().recordWriteResult(
			{ subjectId: subject.getId(), subject, schema: null, revisionId: subject.getRevisionId() },
			0,
		);
	}

	function controlOf( wrapper: VueWrapper, fieldName: string, selector: string ): Element {
		const field = wrapper.findAll( '.cdx-field' )
			.find( ( candidate ) => candidate.find( '.cdx-label__label__text' ).text() === fieldName );

		if ( field === undefined ) {
			throw new Error( `No field named ${ fieldName }` );
		}

		return field.get( selector ).element;
	}

	// The dialog places its opening focus a task after it opens. A test that moves the focus
	// itself waits for that first, or the opening takes the focus back.
	async function openingFocusPlaced(): Promise<void> {
		await new Promise( ( resolve ) => {
			setTimeout( resolve );
		} );
	}

	// A new promise per request: a later opening asks again.
	function holdNotices(): { release: ( notices: EditNotice[] ) => void; restore: () => void } {
		let release!: ( notices: EditNotice[] ) => void;
		const repository = vi.spyOn( NeoWikiExtension.getInstance(), 'getEditNoticeRepository' ).mockReturnValue( {
			getNotices: () => new Promise<EditNotice[]>( ( resolve ) => {
				release = resolve;
			} ),
		} );

		return {
			release: ( notices ) => release( notices ),
			restore: () => repository.mockRestore(),
		};
	}

	function editedPropertyNames( wrapper: VueWrapper ): string[] {
		const statements = wrapper.findComponent( SubjectEditor ).props( 'statements' ) as StatementList;
		return [ ...statements ].map( ( s ) => s.propertyName.toString() );
	}

	it( 'materialises one editable statement per property of the schema prop', async () => {
		const wrapper = mountComponent(
			false, { SubjectEditor: SubjectEditorStub }, undefined, schemaWithProperty( 'name' ),
		);
		await flushPromises();

		expect( editedPropertyNames( wrapper ) ).toEqual( [ 'name' ] );
	} );

	it( 'follows the schema prop when the host replaces it', async () => {
		const wrapper = mountComponent(
			false, { SubjectEditor: SubjectEditorStub }, undefined, schemaWithProperty( 'name' ),
		);
		await flushPromises();

		await wrapper.setProps( { schema: schemaWithProperty( 'nickname' ) } );

		expect( editedPropertyNames( wrapper ) ).toEqual( [ 'nickname' ] );
	} );

	it( 'follows a schema saved through the nested schema editor', async () => {
		const wrapper = mountComponent(
			true, { SubjectEditor: SubjectEditorStub, SchemaEditorDialog: true }, undefined,
			schemaWithProperty( 'name' ),
		);
		await flushPromises();
		await openSchemaEditor( wrapper );

		wrapper.findComponent( SchemaEditorDialog ).vm.$emit( 'saved', schemaWithProperty( 'nickname' ) );
		await flushPromises();

		expect( editedPropertyNames( wrapper ) ).toEqual( [ 'nickname' ] );
	} );

	it( 'shows the schema of the subject being edited beside the title', async () => {
		const wrapper = mountComponent( true, {} );
		await flushPromises();

		expect( schemaBesideTitle( wrapper ) ).toBe( 'TestSchema' );
	} );

	it( 'shows the schema beside the title under its label in the reader\'s language', async () => {
		const wrapper = mountComponent( true, {}, undefined, mockSchema.withLabels( { en: 'Test type' } ) );
		await flushPromises();

		expect( schemaBesideTitle( wrapper ) ).toBe( 'Test type' );
	} );

	// The badge is a link to the Schema page whoever is looking, so it carries its own
	// interactive styling; only the click is taken over, and only for someone who may edit.
	it( 'lets the schema link navigate for a user who cannot edit it', async () => {
		const wrapper = mountComponent( false, {} );
		await flushPromises();

		const badge = schemaBadge( wrapper );
		const event = new MouseEvent( 'click', { button: 0, bubbles: true, cancelable: true } );
		badge.element.dispatchEvent( event );
		await flushPromises();

		expect( event.defaultPrevented ).toBe( false );
		expect( schemaEditorOpen( wrapper ) ).toBe( false );
	} );

	it( 'leaves a modified click to the browser, so the Schema page stays reachable', async () => {
		const wrapper = mountComponent( true, {} );
		await flushPromises();

		const badge = schemaBadge( wrapper );
		const event = new MouseEvent( 'click', { button: 0, ctrlKey: true, bubbles: true, cancelable: true } );
		badge.element.dispatchEvent( event );
		await flushPromises();

		expect( event.defaultPrevented ).toBe( false );
		expect( schemaEditorOpen( wrapper ) ).toBe( false );
	} );

	it( 'renders no Schema editor before the schema badge first opens it', async () => {
		const wrapper = mountComponent( true, {} );
		await flushPromises();

		expect( wrapper.findComponent( SchemaEditorDialog ).exists() ).toBe( false );
	} );

	describe( 'before the schema badge is clicked', () => {

		async function mountedDialog( canEditSchema: boolean ): Promise<VueWrapper> {
			const wrapper = mountComponent( canEditSchema, {}, undefined, mockSchema, {}, mockSubject, document.body );
			await flushPromises();

			return wrapper;
		}

		it( 'loads no Schema editor code as it opens', async () => {
			await mountedDialog( true );

			expect( loadSchemaEditor ).not.toHaveBeenCalled();
		} );

		it( 'starts loading the Schema editor\'s code once the pointer reaches the badge', async () => {
			const wrapper = await mountedDialog( true );

			pointerReaches( schemaBadge( wrapper ).element );

			expect( loadSchemaEditor ).toHaveBeenCalled();
		} );

		it( 'starts loading the Schema editor\'s code once focus reaches the badge', async () => {
			const wrapper = await mountedDialog( true );

			( schemaBadge( wrapper ).element as HTMLElement ).focus();

			expect( loadSchemaEditor ).toHaveBeenCalled();
		} );

		it( 'loads the Schema editor\'s code without opening it or holding the editor opening', async () => {
			vi.mocked( loadSchemaEditor ).mockReturnValueOnce( deferred<never>().promise );
			const wrapper = await mountedDialog( true );

			pointerReaches( schemaBadge( wrapper ).element );
			await flushPromises();

			expect( editorOpening.inProgress.value ).toBe( false );
			expect( schemaEditorOpen( wrapper ) ).toBe( false );
		} );

		it( 'says nothing when the Schema editor\'s code fails to load ahead of a click', async () => {
			vi.mocked( loadSchemaEditor ).mockRejectedValueOnce( new Error( 'Failed dependency: ext.neowiki.pages' ) );
			const wrapper = await mountedDialog( true );

			pointerReaches( schemaBadge( wrapper ).element );
			await flushPromises();

			expect( mw.notify ).not.toHaveBeenCalled();
		} );

		it( 'loads no Schema editor code for a viewer who may not edit the Schema', async () => {
			const wrapper = await mountedDialog( false );

			pointerReaches( schemaBadge( wrapper ).element );
			await flushPromises();

			expect( loadSchemaEditor ).not.toHaveBeenCalled();
		} );

	} );

	it( 'keeps the editor opening while the Schema editor\'s code loads', async () => {
		const wrapper = mountComponent( true, {} );
		await flushPromises();

		clickSchemaBadge( wrapper );
		await nextTick();
		await expectOpeningHeldWhileCodeLoads();
	} );

	it( 'keeps the Schema editor mounted once it closes, so that it fades out', async () => {
		const wrapper = mountComponent( true, {} );
		await flushPromises();
		await openSchemaEditor( wrapper );

		wrapper.findComponent( SchemaEditorDialog ).vm.$emit( 'update:open', false );
		await flushPromises();

		expect( wrapper.findComponent( SchemaEditorDialog ).exists() ).toBe( true );
	} );

	it( 'opens no Schema editor once its code arrives after the Subject editor closed', async () => {
		const wrapper = mountComponent( true, {} );
		await flushPromises();

		clickSchemaBadge( wrapper );
		await wrapper.setProps( { open: false } );
		await lazyComponentsRendered();

		expect( schemaEditorOpen( wrapper ) ).toBe( false );
	} );

	it( 'opens SchemaEditorDialog from the schema badge', async () => {
		const wrapper = mountComponent( true, {} );
		await flushPromises();

		const badge = schemaBadge( wrapper );
		const event = new MouseEvent( 'click', { button: 0, bubbles: true, cancelable: true } );
		badge.element.dispatchEvent( event );
		await flushPromises();

		const schemaEditorDialog = wrapper.findComponent( SchemaEditorDialog );
		expect( schemaEditorDialog.exists() ).toBe( true );
		expect( schemaEditorDialog.props( 'open' ) ).toBe( true );
		// Asserted with the opening: without it the editor opens AND the link is followed,
		// which in a dialog holding unsaved panes is the worse half of the pair.
		expect( event.defaultPrevented ).toBe( true );
	} );

	it( 'opens no Schema editor while another editor is opening', async () => {
		const wrapper = mountComponent( true, {} );
		await flushPromises();
		holdAnotherEditorOpening();

		clickSchemaBadge( wrapper );
		await lazyComponentsRendered();

		expect( schemaEditorOpen( wrapper ) ).toBe( false );
	} );

	// In a browser the hosts keep the closing dialog on screen through its fade, with its badge still under the pointer.
	// jsdom removes it at once, so a dialog that keeps its content stands in for it.
	const FadingDialogStub = {
		template: '<div class="cdx-dialog"><header class="cdx-dialog__header"><slot name="header" /></header><slot /><slot name="footer" /></div>',
		props: [ 'open', 'title' ],
		emits: [ 'update:open' ],
	};

	it( 'leaves a click on the badge of a dialog that has begun to close to its link', async () => {
		const wrapper = mountComponent( true, { CdxDialog: FadingDialogStub } );
		await flushPromises();
		await wrapper.setProps( { open: false } );

		const followed = clickIsFollowed( schemaBadge( wrapper ).element );
		await lazyComponentsRendered();

		expect( followed ).toBe( true );
		expect( schemaEditorOpen( wrapper ) ).toBe( false );
	} );

	// Every gesture a browser uses to open a link somewhere of the reader's choosing. Cmd is
	// the one that matters most and the one a ctrl-only guard would silently drop on macOS.
	it.each( [
		[ 'a middle click', { button: 1 } ],
		[ 'a ctrl click', { button: 0, ctrlKey: true } ],
		[ 'a cmd click', { button: 0, metaKey: true } ],
		[ 'a shift click', { button: 0, shiftKey: true } ],
		[ 'an alt click', { button: 0, altKey: true } ],
	] )( 'leaves %s to the browser rather than opening the schema editor', async ( _name, init ) => {
		const wrapper = mountComponent( true, {} );
		await flushPromises();

		const badge = schemaBadge( wrapper );
		const event = new MouseEvent( 'click', { bubbles: true, cancelable: true, ...init } );
		badge.element.dispatchEvent( event );
		await flushPromises();

		expect( event.defaultPrevented ).toBe( false );
		expect( schemaEditorOpen( wrapper ) ).toBe( false );
	} );

	// The dialog holds unsaved edits for every open pane and nothing guards a navigation away
	// from it, so following this link must never replace the page the dialog is on.
	it( 'opens the schema page in a new tab', async () => {
		const wrapper = mountComponent( true, {} );
		await flushPromises();

		const badge = schemaBadge( wrapper );

		expect( badge.attributes( 'target' ) ).toBe( '_blank' );
		expect( badge.attributes( 'rel' ) ).toBe( 'noopener' );
	} );

	it( 'renders the dialog title as a visible heading', async () => {
		const wrapper = mountComponent( true, {} );
		await flushPromises();

		expect( wrapper.get( '.cdx-dialog__header__title' ).text() )
			.toBe( 'neowiki-subject-editor-title' );
	} );

	it( 'keeps its close button on wide screens', async () => {
		const wrapper = mountComponent( true, {} );
		await flushPromises();

		expect( wrapper.findComponent( DialogHeader ).props( 'useCloseButton' ) ).toBe( true );
	} );

	// Reached through a pane: the real Teleport moves the dialog out of the wrapper's subtree, where
	// a query rooted at the wrapper finds no header and so reads every id as absent.
	function dialogHeader( wrapper: VueWrapper ): DOMWrapper<Element> {
		const header = wrapper.findComponent( SubjectEditPane ).element
			.closest( '.cdx-dialog' )?.querySelector( '.cdx-dialog__header' );
		expect( header ).toBeTruthy();
		return new DOMWrapper( header as Element );
	}

	function idBesideTitle( wrapper: VueWrapper ): string | null {
		return dialogHeader( wrapper ).element.querySelector( '.ext-neowiki-subject-editor-dialog__subject-id' )?.textContent?.trim() ?? null;
	}

	/** What a browser fires as the pointer reaches the element. */
	function pointerReaches( element: Element ): void {
		element.dispatchEvent( new Event( 'pointerover', { bubbles: true } ) );
		element.dispatchEvent( new Event( 'pointerenter' ) );
	}

	function schemaBadge( wrapper: VueWrapper ): Omit<DOMWrapper<Element>, 'exists'> {
		return dialogHeader( wrapper ).get( 'a.ext-neowiki-schema-name' );
	}

	// The Schema editor renders from its first opening on.
	function schemaEditorOpen( wrapper: VueWrapper ): boolean {
		const schemaEditor = wrapper.findComponent( SchemaEditorDialog );
		return schemaEditor.exists() && schemaEditor.props( 'open' ) === true;
	}

	function clickSchemaBadge( wrapper: VueWrapper ): void {
		schemaBadge( wrapper ).element.dispatchEvent( new MouseEvent( 'click', { button: 0, bubbles: true, cancelable: true } ) );
	}

	async function openSchemaEditor( wrapper: VueWrapper ): Promise<void> {
		clickSchemaBadge( wrapper );
		await lazyComponentsRendered();
	}

	function schemaBesideTitle( wrapper: VueWrapper ): string {
		return schemaBadge( wrapper ).get( '.ext-neowiki-schema-name__text' ).text();
	}

	it( 'shows the id of the subject being edited beside the title', async () => {
		const wrapper = mountComponent( false, {} );
		await flushPromises();

		expect( idBesideTitle( wrapper ) ).toBe( rootSubjectId );
	} );

	const saveButtonTestStubs = {
		SubjectEditor: SubjectEditorStub,
		SchemaEditorDialog: true,
		SummaryAction: SummaryActionStub,
	};

	describe( 'Save button', () => {
		it( 'disables save when there are no changes', async () => {
			const wrapper = mountComponent( true, saveButtonTestStubs );
			await flushPromises();

			expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( true );
		} );

		it( 'enables save after a change is made', async () => {
			const wrapper = mountComponent( true, saveButtonTestStubs );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );

			expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( false );
		} );

		it( 'disables save again when dialog reopens', async () => {
			const wrapper = mountComponent( true, saveButtonTestStubs );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( false );

			await wrapper.setProps( { open: false } );
			await wrapper.setProps( { open: true } );
			await flushPromises();

			expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( true );
		} );

		it( 're-enables save after a change following a reopen, proving the pane re-registers', async () => {
			const wrapper = mountComponent( true, saveButtonTestStubs );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( false );

			await wrapper.setProps( { open: false } );
			await wrapper.setProps( { open: true } );
			await flushPromises();
			expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( true );

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );

			expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( false );
			expect( ( wrapper.vm as any ).hasChanged ).toBe( true );
		} );
	} );

	it( 'has hasChanged false initially', async () => {
		const wrapper = mountComponent( true, { SubjectEditor: SubjectEditorStub } );
		await flushPromises();

		expect( ( wrapper.vm as any ).hasChanged ).toBe( false );
	} );

	it( 'has hasChanged true after SubjectEditor emits change', async () => {
		const wrapper = mountComponent( true, { SubjectEditor: SubjectEditorStub } );
		await flushPromises();

		const subjectEditor = wrapper.findComponent( SubjectEditor );
		await subjectEditor.vm.$emit( 'change' );

		expect( ( wrapper.vm as any ).hasChanged ).toBe( true );
	} );

	it( 'resets hasChanged when dialog reopens', async () => {
		const wrapper = mountComponent( true, { SubjectEditor: SubjectEditorStub } );
		await flushPromises();

		const subjectEditor = wrapper.findComponent( SubjectEditor );
		await subjectEditor.vm.$emit( 'change' );
		expect( ( wrapper.vm as any ).hasChanged ).toBe( true );

		await wrapper.setProps( { open: false } );
		await wrapper.setProps( { open: true } );
		await flushPromises();

		expect( ( wrapper.vm as any ).hasChanged ).toBe( false );
	} );

	const confirmationTestStubs = {
		SubjectEditor: SubjectEditorStub,
		SchemaEditorDialog: true,
		CloseConfirmationDialog: CloseConfirmationDialogStub,
	};

	it( 'shows confirmation dialog when closing with unsaved changes', async () => {
		const wrapper = mountComponent( true, confirmationTestStubs );
		await flushPromises();

		await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
		wrapper.findComponent( CdxDialog ).vm.$emit( 'update:open', false );
		await flushPromises();

		expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
		expect( wrapper.findComponent( CloseConfirmationDialog ).props( 'open' ) ).toBe( true );
	} );

	it( 'closes without confirmation when there are no unsaved changes', async () => {
		const wrapper = mountComponent( true, confirmationTestStubs );
		await flushPromises();

		wrapper.findComponent( CdxDialog ).vm.$emit( 'update:open', false );
		await flushPromises();

		expect( wrapper.emitted( 'update:open' ) ).toEqual( [ [ false ] ] );
	} );

	it( 'closes dialog when discard is clicked in confirmation', async () => {
		const wrapper = mountComponent( true, confirmationTestStubs );
		await flushPromises();

		await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
		wrapper.findComponent( CdxDialog ).vm.$emit( 'update:open', false );
		await flushPromises();

		wrapper.findComponent( CloseConfirmationDialog ).vm.$emit( 'discard' );
		await flushPromises();

		expect( wrapper.emitted( 'update:open' ) ).toEqual( [ [ false ] ] );
	} );

	it( 'keeps dialog open when keep-editing is clicked in confirmation', async () => {
		const wrapper = mountComponent( true, confirmationTestStubs );
		await flushPromises();

		await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
		wrapper.findComponent( CdxDialog ).vm.$emit( 'update:open', false );
		await flushPromises();

		wrapper.findComponent( CloseConfirmationDialog ).vm.$emit( 'keep-editing' );
		await flushPromises();

		expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
		expect( wrapper.findComponent( CloseConfirmationDialog ).props( 'open' ) ).toBe( false );
	} );

	describe( 'handleSave', () => {
		it( 'does not call onSave or notify success when there are no dirty panes', async () => {
			const onSave = vi.fn();
			const wrapper = mountComponent( true, saveButtonTestStubs, onSave );
			await flushPromises();

			// Bypasses the disabled Save button: the handler must not lean on that gate.
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( onSave ).not.toHaveBeenCalled();
			expect( successToasts() ).toHaveLength( 0 );
			expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
		} );

		it( 'calls onSave once, notifies success once, and closes when a dirty pane is saved', async () => {
			const onSave = vi.fn().mockResolvedValue( undefined );
			const wrapper = mountComponent( true, saveButtonTestStubs, onSave );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( onSave ).toHaveBeenCalledTimes( 1 );
			expect( ( mw.notify as Mock ).mock.calls ).toContainEqual( [
				expect.stringContaining( 'neowiki-subject-editor-success' ),
				{ type: 'success' },
			] );
			expect( wrapper.emitted( 'update:open' ) ).toEqual( [ [ false ] ] );
		} );
	} );

	const validationTestStubs = {
		SubjectEditor: SubjectEditorStub,
		SchemaEditorDialog: true,
		SummaryAction: SummaryActionStub,
	};

	describe( 'ValidationFailedError handling', () => {
		it( 'flows server violations down to child inputs on ValidationFailedError', async () => {
			const violation: SubjectViolation = {
				propertyName: 'name',
				code: 'required',
				args: [],
				severity: 'error',
				valuePartIndex: null,
			};
			const onSave = vi.fn().mockRejectedValue( new ValidationFailedError( [ violation ] ) );
			const wrapper = mountComponent( true, validationTestStubs, onSave );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await flushPromises();

			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			const passedViolations = wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) as SubjectViolation[];
			expect( passedViolations ).toHaveLength( 1 );
			expect( passedViolations[ 0 ].propertyName ).toBe( 'name' );
			expect( passedViolations[ 0 ].code ).toBe( 'required' );
		} );

		it( 'keeps dialog open on ValidationFailedError', async () => {
			const violation: SubjectViolation = {
				propertyName: 'name',
				code: 'required',
				args: [],
				severity: 'error',
				valuePartIndex: null,
			};
			const onSave = vi.fn().mockRejectedValue( new ValidationFailedError( [ violation ] ) );
			const wrapper = mountComponent( true, validationTestStubs, onSave );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await flushPromises();

			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
		} );

		it( 'shows toast on ValidationFailedError', async () => {
			const violation: SubjectViolation = {
				propertyName: 'name',
				code: 'required',
				args: [],
				severity: 'error',
				valuePartIndex: null,
			};
			const onSave = vi.fn().mockRejectedValue( new ValidationFailedError( [ violation ] ) );
			const wrapper = mountComponent( true, validationTestStubs, onSave );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await flushPromises();

			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( ( mw.notify as Mock ).mock.calls ).toContainEqual( [
				expect.stringContaining( 'neowiki-subject-editor-validation-failed' ),
				{ type: 'error' },
			] );
		} );

		it( 'renders form-level banner for null-propertyName violation', async () => {
			const violation: SubjectViolation = {
				propertyName: null,
				code: 'schema-not-found',
				args: [ 'Person' ],
				severity: 'error',
				valuePartIndex: null,
			};
			const onSave = vi.fn().mockRejectedValue( new ValidationFailedError( [ violation ] ) );
			const wrapper = mountComponent( true, validationTestStubs, onSave );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await flushPromises();

			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( wrapper.find( '.ext-neowiki-violation-banners__list' ).exists() ).toBe( true );

			const passedViolations = wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) as SubjectViolation[];
			expect( passedViolations ).toHaveLength( 1 );
			expect( passedViolations[ 0 ].propertyName ).toBeNull();
		} );

		it( 'splits banner violations by severity into an error and a warning message', async () => {
			// Anchored to a property the schema no longer has, so there is no field to
			// render it against and it lands in the banner.
			const errorViolation: SubjectViolation = {
				propertyName: 'name',
				code: 'type-mismatch',
				args: [ 'text', 'number' ],
				severity: 'error',
				valuePartIndex: null,
			};
			const warningViolation: SubjectViolation = {
				propertyName: null,
				code: 'schema-not-found',
				args: [ 'Person' ],
				severity: 'warning',
				valuePartIndex: null,
			};
			const onSave = vi.fn().mockRejectedValue(
				new ValidationFailedError( [ warningViolation, errorViolation ] ),
			);
			const wrapper = mountComponent( true, validationTestStubs, onSave );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			const banners = wrapper.findAllComponents( CdxMessage );
			expect( banners ).toHaveLength( 2 );
			expect( banners[ 0 ].props( 'type' ) ).toBe( 'error' );
			expect( banners[ 0 ].text() ).toContain( 'neowiki-field-type-mismatch' );
			expect( banners[ 1 ].props( 'type' ) ).toBe( 'warning' );
			expect( banners[ 1 ].text() ).toContain( 'neowiki-field-schema-not-found' );
		} );

		it( 'does not treat a warning-only dry-run result as blocking the save', async () => {
			useSubjectStore().validateSubjectUpdate = vi.fn().mockResolvedValue( [ {
				propertyName: null,
				code: 'schema-not-found',
				args: [ 'Person' ],
				severity: 'warning',
				valuePartIndex: null,
			} ] );
			const onSave = vi.fn().mockResolvedValue( undefined );
			const wrapper = mountComponent( true, validationTestStubs, onSave );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( onSave ).toHaveBeenCalledTimes( 1 );
			expect( wrapper.emitted( 'update:open' )?.[ 0 ] ).toEqual( [ false ] );
		} );

		it( 'drops the matching entry on clear-server-violation event from child', async () => {
			const violation: SubjectViolation = {
				propertyName: 'name',
				code: 'required',
				args: [],
				severity: 'error',
				valuePartIndex: null,
			};
			const onSave = vi.fn().mockRejectedValue( new ValidationFailedError( [ violation ] ) );
			const wrapper = mountComponent( true, validationTestStubs, onSave );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await flushPromises();

			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( ( wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) as SubjectViolation[] ) ).toHaveLength( 1 );

			await wrapper.findComponent( SubjectEditor ).vm.$emit(
				'clear-server-violation',
				{ propertyName: 'name', valuePartIndex: null },
			);
			await flushPromises();

			const passedViolations = wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) as SubjectViolation[];
			expect( passedViolations ).toHaveLength( 0 );
		} );

		it( 'falls back to existing generic-error path for non-ValidationFailedError throws', async () => {
			const onSave = vi.fn().mockRejectedValue( new Error( 'Boom' ) );
			const wrapper = mountComponent( true, validationTestStubs, onSave );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await flushPromises();

			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( ( mw.notify as Mock ).mock.calls ).toContainEqual( [
				'Boom',
				expect.objectContaining( {
					title: expect.stringContaining( 'neowiki-subject-editor-error' ),
					type: 'error',
				} ),
			] );
		} );
	} );

	describe( 'EditConflictError handling', () => {
		const theirs = newSubject( {
			id: mockSubject.getId().text,
			label: 'Their label',
			schemaName: 'TestSchema',
			pageIdentifiers: unresolvedPage(),
			revisionId: 43,
		} );

		async function mountAndSaveIntoAConflict( {
			onSave = vi.fn().mockRejectedValue( new EditConflictError( rootSubjectId ) ),
			getSubjectForEditing = vi.fn().mockResolvedValue( theirs ),
			yourLabel,
		}: { onSave?: Mock; getSubjectForEditing?: Mock; yourLabel?: string } = {} ): Promise<VueWrapper> {
			const subjectRepository = new StubSubjectRepository( [] );
			subjectRepository.getSubjectForEditing = getSubjectForEditing;
			const wrapper = mountComponent(
				true,
				validationTestStubs,
				onSave,
				mockSchema,
				{ [ Service.SubjectRepository ]: subjectRepository },
			);
			await flushPromises();

			if ( yourLabel !== undefined ) {
				( wrapper.findComponent( SubjectEditPane ).vm as unknown as SubjectEditPaneExposes ).setLabel( yourLabel );
			}
			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await flushPromises();
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			return wrapper;
		}

		function editInTheFormButton( wrapper: VueWrapper ): DOMWrapper<HTMLButtonElement> {
			return wrapper.findAll( 'button' ).find(
				( button ) => button.text().includes( 'neowiki-subject-editor-edit-conflict-edit-in-form' ),
			)!;
		}

		async function chooseForLabel( wrapper: VueWrapper, choice: Choice ): Promise<void> {
			const editor = wrapper.findComponent( EditConflictEditor );
			const label = ( editor.props( 'conflict' ) as EditConflict ).bothChanged.find( ( change ) => change.kind === 'label' );
			await editor.vm.$emit( 'choose', label?.key, choice );
		}

		async function saveAgain( wrapper: VueWrapper ): Promise<void> {
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();
		}

		it( 'says the Subject changed while it was being edited, and stays open', async () => {
			const wrapper = await mountAndSaveIntoAConflict();

			expect( wrapper.text() ).toContain( 'neowiki-subject-editor-edit-conflict-title' );
			expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
		} );

		it( 'shows the changes in place of the form', async () => {
			const wrapper = await mountAndSaveIntoAConflict();

			expect( wrapper.findComponent( EditConflictEditor ).exists() ).toBe( true );
			expect( wrapper.findComponent( EditorPanes ).isVisible() ).toBe( false );
		} );

		it( 'holds Save back until a value is chosen for each field both changed', async () => {
			const wrapper = await mountAndSaveIntoAConflict( { yourLabel: 'My label' } );

			expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( true );

			await chooseForLabel( wrapper, 'yours' );
			await flushPromises();

			expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( false );
		} );

		it( 'saves the value chosen beside their other changes, on their revision', async () => {
			const onSave = vi.fn()
				.mockRejectedValueOnce( new EditConflictError( rootSubjectId ) )
				.mockResolvedValue( undefined );
			const wrapper = await mountAndSaveIntoAConflict( { onSave, yourLabel: 'My label' } );
			await chooseForLabel( wrapper, 'theirs' );
			await flushPromises();

			await saveAgain( wrapper );

			const saved = onSave.mock.calls[ 1 ][ 0 ] as SubjectEdit;
			expect( saved.label ).toBe( 'Their label' );
			expect( saved.baseRevisionId ).toBe( 43 );
		} );

		it( 'puts their changes into the form, ready to save, on Edit in the form', async () => {
			const wrapper = await mountAndSaveIntoAConflict();

			await editInTheFormButton( wrapper ).trigger( 'click' );
			await flushPromises();

			expect( ( wrapper.findComponent( SubjectEditPane ).props( 'subject' ) as Subject ).getLabel() ).toBe( 'Their label' );
			expect( wrapper.findComponent( EditConflictEditor ).exists() ).toBe( false );
			expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( false );
		} );

		it( 'reads the Subjects the choices point at before showing them', async () => {
			const fetched = vi.spyOn( useSubjectStore(), 'getOrFetchSubject' ).mockResolvedValue( theirs );
			editorStatementsBySchema = { TestSchema: [ ...newRelationStatements( 'Product', 's22222222222222' ) ] };

			await mountAndSaveIntoAConflict( { getSubjectForEditing: vi.fn().mockResolvedValue( newSubject( {
				id: rootSubjectId,
				label: 'Test Subject',
				schemaName: 'TestSchema',
				pageIdentifiers: unresolvedPage(),
				statements: newRelationStatements( 'Product', 's33333333333333' ),
				revisionId: 43,
			} ) ) } );

			expect( fetched.mock.calls.map( ( [ id ] ) => id.text ) ).toContain( 's33333333333333' );
		} );

		it( 'leaves unread the Dependent Subjects of yours their version lacks, which the wiki cannot answer for', async () => {
			const added = 's44444444444444';
			const fetched = vi.spyOn( useSubjectStore(), 'getOrFetchSubject' ).mockResolvedValue( theirs );
			editorStatementsBySchema = { TestSchema: [ ...newRelationStatements( 'Product', added ) ] };
			editorDependentSubjectsBySchema = { TestSchema: [ newSubject( { id: added, label: null, schemaName: 'Attendance' } ) ] };

			await mountAndSaveIntoAConflict( { getSubjectForEditing: vi.fn().mockResolvedValue( newSubject( {
				id: rootSubjectId,
				label: 'Test Subject',
				schemaName: 'TestSchema',
				pageIdentifiers: unresolvedPage(),
				statements: newRelationStatements( 'Product', 's33333333333333' ),
				revisionId: 43,
			} ) ) } );

			expect( fetched.mock.calls.map( ( [ id ] ) => id.text ) ).toEqual( [ 's33333333333333' ] );
		} );

		it( 'asks again about a field changed once more while the choices were being saved', async () => {
			const onSave = vi.fn()
				.mockRejectedValueOnce( new EditConflictError( rootSubjectId ) )
				.mockRejectedValueOnce( new EditConflictError( rootSubjectId ) )
				.mockResolvedValue( undefined );
			const getSubjectForEditing = vi.fn()
				.mockResolvedValueOnce( theirs )
				.mockResolvedValue( newSubject( {
					id: rootSubjectId,
					label: 'Newer label',
					schemaName: 'TestSchema',
					pageIdentifiers: unresolvedPage(),
					revisionId: 44,
				} ) );
			const wrapper = await mountAndSaveIntoAConflict( { onSave, getSubjectForEditing, yourLabel: 'My label' } );
			await chooseForLabel( wrapper, 'yours' );
			await flushPromises();

			await saveAgain( wrapper );

			expect( onSave ).toHaveBeenCalledTimes( 2 );
			expect( ( wrapper.findComponent( EditConflictEditor ).props( 'conflict' ) as EditConflict ).bothChanged ).toHaveLength( 1 );
		} );

		it( 'writes onto their version without asking when nothing needs a choice', async () => {
			const onSave = vi.fn()
				.mockRejectedValueOnce( new EditConflictError( rootSubjectId ) )
				.mockResolvedValue( undefined );

			await mountAndSaveIntoAConflict( { onSave } );

			expect( onSave ).toHaveBeenCalledTimes( 2 );
			expect( ( onSave.mock.calls[ 1 ][ 0 ] as SubjectEdit ).baseRevisionId ).toBe( 43 );
		} );

		it( 'keeps a Dependent Subject added in the editor new once the choices go into the form', async () => {
			const added = 's44444444444444';
			editorStatementsBySchema = { TestSchema: [ new Statement(
				new PropertyName( 'Attendance' ),
				'relation',
				new RelationValue( [ newRelation( 'r44444444444444', added ) ] ),
			) ] };
			editorDependentSubjectsBySchema = { TestSchema: [ newSubject( { id: added, label: null, schemaName: 'Attendance' } ) ] };
			const wrapper = await mountAndSaveIntoAConflict( { yourLabel: 'My label' } );
			await chooseForLabel( wrapper, 'yours' );
			await flushPromises();

			await editInTheFormButton( wrapper ).trigger( 'click' );
			await flushPromises();

			expect( wrapper.findComponent( SubjectEditPane ).props( 'unsavedTargetIds' ) ).toContain( added );
		} );

		it( 'says so when their version cannot be loaded', async () => {
			vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
			await mountAndSaveIntoAConflict( { getSubjectForEditing: vi.fn().mockRejectedValue( new Error( 'network down' ) ) } );

			expect( ( mw.notify as Mock ).mock.calls ).toContainEqual( [
				expect.stringContaining( 'neowiki-subject-editor-load-error' ),
				{ type: 'error' },
			] );
		} );

		it( 'lets the user save again when their version cannot be loaded', async () => {
			// The Subject may have been deleted meanwhile: the other panes must not stay unsaveable.
			vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
			const wrapper = await mountAndSaveIntoAConflict( { getSubjectForEditing: vi.fn().mockRejectedValue( new Error( 'gone' ) ) } );

			expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( false );
		} );

		it( 'drops the conflict when the editor opens again', async () => {
			const wrapper = await mountAndSaveIntoAConflict();

			await wrapper.setProps( { open: false } );
			await wrapper.setProps( { open: true } );
			await flushPromises();

			expect( wrapper.text() ).not.toContain( 'neowiki-subject-editor-edit-conflict-title' );
		} );
	} );

	describe( 'Server-driven dry-run validation', () => {
		const dryRunViolation: SubjectViolation = {
			propertyName: 'name',
			code: 'max-length',
			args: [ 5 ],
			severity: 'error',
			valuePartIndex: null,
		};

		it( 'surfaces dry-run violations on blur after an edit', async () => {
			const validate = vi.fn().mockResolvedValue( [ dryRunViolation ] );
			useSubjectStore().validateSubjectUpdate = validate;
			const wrapper = mountComponent( true, validationTestStubs );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'focusout' );
			await flushPromises();

			expect( validate ).toHaveBeenCalledWith(
				mockSubject.getId(),
				mockSubject.getLabel(),
				expect.any( StatementList ),
			);
			const passed = wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) as SubjectViolation[];
			expect( passed ).toHaveLength( 1 );
			expect( passed[ 0 ].propertyName ).toBe( 'name' );
		} );

		it( 'runs the dry-run before saving so its violations surface inline', async () => {
			useSubjectStore().validateSubjectUpdate = vi.fn().mockResolvedValue( [ dryRunViolation ] );
			// onSave never resolves, so the dialog stays open and we can inspect
			// the violations produced by the pre-save flush.
			const onSave = vi.fn().mockReturnValue( new Promise<void>( () => {
				// Intentionally never settles.
			} ) );
			const wrapper = mountComponent( true, validationTestStubs, onSave );
			await flushPromises();

			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			const passed = wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) as SubjectViolation[];
			expect( passed ).toHaveLength( 1 );
			expect( passed[ 0 ].propertyName ).toBe( 'name' );
		} );

		it( 'keeps editing working when the dry-run validation fails', async () => {
			useSubjectStore().validateSubjectUpdate = vi.fn().mockRejectedValue( new Error( 'network down' ) );
			const wrapper = mountComponent( true, validationTestStubs );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'focusout' );
			await flushPromises();

			const passed = wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) as SubjectViolation[];
			expect( passed ).toHaveLength( 0 );
		} );

		it( 'surfaces required violations from the dry-run; an existing subject flags missing required', async () => {
			const requiredViolation: SubjectViolation = {
				propertyName: 'name', code: 'required', args: [], severity: 'error', valuePartIndex: null,
			};
			useSubjectStore().validateSubjectUpdate = vi.fn().mockResolvedValue( [ requiredViolation ] );
			const wrapper = mountComponent( true, validationTestStubs );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'focusout' );
			await flushPromises();

			const passed = wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) as SubjectViolation[];
			expect( passed ).toEqual( [ requiredViolation ] );
		} );

		it( 'validates on open so an existing subject\'s violations surface without an edit', async () => {
			const existingViolation: SubjectViolation = {
				propertyName: 'name', code: 'required', args: [], severity: 'error', valuePartIndex: null,
			};
			const validate = vi.fn().mockResolvedValue( [ existingViolation ] );
			useSubjectStore().validateSubjectUpdate = validate;

			const wrapper = mountComponent( true, validationTestStubs );
			await flushPromises();

			// No @change / @focusout: the dialog validated the existing subject on open.
			expect( validate ).toHaveBeenCalled();
			const passed = wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) as SubjectViolation[];
			expect( passed ).toEqual( [ existingViolation ] );
		} );

		it( 'drops a violation the schema saved through the nested schema editor resolves', async () => {
			const validate = vi.fn().mockResolvedValue( [ dryRunViolation ] );
			useSubjectStore().validateSubjectUpdate = validate;
			const wrapper = mountComponent( true, validationTestStubs );
			await flushPromises();
			expect( wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) ).toEqual( [ dryRunViolation ] );
			await openSchemaEditor( wrapper );
			validate.mockResolvedValue( [] );

			wrapper.findComponent( SchemaEditorDialog ).vm.$emit( 'saved', schemaWithProperty( 'name' ) );
			await flushPromises();

			expect( wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) ).toEqual( [] );
		} );

		it( 'surfaces a violation the schema saved through the nested schema editor introduces', async () => {
			const validate = vi.fn().mockResolvedValue( [] );
			useSubjectStore().validateSubjectUpdate = validate;
			const wrapper = mountComponent( true, validationTestStubs );
			await flushPromises();
			expect( wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) ).toEqual( [] );
			await openSchemaEditor( wrapper );
			validate.mockResolvedValue( [ dryRunViolation ] );

			wrapper.findComponent( SchemaEditorDialog ).vm.$emit( 'saved', schemaWithProperty( 'name' ) );
			await flushPromises();

			expect( wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) ).toEqual( [ dryRunViolation ] );
		} );

		it( 'leaves a schema change alone while the dialog is closed', async () => {
			const validate = vi.fn().mockResolvedValue( [] );
			useSubjectStore().validateSubjectUpdate = validate;
			const wrapper = mountComponent( true, validationTestStubs );
			await flushPromises();
			await wrapper.setProps( { open: false } );
			validate.mockClear();

			await wrapper.setProps( { schema: schemaWithProperty( 'nickname' ) } );
			await flushPromises();

			expect( validate ).not.toHaveBeenCalled();
		} );
	} );

	describe( 'Unparseable field input', () => {
		it( 'does not save while a field holds text that cannot be turned into a value', async () => {
			const onSave = vi.fn().mockResolvedValue( undefined );
			const wrapper = mountComponent( false, validationTestStubs, onSave );
			await flushPromises();
			editorSaveBlocker = { propertyName: 'Score', message: 'neowiki-field-invalid-number' };

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( onSave ).not.toHaveBeenCalled();
			expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
			expect( mw.notify ).toHaveBeenCalledTimes( 1 );
			expect( mw.notify ).toHaveBeenCalledWith(
				'neowiki-field-invalid-number',
				{ title: 'Score', type: 'error' },
			);
		} );

		// The message comes from the field that is holding the text, so any input can
		// report one; a gate that reused the number-specific message would misreport it.
		it( 'names the offending field in the blocked-save notification', async () => {
			const wrapper = mountComponent( false, validationTestStubs );
			await flushPromises();
			editorSaveBlocker = { propertyName: 'Score', message: 'whatever the field shows' };

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( mw.notify ).toHaveBeenCalledWith(
				'whatever the field shows',
				{ title: 'Score', type: 'error' },
			);
		} );

		it( 'saves once the text parses again', async () => {
			const onSave = vi.fn().mockResolvedValue( undefined );
			const wrapper = mountComponent( false, validationTestStubs, onSave );
			await flushPromises();
			editorSaveBlocker = { propertyName: 'Score', message: 'neowiki-field-invalid-number' };
			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			editorSaveBlocker = null;
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( onSave ).toHaveBeenCalledTimes( 1 );
		} );

		it( 'still runs the pre-save dry-run, so the other fields report alongside the invalid number', async () => {
			const otherViolation: SubjectViolation = {
				propertyName: 'name', code: 'required', args: [], severity: 'error', valuePartIndex: null,
			};
			const onSave = vi.fn().mockResolvedValue( undefined );
			const wrapper = mountComponent( false, validationTestStubs, onSave );
			await flushPromises();

			useSubjectStore().validateSubjectUpdate = vi.fn().mockResolvedValue( [ otherViolation ] );
			editorSaveBlocker = { propertyName: 'Score', message: 'neowiki-field-invalid-number' };
			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( onSave ).not.toHaveBeenCalled();
			expect( wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) ).toEqual( [ otherViolation ] );
		} );
	} );

	describe( 'Errors that block saving', () => {
		beforeEach( () => {
			wikiConfig.wgNeoWikiEnforceValidation = true;
		} );

		async function editAndValidate( wrapper: VueWrapper ): Promise<void> {
			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'focusout' );
			await flushPromises();
		}

		it( 'disables save while the form shows an error the edit introduces', async () => {
			useSubjectStore().validateSubjectUpdate = vi.fn().mockResolvedValue( [ introducedError( 'name' ) ] );
			const wrapper = mountComponent( true, validationTestStubs );
			await flushPromises();

			await editAndValidate( wrapper );

			expect( saveDisabled( wrapper ) ).toBe( true );
		} );

		it( 'keeps save enabled for an error the Subject already had', async () => {
			useSubjectStore().validateSubjectUpdate = vi.fn().mockResolvedValue( [ storedError( 'name' ) ] );
			const wrapper = mountComponent( true, validationTestStubs );
			await flushPromises();

			await editAndValidate( wrapper );

			expect( saveDisabled( wrapper ) ).toBe( false );
		} );

		it( 'keeps save enabled for an error the edit introduces on a wiki that does not enforce validation', async () => {
			wikiConfig.wgNeoWikiEnforceValidation = false;
			useSubjectStore().validateSubjectUpdate = vi.fn().mockResolvedValue( [ introducedError( 'name' ) ] );
			const wrapper = mountComponent( true, validationTestStubs );
			await flushPromises();

			await editAndValidate( wrapper );

			expect( saveDisabled( wrapper ) ).toBe( false );
		} );

		it( 'disables save while a field holds text that cannot be turned into a value', async () => {
			const wrapper = mountComponent( true, validationTestStubs );
			await flushPromises();
			editorSaveBlocker = { propertyName: 'Score', message: 'neowiki-field-invalid-number' };

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );

			expect( saveDisabled( wrapper ) ).toBe( true );
		} );

		// Save is still enabled when the click lands before the edit's validation has come back.
		it( 'writes nothing when the validation the save waits for finds an error the edit introduces', async () => {
			useSubjectStore().validateSubjectUpdate = vi.fn()
				.mockResolvedValueOnce( [] )
				.mockResolvedValue( [ introducedError( 'name' ) ] );
			const onSave = vi.fn().mockResolvedValue( undefined );
			const wrapper = mountComponent( true, validationTestStubs, onSave );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( onSave ).not.toHaveBeenCalled();
			expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
			expect( ( mw.notify as Mock ).mock.calls ).toContainEqual( [
				expect.stringContaining( 'neowiki-subject-editor-validation-failed' ),
				{ type: 'error' },
			] );
		} );
	} );

	function titleText( wrapper: VueWrapper ): string {
		return wrapper.find( '.ext-neowiki-editable-text__text' ).text();
	}

	// What a host's template ref reaches: only what the dialog exposes, where the wrapper's own vm
	// reaches every binding of its script.
	function exposedToHost( wrapper: VueWrapper ): Record<string, unknown> {
		return proxyRefs( ( wrapper.vm.$ as ComponentInternalInstance ).exposed ?? {} );
	}

	async function editLabel( wrapper: VueWrapper, value: string ): Promise<void> {
		await wrapper.find( 'button[aria-label="neowiki-subject-editor-rename"]' ).trigger( 'click' );
		const input = wrapper.find( '.ext-neowiki-editable-text input' );
		await input.setValue( value );
		await pressOn( input, 'Enter' );
	}

	describe( 'Label editing', () => {
		it( 'shows the current label as the dialog title', async () => {
			const wrapper = mountComponent( false, validationTestStubs );
			await flushPromises();

			expect( titleText( wrapper ) ).toBe( 'Test Subject' );
		} );

		it( 'enables save after the label is edited', async () => {
			const wrapper = mountComponent( false, validationTestStubs );
			await flushPromises();

			await editLabel( wrapper, 'Renamed Subject' );

			expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( false );
		} );

		it( 'saves the subject with the edited label', async () => {
			const onSave = vi.fn().mockResolvedValue( undefined );
			const wrapper = mountComponent( false, validationTestStubs, onSave );
			await flushPromises();

			await editLabel( wrapper, 'Renamed Subject' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( ( onSave.mock.calls[ 0 ][ 0 ] as SubjectEdit ).label ).toBe( 'Renamed Subject' );
		} );

		it( 'trims the label on save', async () => {
			const onSave = vi.fn().mockResolvedValue( undefined );
			const wrapper = mountComponent( false, validationTestStubs, onSave );
			await flushPromises();

			await editLabel( wrapper, '  Renamed Subject  ' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( ( onSave.mock.calls[ 0 ][ 0 ] as SubjectEdit ).label ).toBe( 'Renamed Subject' );
		} );

		it( 'saves without a label when the label is blanked', async () => {
			const onSave = vi.fn().mockResolvedValue( undefined );
			const wrapper = mountComponent( false, validationTestStubs, onSave );
			await flushPromises();

			await editLabel( wrapper, '   ' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( ( onSave.mock.calls[ 0 ][ 0 ] as SubjectEdit ).label ).toBeNull();
		} );

		// PUT replaces the whole Subject, so an untouched label has to be sent back verbatim.
		// Sending the placeholder instead, or nothing at all, silently wipes every stored label.
		it( 'sends the stored label back unchanged when only a statement was edited', async () => {
			const onSave = vi.fn().mockResolvedValue( undefined );
			const wrapper = mountComponent( false, validationTestStubs, onSave );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( ( onSave.mock.calls[ 0 ][ 0 ] as SubjectEdit ).label ).toBe( 'Test Subject' );
		} );

		it( 'keeps a label-less subject label-less when only a statement was edited', async () => {
			const onSave = vi.fn().mockResolvedValue( undefined );
			const wrapper = mountComponent( false, validationTestStubs, onSave );
			await wrapper.setProps( { subject: labellessSubject } );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( ( onSave.mock.calls[ 0 ][ 0 ] as SubjectEdit ).label ).toBeNull();
		} );

		it( 'names a label-less subject by its display name when the save succeeds', async () => {
			const onSave = vi.fn().mockResolvedValue( undefined );
			const wrapper = mountComponent( false, validationTestStubs, onSave );
			await wrapper.setProps( { subject: labellessSubject } );
			await flushPromises();

			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', '' );
			await flushPromises();

			expect( mw.notify ).toHaveBeenCalledWith(
				'neowiki-subject-editor-success' + labellessSubject.getDisplayName(),
				{ type: 'success' },
			);
		} );

		// Codex takes the dialog's accessible name from the title prop whenever a header slot
		// replaces the rendered title. It names the task, not a Subject: the dialog edits
		// several, and a name fixed at open would be wrong the moment another pane is shown.
		it( 'names the dialog after the task rather than after a subject', async () => {
			const wrapper = mountComponent(
				false, validationTestStubs, undefined, mockSchema, {}, labellessSubject,
			);
			await flushPromises();

			expect( wrapper.get( '.cdx-dialog' ).attributes( 'aria-label' ) )
				.toBe( 'neowiki-subject-editor-title' );
		} );

		it( 'sends no label to the dry-run validation once the label is blanked', async () => {
			const validate = vi.fn().mockResolvedValue( [] );
			useSubjectStore().validateSubjectUpdate = validate;
			const wrapper = mountComponent( false, validationTestStubs );
			await flushPromises();

			await editLabel( wrapper, '   ' );
			await flushPromises();

			const lastCall = validate.mock.calls[ validate.mock.calls.length - 1 ];
			expect( lastCall[ 1 ] ).toBeNull();
		} );

		it( 'sends the edited label trimmed to the dry-run validation', async () => {
			const validate = vi.fn().mockResolvedValue( [] );
			useSubjectStore().validateSubjectUpdate = validate;
			const wrapper = mountComponent( false, validationTestStubs );
			await flushPromises();

			await editLabel( wrapper, '  Renamed Subject  ' );
			await flushPromises();

			const lastCall = validate.mock.calls[ validate.mock.calls.length - 1 ];
			expect( lastCall[ 1 ] ).toBe( 'Renamed Subject' );
		} );

		it( 'closes the rename input on a blank commit, the label being optional', async () => {
			const wrapper = mountComponent( false, validationTestStubs );
			await flushPromises();

			await editLabel( wrapper, '' );
			await flushPromises();

			expect( wrapper.find( '.ext-neowiki-editable-text input' ).exists() ).toBe( false );
		} );

		it( 'follows the label when the host replaces the subject', async () => {
			const wrapper = mountComponent( false, validationTestStubs );
			await flushPromises();

			await wrapper.setProps( { subject: mockSubject.withLabel( 'Renamed Subject' ) } );
			await flushPromises();

			expect( titleText( wrapper ) ).toBe( 'Renamed Subject' );
		} );

		it( 'resets the label to the stored one when the dialog reopens', async () => {
			const wrapper = mountComponent( false, validationTestStubs );
			await flushPromises();

			await editLabel( wrapper, 'Renamed Subject' );
			await wrapper.setProps( { open: false } );
			await wrapper.setProps( { open: true } );
			await flushPromises();

			expect( titleText( wrapper ) ).toBe( 'Test Subject' );
		} );

		// For a host that follows the name the root is being given, read as a write reads it.
		it( 'reports the label typed for the root subject to its host', async () => {
			const wrapper = mountComponent( false, validationTestStubs );
			await flushPromises();

			await editLabel( wrapper, '  Renamed Subject  ' );

			expect( exposedToHost( wrapper ).rootLabel ).toBe( 'Renamed Subject' );
		} );
	} );

	describe( 'Where the dialog opens', () => {
		beforeEach( () => {
			useSubjectStore().validateSubject = vi.fn().mockResolvedValue( [] );
		} );

		// With a create handler, as every host passes one: it gives a relation field the create
		// options that open its menu on focus.
		function mountOpenOn(
			schema: Schema,
			{ rootIsNew = false, statements = [] }: { rootIsNew?: boolean; statements?: Statement[] } = {},
		): VueWrapper {
			return mountComponent(
				false, {}, undefined, schema, {}, mockSubject.withStatements( new StatementList( statements ) ),
				document.body, vi.fn(), { rootIsNew },
			);
		}

		function schemaStartingWith( first: Record<string, unknown> ): Schema {
			return newSchema( {
				title: 'TestSchema',
				description: 'A test schema',
				properties: new PropertyDefinitionList( [
					createPropertyDefinitionFromJson( 'First', first ),
					createPropertyDefinitionFromJson( 'Second', { type: TextType.typeName } ),
				] ),
			} );
		}

		function rootPanel( wrapper: VueWrapper ): Element {
			return wrapper.get( `#ext-neowiki-panel-${ rootSubjectId }` ).element;
		}

		// The hosts keep the dialog mounted once it has closed, so the next opening is not a mount.
		it( 'opens on the first field of a subject the wiki holds, each time it opens', async () => {
			const wrapper = mountOpenOn( schemaStartingWith( { type: TextType.typeName } ) );
			await vi.waitFor( () => expect( document.activeElement ).toBe( controlOf( wrapper, 'First', 'input' ) ) );

			await wrapper.setProps( { open: false } );
			await wrapper.setProps( { open: true } );

			await vi.waitFor( () => expect( document.activeElement ).toBe( controlOf( wrapper, 'First', 'input' ) ) );
		} );

		// In a browser the closing dialog stays on screen through its fade, and focus taken into it goes with it when it
		// is removed. jsdom removes it at once, so a panel of the same id stands in for it.
		it( 'leaves the focus where it was while the dialog of the last opening fades out', async () => {
			const opener = document.body.appendChild( document.createElement( 'button' ) );
			onTestFinished( () => opener.remove() );
			opener.focus();
			const wrapper = mountOpenOn( schemaStartingWith( { type: TextType.typeName } ) );
			await vi.waitFor( () => expect( document.activeElement ).toBe( controlOf( wrapper, 'First', 'input' ) ) );
			onTestFinished( holdNotices().restore );

			await wrapper.setProps( { open: false } );
			const fadingPanel = document.body.appendChild( document.createElement( 'div' ) );
			onTestFinished( () => fadingPanel.remove() );
			fadingPanel.id = `ext-neowiki-panel-${ rootSubjectId }`;
			fadingPanel.tabIndex = -1;
			await wrapper.setProps( { open: true } );
			await openingFocusPlaced();

			expect( document.activeElement ).toBe( opener );
		} );

		it( 'opens on the first field once the notices it waited for are in', async () => {
			const notices = holdNotices();
			onTestFinished( notices.restore );
			const wrapper = mountOpenOn( schemaStartingWith( { type: TextType.typeName } ) );
			await flushPromises();
			await openingFocusPlaced();

			notices.release( [] );

			await vi.waitFor( () => expect( document.activeElement ).toBe( controlOf( wrapper, 'First', 'input' ) ) );
		} );

		it( 'opens on a select field, whose menu waits to be asked for', async () => {
			const wrapper = mountOpenOn( schemaStartingWith( {
				type: 'select',
				options: [ { id: 'a', label: 'Active' } ],
			} ) );

			await vi.waitFor( () => expect( document.activeElement )
				.toBe( controlOf( wrapper, 'First', '[role="combobox"]' ) ) );
		} );

		it( 'opens on the pane rather than on a multi-value select holding values', async () => {
			const wrapper = mountOpenOn(
				schemaStartingWith( { type: 'select', multiple: true, options: [ { id: 'a', label: 'Active' } ] } ),
				{ statements: [ new Statement( new PropertyName( 'First' ), 'select', newStringValue( 'a' ) ) ] },
			);

			await vi.waitFor( () => expect( document.activeElement ).toBe( rootPanel( wrapper ) ) );
		} );

		it( 'opens on the pane rather than on a relation field, whose menu would open with it', async () => {
			const wrapper = mountOpenOn( schemaStartingWith( { type: 'relation', targetSchemas: [ 'Person' ] } ) );

			await vi.waitFor( () => expect( document.activeElement ).toBe( rootPanel( wrapper ) ) );
		} );

		it( 'opens on the pane for a schema without properties', async () => {
			const wrapper = mountOpenOn( mockSchema );

			await vi.waitFor( () => expect( document.activeElement ).toBe( rootPanel( wrapper ) ) );
		} );

		it( 'opens a subject being created on its label', async () => {
			const wrapper = mountOpenOn( schemaStartingWith( { type: TextType.typeName } ), { rootIsNew: true } );

			await vi.waitFor( () => expect( document.activeElement )
				.toBe( controlOf( wrapper, 'neowiki-subject-editor-label', 'input' ) ) );
		} );
	} );

	describe( 'Panes', () => {
		const personSchema = newSchema( {
			title: 'Person',
			description: 'A person',
			properties: new PropertyDefinitionList( [] ),
		} );

		// The module-wide mockSchema declares no relation and mockSubject stores no target, so no
		// navigator is rendered anywhere in "Panes" except where these two fixtures are passed.
		const relationRootSchema = newSchema( {
			title: 'TestSchema',
			description: 'A test schema',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'Colleague', { type: 'relation', targetSchemas: [ 'Person' ] } ),
			] ),
		} );

		function colleagueStatement( ...targetIds: string[] ): Statement {
			return new Statement(
				new PropertyName( 'Colleague' ),
				'relation',
				new RelationValue( targetIds.map( ( id ) => newRelation( undefined, id ) ) ),
			);
		}

		// mockSubject with the given Colleague targets stored.
		function rootSubjectWithTargets( ...targetIds: string[] ): Subject {
			return mockSubject.withStatements( new StatementList( [ colleagueStatement( ...targetIds ) ] ) );
		}

		const relationRootSubject = rootSubjectWithTargets( 's22222222222222' );

		// Through the list component rather than the root wrapper: the real Teleport moves the
		// dialog out of the wrapper's own element.
		function listRow( wrapper: VueWrapper, id: string ): Omit<DOMWrapper<Element>, 'exists'> {
			return wrapper.findComponent( OpenSubjectList )
				.get( `[data-mw-neowiki-subject-id="${ id }"]` );
		}

		function listHasRow( wrapper: VueWrapper, id: string ): boolean {
			const list = wrapper.findComponent( OpenSubjectList );
			return list.exists() && list.find( `[data-mw-neowiki-subject-id="${ id }"]` ).exists();
		}

		// In printed order, which is the order the subjects were opened in.
		function listedSubjectIds( wrapper: VueWrapper ): string[] {
			return wrapper.findComponent( OpenSubjectList ).findAll( '[role="option"]' )
				.map( ( row ) => row.attributes( 'data-mw-neowiki-subject-id' ) as string );
		}

		// Asserted false means "listed, and clean". A row that is not there at all is a different
		// failure — an unmounted pane loses unsaved work — so it throws rather than reading false.
		function listRowHasDot( wrapper: VueWrapper, id: string ): boolean {
			expect( listHasRow( wrapper, id ) ).toBe( true );
			return listRowStatus( wrapper, id ) === 'neowiki-subject-editor-unsaved';
		}

		function listRowBlocksSaving( wrapper: VueWrapper, id: string ): boolean {
			expect( listHasRow( wrapper, id ) ).toBe( true );
			return listRowStatus( wrapper, id ) === 'neowiki-subject-editor-save-blocked';
		}

		function listRowStatus( wrapper: VueWrapper, id: string ): string | null {
			return statusInWords( listRow( wrapper, id ) );
		}

		function listRowLabel( wrapper: VueWrapper, id: string ): string {
			return listRow( wrapper, id ).get( '.ext-neowiki-open-subject-list__name' ).text();
		}

		// The repository stub answers every request with one target, so two panes can carry the
		// same Subject: a pane is located by its panel, not by the Subject id it reports.
		// Parameterised on purpose: a bare VueWrapper widens SubjectEditPane's props away, which
		// narrows props( 'editedCopy' ) to never.
		function paneFor( wrapper: VueWrapper, id: string ): VueWrapper<InstanceType<typeof SubjectEditPane>> {
			return wrapper.find( `#ext-neowiki-panel-${ id }` ).findComponent( SubjectEditPane );
		}

		const paneStackStubs = saveButtonTestStubs;

		function targetSubject( id: string, label: string ): Subject {
			return newSubject( { id, label, schemaName: 'Person' } );
		}

		interface TargetReposMount {
			wrapper: VueWrapper;
			mockSubjectRepository: { getSubjectForEditing: Mock; mintSubjectId: Mock };
			mockSchemaRepository: { getSchema: Mock; findSchema: Mock };
			target: Subject;
		}

		type SaveHandler = ( edit: SubjectEdit, dependentSubjects: DependentSubjects, comment: string ) => Promise<boolean | void>;

		interface PaneStackOptions {
			onSave?: SaveHandler;
			rootSchema?: Schema;
			rootSubject?: Subject;
			stubs?: Record<string, any>;
			slots?: Record<string, string>;
		}

		function mountWithTargetRepos(
			onSave?: SaveHandler,
			stubOverrides: Record<string, any> = {},
			rootSchema: Schema = mockSchema,
			rootSubject: Subject = mockSubject,
			attachTo: Element | undefined = undefined,
			onCreate: Mock | undefined = undefined,
			extraProps: Record<string, unknown> = {},
			slots: Record<string, string> = {},
		): TargetReposMount {
			const target = targetSubject( 's22222222222222', 'Target subject' );
			const mockSubjectRepository = {
				getSubjectForEditing: vi.fn().mockResolvedValue( target ),
				// The real stub, so the ids these tests expect are the ones a Subject
				// repository actually mints.
				mintSubjectId: vi.fn( () => new StubSubjectRepository( [] ).mintSubjectId() ),
			};
			const mockSchemaRepository = {
				getSchema: vi.fn().mockResolvedValue( personSchema ),
				findSchema: vi.fn().mockResolvedValue( null ),
			};
			const wrapper = mountComponent(
				true,
				{ ...paneStackStubs, ...stubOverrides },
				onSave,
				rootSchema,
				{
					[ Service.SubjectRepository ]: mockSubjectRepository,
					[ Service.SchemaRepository ]: mockSchemaRepository,
				},
				rootSubject,
				attachTo,
				onCreate,
				extraProps,
				slots,
			);
			return { wrapper, mockSubjectRepository, mockSchemaRepository, target };
		}

		async function mountWithSecondPaneOpen(
			{ onSave, rootSchema, rootSubject, stubs = {}, slots = {} }: PaneStackOptions = {},
		): Promise<TargetReposMount> {
			const result = mountWithTargetRepos( onSave, stubs, rootSchema, rootSubject, undefined, undefined, {}, slots );
			await flushPromises();
			result.wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
			await flushPromises();
			return result;
		}

		// The last-opened target ends up on screen, so the root pane (index 0) is behind it.
		async function mountWithThreePanesOpen(
			{ onSave, rootSchema, rootSubject, stubs = {} }: PaneStackOptions = {},
		): Promise<TargetReposMount> {
			const result = mountWithTargetRepos( onSave, stubs, rootSchema, rootSubject );
			await flushPromises();
			result.wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
			await flushPromises();
			result.wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's33333333333333' ) );
			await flushPromises();
			return result;
		}

		async function makePaneDirty( wrapper: VueWrapper, paneIndex: number ): Promise<void> {
			wrapper.findAllComponents( SubjectEditPane )[ paneIndex ]
				.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await nextTick();
		}

		// Read off the prop: the SummaryAction stub renders nothing of its own.
		function footerTextOf( wrapper: VueWrapper ): string {
			return wrapper.findComponent( SummaryAction ).props( 'footerText' ) as string;
		}

		async function triggerSave( wrapper: VueWrapper, summary: string ): Promise<void> {
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', summary );
			await flushPromises();
		}

		// Every pane stays mounted behind v-show, so the one on screen is read off the panels.
		// From the inline style rather than isVisible(): jsdom's getComputedStyle serves a stale
		// answer once an element has been measured. Each pane is reached through its own component:
		// the real Teleport moves the dialog to the document body, where a query rooted at the
		// wrapper finds no panel.
		function visibleSubjectId( wrapper: VueWrapper ): string {
			const panel = wrapper.findAllComponents( SubjectEditPane )
				.map( ( pane ) => pane.element.closest( '[id^="ext-neowiki-panel-"]' ) )
				.find( ( element ) => element !== null &&
					!( element.getAttribute( 'style' ) ?? '' ).includes( 'display: none' ) );
			return ( panel?.id ?? '' ).replace( 'ext-neowiki-panel-', '' );
		}

		// Presses the row itself, so unlike selectInList below this fails when no row is
		// rendered: it tests reachability rather than the dialog's handler.
		async function clickListRow( wrapper: VueWrapper, id: string ): Promise<void> {
			await listRow( wrapper, id ).trigger( 'click' );
			await flushPromises();
		}

		async function selectInList( wrapper: VueWrapper, id: string ): Promise<void> {
			wrapper.findComponent( OpenSubjectList ).vm.$emit( 'select', new SubjectId( id ) );
			await flushPromises();
		}

		it( 'keeps every open subject mounted so unsaved values survive switching subject', async () => {
			const { wrapper } = await mountWithSecondPaneOpen();

			// Both panes exist even though one is on screen: the hidden one is v-show'd.
			expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 2 );
			expect( wrapper.find( `#ext-neowiki-panel-${ rootSubjectId }` ).attributes( 'style' ) )
				.toContain( 'display: none' );
		} );

		it( 'remembers the width of the list of open Subjects apart from other editors\' lists', async () => {
			const storage = { get: vi.fn( () => null ), set: vi.fn( () => true ) };
			const global = globalThis as unknown as { mw: Record<string, unknown> };
			global.mw = { ...global.mw, storage };
			const { wrapper } = await mountWithSecondPaneOpen();

			wrapper.findComponent( PaneDivider ).vm.$emit( 'resize', 400 );
			wrapper.findComponent( PaneDivider ).vm.$emit( 'commit' );
			await nextTick();

			expect( storage.set ).toHaveBeenCalledWith( 'neowiki-subject-editor-pane-size', '400' );
		} );

		it( 'shows a newly opened relation target', async () => {
			const { wrapper } = await mountWithSecondPaneOpen();

			expect( visibleSubjectId( wrapper ) ).toBe( 's22222222222222' );
		} );

		it( 'shows the id of a newly opened relation target beside the title', async () => {
			const { wrapper } = await mountWithSecondPaneOpen();

			expect( idBesideTitle( wrapper ) ).toBe( 's22222222222222' );
		} );

		it( 'shows the schema of a newly opened relation target beside the title', async () => {
			const { wrapper } = await mountWithSecondPaneOpen();

			expect( schemaBesideTitle( wrapper ) ).toBe( 'Person' );
		} );

		it( 'opens a second pane with the freshly fetched target subject', async () => {
			const { wrapper, mockSubjectRepository } = mountWithTargetRepos();
			await flushPromises();

			wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
			await flushPromises();

			expect( mockSubjectRepository.getSubjectForEditing ).toHaveBeenCalledTimes( 1 );
			expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 2 );
		} );

		it( 'does not duplicate a pane for an already-open subject', async () => {
			const { wrapper } = mountWithTargetRepos();
			await flushPromises();

			wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
			await flushPromises();
			wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
			await flushPromises();

			expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 2 );
		} );

		// The open-panes check above cannot catch this click: its pane does not exist yet.
		it( 'does not duplicate a pane when a second click lands while the target is still loading', async () => {
			const { wrapper, mockSubjectRepository, target } = mountWithTargetRepos();
			await flushPromises();
			let resolveFetch!: ( subject: Subject ) => void;
			mockSubjectRepository.getSubjectForEditing.mockImplementationOnce(
				() => new Promise( ( resolve ) => {
					resolveFetch = resolve;
				} ),
			);

			wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
			await nextTick();
			wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
			await nextTick();

			resolveFetch( target );
			await flushPromises();

			expect( mockSubjectRepository.getSubjectForEditing ).toHaveBeenCalledTimes( 1 );
			expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 2 );
		} );

		// teleport:false throughout: the teleport stub used elsewhere in this file re-creates
		// its subtree on every re-render of the teleporting component, where the real Teleport
		// patches in place. Under the stub these assertions would fail for a reason that cannot
		// occur outside the test.
		it( 'keeps the root pane\'s unsaved edit when a second pane is opened beside it', async () => {
			const onSave = vi.fn().mockResolvedValue( undefined );
			const { wrapper } = mountWithTargetRepos( onSave, { teleport: false } );
			await flushPromises();

			await makePaneDirty( wrapper, 0 );
			expect( ( wrapper.vm as any ).hasChanged ).toBe( true );

			wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
			await flushPromises();

			expect( ( wrapper.vm as any ).hasChanged ).toBe( true );

			await triggerSave( wrapper, '' );

			expect( onSave ).toHaveBeenCalledTimes( 1 );
			expect( ( onSave.mock.calls[ 0 ][ 0 ] as SubjectEdit ).id.text ).toBe( rootSubjectId );
		} );

		it( 'resets to a single visible pane for the new root when the host replaces the subject', async () => {
			const { wrapper } = await mountWithSecondPaneOpen();

			const newRoot = targetSubject( 's99999999999999', 'New root' );
			await wrapper.setProps( { subject: newRoot } );
			await flushPromises();

			expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 1 );
			const panel = wrapper.find( '#ext-neowiki-panel-s99999999999999' );
			expect( panel.exists() ).toBe( true );
			expect( panel.isVisible() ).toBe( true );
		} );

		it( 'shows the id of the subject chosen from the list beside the title', async () => {
			const { wrapper } = await mountWithSecondPaneOpen();

			await selectInList( wrapper, rootSubjectId );

			expect( idBesideTitle( wrapper ) ).toBe( rootSubjectId );
		} );

		// The real Teleport, because the stub remounts every pane whenever the dialog's header
		// changes, which choosing another subject does.
		it( 'switches the subject on screen when one is chosen from the list, keeping every pane mounted', async () => {
			const { wrapper } = await mountWithThreePanesOpen( {
				rootSchema: relationRootSchema,
				rootSubject: relationRootSubject,
				stubs: { teleport: false },
			} );
			expect( visibleSubjectId( wrapper ) ).toBe( 's33333333333333' );

			await selectInList( wrapper, rootSubjectId );

			expect( visibleSubjectId( wrapper ) ).toBe( rootSubjectId );
			expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 3 );
		} );

		it( 'keeps a child subject\'s edit when the root is opened and the child returned to', async () => {
			const { wrapper } = await mountWithSecondPaneOpen( {
				rootSchema: relationRootSchema,
				rootSubject: relationRootSubject,
				stubs: { teleport: false },
			} );
			( wrapper.findAllComponents( SubjectEditPane )[ 1 ].vm as any ).setLabel( 'Edited child' );
			await nextTick();

			await selectInList( wrapper, rootSubjectId );
			await selectInList( wrapper, 's22222222222222' );

			expect( visibleSubjectId( wrapper ) ).toBe( 's22222222222222' );
			expect( ( wrapper.findAllComponents( SubjectEditPane )[ 1 ].vm as any ).label )
				.toBe( 'Edited child' );
			expect( ( wrapper.vm as any ).hasChanged ).toBe( true );
		} );

		// The panes share one scroller, so a switch would otherwise show each Subject wherever the
		// one before it was scrolled to. The real Teleport, as the stub remounts every pane, and
		// the scroller with them, when the dialog's header changes.
		describe( 'Scroll position', () => {
			function formScroller( wrapper: VueWrapper ): Element {
				return wrapper.findComponent( SubjectEditPane ).element
					.closest( '.ext-neowiki-editor-panes__pane' ) as Element;
			}

			async function mountOnRootScrolledTo( scrollTop: number ): Promise<VueWrapper> {
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
					stubs: { teleport: false },
				} );
				await selectInList( wrapper, rootSubjectId );
				formScroller( wrapper ).scrollTop = scrollTop;

				return wrapper;
			}

			it( 'opens a Subject at its top, wherever the one before it was scrolled to', async () => {
				const wrapper = await mountOnRootScrolledTo( 300 );

				wrapper.findAllComponents( SubjectEditPane )[ 0 ]
					.vm.$emit( 'edit-relation-target', new SubjectId( 's33333333333333' ) );
				await flushPromises();

				expect( visibleSubjectId( wrapper ) ).toBe( 's33333333333333' );
				expect( formScroller( wrapper ).scrollTop ).toBe( 0 );
			} );

			it( 'returns to a Subject at the scroll position it was left at', async () => {
				const wrapper = await mountOnRootScrolledTo( 300 );
				await selectInList( wrapper, 's22222222222222' );
				formScroller( wrapper ).scrollTop = 100;

				await selectInList( wrapper, rootSubjectId );

				expect( formScroller( wrapper ).scrollTop ).toBe( 300 );
			} );

			// Where the focus goes: the Subject's first field.
			it( 'opens a Subject whose row is clicked at its top, wherever it was left', async () => {
				const wrapper = await mountOnRootScrolledTo( 300 );
				await selectInList( wrapper, 's22222222222222' );
				formScroller( wrapper ).scrollTop = 100;
				await selectInList( wrapper, rootSubjectId );

				await listRow( wrapper, 's22222222222222' ).trigger( 'click' );
				await flushPromises();

				expect( visibleSubjectId( wrapper ) ).toBe( 's22222222222222' );
				expect( formScroller( wrapper ).scrollTop ).toBe( 0 );
			} );

			async function mountWithSecondSubjectScrolled(): Promise<VueWrapper> {
				const wrapper = await mountOnRootScrolledTo( 0 );
				await selectInList( wrapper, 's22222222222222' );
				formScroller( wrapper ).scrollTop = 200;

				return wrapper;
			}

			async function expectSecondSubjectToOpenAtItsTop( wrapper: VueWrapper ): Promise<void> {
				wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
				await flushPromises();

				expect( visibleSubjectId( wrapper ) ).toBe( 's22222222222222' );
				expect( formScroller( wrapper ).scrollTop ).toBe( 0 );
			}

			it( 'forgets where a Subject was left once the dialog opens again', async () => {
				const wrapper = await mountWithSecondSubjectScrolled();
				await selectInList( wrapper, rootSubjectId );

				await wrapper.setProps( { open: false } );
				await wrapper.setProps( { open: true } );
				await flushPromises();

				await expectSecondSubjectToOpenAtItsTop( wrapper );
			} );

			it( 'forgets where a Subject was left once the host replaces the root', async () => {
				const wrapper = await mountWithSecondSubjectScrolled();

				await wrapper.setProps( { subject: labellessSubject } );
				await flushPromises();

				await expectSecondSubjectToOpenAtItsTop( wrapper );
			} );
		} );

		it( 'shows the unsaved dot on a dirty subject and not on a clean one', async () => {
			useSubjectStore().setSubject( targetSubject( 's22222222222222', 'Target subject' ) );
			const { wrapper } = await mountWithSecondPaneOpen( {
				rootSchema: relationRootSchema,
				rootSubject: relationRootSubject,
			} );
			await makePaneDirty( wrapper, 1 );
			await flushPromises();

			expect( listRowHasDot( wrapper, 's22222222222222' ) ).toBe( true );
			expect( listRowHasDot( wrapper, rootSubjectId ) ).toBe( false );
		} );

		it( 'shows the unsaved dot on the root subject too', async () => {
			useSubjectStore().setSubject( targetSubject( 's22222222222222', 'Target subject' ) );
			const { wrapper } = await mountWithSecondPaneOpen( {
				rootSchema: relationRootSchema,
				rootSubject: relationRootSubject,
			} );
			await makePaneDirty( wrapper, 0 );
			await flushPromises();

			expect( listRowHasDot( wrapper, rootSubjectId ) ).toBe( true );
		} );

		// Save is disabled for every open Subject, so the row says which one is holding it.
		it( 'marks the Subject whose errors block saving in the navigator', async () => {
			wikiConfig.wgNeoWikiEnforceValidation = true;
			useSubjectStore().validateSubjectUpdate = vi.fn( ( id: SubjectId ) =>
				Promise.resolve( id.text === 's22222222222222' ? [ introducedError( 'Name' ) ] : [] ) );
			useSubjectStore().setSubject( targetSubject( 's22222222222222', 'Target subject' ) );
			const { wrapper } = await mountWithSecondPaneOpen( {
				rootSchema: relationRootSchema,
				rootSubject: relationRootSubject,
			} );
			await makePaneDirty( wrapper, 0 );
			await makePaneDirty( wrapper, 1 );

			wrapper.findAllComponents( SubjectEditPane )[ 1 ].findComponent( SubjectEditor ).vm.$emit( 'focusout' );
			await flushPromises();

			expect( listRowBlocksSaving( wrapper, 's22222222222222' ) ).toBe( true );
			expect( listRowBlocksSaving( wrapper, rootSubjectId ) ).toBe( false );
		} );

		it( 'notifies and adds no pane when the target cannot be loaded', async () => {
			const { wrapper, mockSubjectRepository } = mountWithTargetRepos();
			await flushPromises();
			mockSubjectRepository.getSubjectForEditing.mockRejectedValue( new Error( 'Error fetching subject' ) );

			wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
			await flushPromises();

			expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 1 );
			expect( mw.notify ).toHaveBeenCalledWith( 'neowiki-subject-editor-target-load-error', { type: 'error' } );
		} );

		describe( 'Multi-pane save', () => {
			it( 'saves each dirty pane once, in order, and skips clean panes', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountWithSecondPaneOpen( { onSave } );

				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, 'my summary' );

				expect( onSave ).toHaveBeenCalledTimes( 2 );
				expect( ( onSave.mock.calls[ 0 ][ 0 ] as SubjectEdit ).id.text ).toBe( rootSubjectId );
				expect( ( onSave.mock.calls[ 1 ][ 0 ] as SubjectEdit ).id.text ).toBe( 's22222222222222' );
			} );

			it( 'does not call onSave for a clean pane', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountWithSecondPaneOpen( { onSave } );

				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, '' );

				expect( onSave ).toHaveBeenCalledTimes( 1 );
				expect( ( onSave.mock.calls[ 0 ][ 0 ] as SubjectEdit ).id.text ).toBe( 's22222222222222' );
			} );

			it( 'notifies success with the saved pane\'s own label when only that pane was dirty', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const { wrapper, target } = await mountWithSecondPaneOpen( { onSave } );

				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, '' );

				expect( ( mw.notify as Mock ).mock.calls ).toContainEqual( [
					'neowiki-subject-editor-success' + target.getDisplayName(),
					{ type: 'success' },
				] );
			} );

			// The root is left clean here, so a toast naming it would name a Subject not written.
			it( 'counts the subjects written when several panes were saved', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountWithThreePanesOpen( { onSave } );

				await makePaneDirty( wrapper, 1 );
				await makePaneDirty( wrapper, 2 );
				await triggerSave( wrapper, '' );

				expect( onSave ).toHaveBeenCalledTimes( 2 );
				expect( ( mw.notify as Mock ).mock.calls ).toContainEqual( [
					'neowiki-subject-editor-success-multiple2',
					{ type: 'success' },
				] );
			} );

			it( 'routes a 422 into the failing pane, keeps the dialog open, and stops the sequence', async () => {
				const violation: SubjectViolation = {
					propertyName: 'Name', code: 'value-too-long', args: [], severity: 'error', valuePartIndex: null,
				};
				const onSave = vi.fn()
					.mockResolvedValueOnce( undefined )
					.mockRejectedValueOnce( new ValidationFailedError( [ violation ] ) );
				const { wrapper } = await mountWithSecondPaneOpen( { onSave } );

				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, '' );

				expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
				const secondPaneEditor = wrapper.findAllComponents( SubjectEditPane )[ 1 ].findComponent( SubjectEditor );
				expect( secondPaneEditor.props( 'serverViolations' ) ).toEqual( [ violation ] );
			} );

			// A refusal names the Subject in a toast that vanishes; the pane it refers to has to
			// be the one left on screen, whatever the refusal was.
			it( 'brings a background pane on screen when its write is refused for a reason other than validation', async () => {
				const onSave = vi.fn()
					.mockResolvedValueOnce( undefined )
					.mockRejectedValueOnce( new Error( 'Boom' ) );
				const { wrapper, target } = await mountWithSecondPaneOpen( { onSave, stubs: { teleport: false } } );
				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );
				await selectInList( wrapper, mockSubject.getId().text );
				expect( visibleSubjectId( wrapper ) ).toBe( mockSubject.getId().text );

				await triggerSave( wrapper, '' );

				expect( visibleSubjectId( wrapper ) ).toBe( target.getId().text );
			} );

			it( 'retry after partial failure only re-saves the still-dirty pane', async () => {
				const onSave = vi.fn()
					.mockResolvedValueOnce( undefined )
					.mockRejectedValueOnce( new ValidationFailedError( [] ) )
					.mockResolvedValueOnce( undefined );
				const { wrapper } = await mountWithSecondPaneOpen( { onSave } );

				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, '' );
				await triggerSave( wrapper, '' );

				expect( onSave ).toHaveBeenCalledTimes( 3 );
				expect( ( onSave.mock.calls[ 2 ][ 0 ] as SubjectEdit ).id.text ).toBe( 's22222222222222' );
			} );

			// The loop harvests every dirty pane up front and marks each one clean as its write
			// lands, so anything typed meanwhile would be reverted and unguarded, and a second
			// Save would write the not-yet-reset panes again.
			describe( 'while a save is in flight', () => {
				function deferredSave(): { onSave: Mock; settle: ( error?: Error ) => void } {
					let resolveSave!: () => void;
					let rejectSave!: ( error: Error ) => void;
					const onSave = vi.fn( () => new Promise<void>( ( resolve, reject ) => {
						resolveSave = resolve;
						rejectSave = reject;
					} ) );
					return { onSave, settle: ( error?: Error ) => error === undefined ? resolveSave() : rejectSave( error ) };
				}

				function content( wrapper: VueWrapper ): Omit<DOMWrapper<Element>, 'exists'> {
					return wrapper.get( '.ext-neowiki-subject-editor-dialog__content' );
				}

				it( 'ignores a second Save', async () => {
					const { onSave, settle } = deferredSave();
					const { wrapper } = await mountWithSecondPaneOpen( { onSave } );
					await makePaneDirty( wrapper, 0 );

					await triggerSave( wrapper, '' );
					await triggerSave( wrapper, '' );
					settle();
					await flushPromises();

					expect( onSave ).toHaveBeenCalledTimes( 1 );
				} );

				it( 'reports the Save button disabled', async () => {
					const { onSave, settle } = deferredSave();
					const { wrapper } = await mountWithSecondPaneOpen( { onSave, stubs: { teleport: false } } );
					await makePaneDirty( wrapper, 0 );

					await triggerSave( wrapper, '' );
					expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( true );

					settle( new Error( 'Boom' ) );
					await flushPromises();
					expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( false );
				} );

				// The header's close button sits outside both inert regions, so this early
				// return is the only thing between a mid-write click and a discard
				// confirmation raised over Subjects the loop is still writing.
				it( 'ignores the close button while a save is writing', async () => {
					const { onSave } = deferredSave();
					const { wrapper } = await mountWithSecondPaneOpen( { onSave } );
					await makePaneDirty( wrapper, 0 );
					await triggerSave( wrapper, '' );

					await pressHeaderClose( wrapper );

					expect( wrapper.findComponent( CloseConfirmationDialog ).props( 'open' ) ).toBe( false );
					expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
				} );

				// The Schema editor is handed the root's Schema, so a nested pane's badge must
				// not open it or it would edit a Schema the reader did not point at.
				it( 'does not open the schema editor from a nested pane', async () => {
					const { wrapper } = await mountWithSecondPaneOpen();

					const event = new MouseEvent( 'click', { button: 0, bubbles: true, cancelable: true } );
					schemaBadge( wrapper ).element.dispatchEvent( event );
					await flushPromises();

					expect( event.defaultPrevented ).toBe( false );
					expect( schemaEditorOpen( wrapper ) ).toBe( false );
				} );

				it( 'loads no Schema editor code when the pointer reaches a nested pane\'s badge', async () => {
					const { wrapper } = await mountWithSecondPaneOpen();

					pointerReaches( schemaBadge( wrapper ).element );
					await flushPromises();

					expect( loadSchemaEditor ).not.toHaveBeenCalled();
				} );

				it( 'opens no Schema editor once its code arrives after a nested pane came on screen', async () => {
					const { wrapper } = mountWithTargetRepos();
					await flushPromises();

					clickSchemaBadge( wrapper );
					wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
					await lazyComponentsRendered();

					expect( schemaEditorOpen( wrapper ) ).toBe( false );
				} );

				// The header is outside the form's inert part, so a host's actions there are handed the save's
				// progress to freeze themselves with.
				it( 'puts the host\'s start actions in its header, frozen until the save settles', async () => {
					const { onSave, settle } = deferredSave();
					const { wrapper } = await mountWithSecondPaneOpen( { onSave, slots: {
						'start-actions': '<template #start-actions="{ saving }"><button class="host-action" :disabled="saving">Back</button></template>',
					} } );
					await makePaneDirty( wrapper, 0 );
					const action = (): HTMLButtonElement => wrapper.get<HTMLButtonElement>( '.ext-neowiki-dialog-header .host-action' ).element;

					await triggerSave( wrapper, '' );
					expect( action().disabled ).toBe( true );

					settle( new Error( 'Boom' ) );
					await flushPromises();
					expect( action().disabled ).toBe( false );
				} );

				it( 'makes the form inert until the save settles', async () => {
					const { onSave, settle } = deferredSave();
					const { wrapper } = await mountWithSecondPaneOpen( { onSave } );
					await makePaneDirty( wrapper, 0 );

					await triggerSave( wrapper, '' );
					expect( content( wrapper ).attributes( 'inert' ) ).toBeDefined();

					settle( new Error( 'Boom' ) );
					await flushPromises();
					expect( content( wrapper ).attributes( 'inert' ) ).toBeUndefined();
				} );

				// Outside the form, so not frozen with it.
				it( 'makes the schema badge inert until the save settles', async () => {
					const { onSave, settle } = deferredSave();
					const { wrapper } = await mountWithSecondPaneOpen( { onSave } );
					await makePaneDirty( wrapper, 0 );

					await triggerSave( wrapper, '' );
					expect( schemaBadge( wrapper ).attributes( 'inert' ) ).toBeDefined();

					settle( new Error( 'Boom' ) );
					await flushPromises();
					expect( schemaBadge( wrapper ).attributes( 'inert' ) ).toBeUndefined();
				} );
			} );

			it( 'asks for close confirmation when the dirty pane is not the one on screen', async () => {
				const { wrapper } = await mountWithThreePanesOpen();
				await makePaneDirty( wrapper, 0 );

				await pressHeaderClose( wrapper );

				expect( wrapper.findComponent( CloseConfirmationDialog ).props( 'open' ) ).toBe( true );
			} );

			it( 'brings a background pane on screen when its ValidationFailedError is caught', async () => {
				const violation: SubjectViolation = {
					propertyName: 'Name', code: 'value-too-long', args: [], severity: 'error', valuePartIndex: null,
				};
				// Panes are saved in panes.value order, so the first mock response is the root's.
				const onSave = vi.fn()
					.mockRejectedValueOnce( new ValidationFailedError( [ violation ] ) )
					.mockResolvedValueOnce( undefined );
				const { wrapper } = await mountWithThreePanesOpen( { onSave } );

				expect( visibleSubjectId( wrapper ) ).not.toBe( rootSubjectId );

				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, '' );

				expect( visibleSubjectId( wrapper ) ).toBe( rootSubjectId );
				expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
				expect( onSave ).toHaveBeenCalledTimes( 1 );
				const rootPaneEditor = wrapper.findAllComponents( SubjectEditPane )[ 0 ].findComponent( SubjectEditor );
				expect( rootPaneEditor.props( 'serverViolations' ) ).toEqual( [ violation ] );
			} );

			it( 'writes nothing when a later pane holds text that cannot be turned into a value', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountWithSecondPaneOpen( { onSave } );

				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );
				editorSaveBlockerBySchema = {
					Person: { propertyName: 'Score', message: 'neowiki-field-invalid-number' },
				};

				await triggerSave( wrapper, '' );

				expect( onSave ).not.toHaveBeenCalled();
				expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
				expect( mw.notify ).toHaveBeenCalledWith(
					'neowiki-field-invalid-number',
					{ title: 'Score', type: 'error' },
				);
			} );

			// The gate runs across every dirty pane before any write, so a toast could otherwise name
			// a field on a form the user cannot see.
			it( 'shows the pane whose text cannot be turned into a value when it is off screen', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountWithThreePanesOpen( { onSave } );
				// Both targets are on Person, so keying the unreadable field by schema names the root.
				await makePaneDirty( wrapper, 0 );
				editorSaveBlockerBySchema = {
					TestSchema: { propertyName: 'Score', message: 'neowiki-field-invalid-number' },
				};
				expect( visibleSubjectId( wrapper ) ).toBe( 's33333333333333' );

				await triggerSave( wrapper, '' );

				expect( onSave ).not.toHaveBeenCalled();
				expect( visibleSubjectId( wrapper ) ).toBe( rootSubjectId );
			} );

			it( 'shows the pane the validation before the save finds an introduced error on when it is off screen', async () => {
				wikiConfig.wgNeoWikiEnforceValidation = true;
				const onSave = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountWithThreePanesOpen( { onSave } );
				useSubjectStore().validateSubjectUpdate = vi.fn( ( id: SubjectId ) =>
					Promise.resolve( id.text === rootSubjectId ? [ introducedError( 'name' ) ] : [] ) );
				await makePaneDirty( wrapper, 0 );
				expect( visibleSubjectId( wrapper ) ).toBe( 's33333333333333' );

				await triggerSave( wrapper, '' );

				expect( onSave ).not.toHaveBeenCalled();
				expect( visibleSubjectId( wrapper ) ).toBe( rootSubjectId );
			} );
		} );

		describe( 'Written subjects', () => {
			it( 'clears the unsaved dot on a written subject and keeps the failed one\'s', async () => {
				useSubjectStore().setSubject( targetSubject( 's22222222222222', 'Target subject' ) );
				// The root's form holds the relation its stored Subject holds, so the write still
				// reaches the target whose dot this test reads.
				editorStatementsBySchema = { TestSchema: [ colleagueStatement( 's22222222222222' ) ] };
				const onSave = vi.fn()
					.mockResolvedValueOnce( undefined )
					.mockRejectedValueOnce( new ValidationFailedError( [] ) );
				const { wrapper } = await mountWithSecondPaneOpen( {
					onSave,
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
				} );
				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );
				expect( listRowHasDot( wrapper, rootSubjectId ) ).toBe( true );

				await triggerSave( wrapper, '' );

				expect( listRowHasDot( wrapper, rootSubjectId ) ).toBe( false );
				expect( listRowHasDot( wrapper, 's22222222222222' ) ).toBe( true );
			} );

			// Were a written pane treated as settled, the user could not correct it without
			// reopening the whole dialog.
			it( 're-saves a written subject when it is edited again after a partial failure', async () => {
				const onSave = vi.fn()
					.mockResolvedValueOnce( undefined )
					.mockRejectedValueOnce( new ValidationFailedError( [] ) )
					.mockResolvedValue( undefined );
				const { wrapper } = await mountWithSecondPaneOpen( { onSave } );
				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, '' );

				await makePaneDirty( wrapper, 0 );
				await triggerSave( wrapper, '' );

				const retried = onSave.mock.calls.slice( 2 ).map( ( call ) => ( call[ 0 ] as SubjectEdit ).id.text );
				expect( retried ).toContain( rootSubjectId );
			} );

			it( 'keeps a change the server merged into a written subject when it is saved again after a partial failure', async () => {
				const onSave = vi.fn()
					.mockImplementationOnce( async ( written: SubjectEdit ) => {
						storeAsWritten( newSubject( { id: written.id.text, label: 'Renamed meanwhile', revisionId: 50 } ) );
					} )
					.mockRejectedValueOnce( new ValidationFailedError( [] ) )
					.mockResolvedValue( undefined );
				const { wrapper } = await mountWithSecondPaneOpen( { onSave } );
				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, '' );

				await makePaneDirty( wrapper, 0 );
				await triggerSave( wrapper, '' );

				const retriedRoot = onSave.mock.calls.slice( 2 ).find( ( call ) => ( call[ 0 ] as SubjectEdit ).id.text === rootSubjectId );
				expect( ( retriedRoot?.[ 0 ] as SubjectEdit ).label ).toBe( 'Renamed meanwhile' );
			} );

			it( 'leaves a subject it wrote before as typed when a later save fails on it', async () => {
				const onSave = vi.fn()
					.mockImplementationOnce( async ( written: SubjectEdit ) => {
						storeAsWritten( newSubject( { id: written.id.text, label: 'Stored', revisionId: 50 } ) );
					} )
					.mockRejectedValueOnce( new ValidationFailedError( [] ) )
					.mockRejectedValueOnce( new ValidationFailedError( [] ) );
				const { wrapper } = await mountWithSecondPaneOpen( { onSave } );
				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, '' );

				await editLabel( wrapper, 'Typed again' );
				await triggerSave( wrapper, '' );

				expect( ( paneFor( wrapper, rootSubjectId ).vm as any ).label ).toBe( 'Typed again' );
			} );

			it( 'judges the next conflict over a subject it wrote against what that write stored', async () => {
				const rootAt = ( label: string, revisionId: number ): Subject =>
					newSubject( { id: rootSubjectId, label, schemaName: 'TestSchema', pageIdentifiers: unresolvedPage(), revisionId } );
				const onSave = vi.fn()
					.mockRejectedValueOnce( new EditConflictError( rootSubjectId ) )
					.mockImplementationOnce( async () => {
						storeAsWritten( rootAt( 'Merged', 12 ) );
					} )
					.mockRejectedValueOnce( new ValidationFailedError( [] ) )
					.mockRejectedValueOnce( new EditConflictError( rootSubjectId ) )
					.mockResolvedValue( undefined );
				const { wrapper, mockSubjectRepository, target } = await mountWithSecondPaneOpen( { onSave, rootSubject: rootAt( 'Before', 10 ) } );
				const theirReads = [ rootAt( 'Theirs', 11 ), rootAt( 'Theirs', 13 ) ];
				mockSubjectRepository.getSubjectForEditing.mockImplementation( ( id: SubjectId ) =>
					Promise.resolve( id.text === rootSubjectId ? theirReads.shift() : target ) );
				// A conflict over the label, settled with theirs.
				await editLabel( wrapper, 'Mine' );
				await triggerSave( wrapper, '' );
				const editor = wrapper.findComponent( EditConflictEditor );
				const label = ( editor.props( 'conflict' ) as EditConflict ).bothChanged.find( ( change ) => change.kind === 'label' );
				await editor.vm.$emit( 'choose', label?.key, 'theirs' );
				// The root is written, stored with a rename the server merged in, and the second pane fails.
				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, '' );

				// A conflict in which only they changed the label since that write.
				await makePaneDirty( wrapper, 0 );
				await triggerSave( wrapper, '' );

				const rootWrites = onSave.mock.calls.map( ( call ) => call[ 0 ] as SubjectEdit ).filter( ( edit ) => edit.id.text === rootSubjectId );
				expect( rootWrites[ rootWrites.length - 1 ].label ).toBe( 'Theirs' );
			} );

			// A Subject may store no label (ADR 31), so what a blanked field writes is no label
			// rather than an empty one.
			it( 'writes a blanked label as no label, without blocking the save', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountWithThreePanesOpen( { onSave } );

				( wrapper.findAllComponents( SubjectEditPane )[ 1 ].vm as any ).setLabel( '   ' );
				await nextTick();
				await triggerSave( wrapper, '' );

				expect( onSave ).toHaveBeenCalledTimes( 1 );
				expect( ( onSave.mock.calls[ 0 ][ 0 ] as SubjectEdit ).id.text ).toBe( 's22222222222222' );
				expect( ( onSave.mock.calls[ 0 ][ 0 ] as SubjectEdit ).label ).toBeNull();
			} );

			// Leaves the dialog open with one pane written and one still dirty: the state each
			// reset below must clear.
			async function partiallySave( onSave: Mock ): Promise<VueWrapper> {
				const { wrapper } = await mountWithSecondPaneOpen( { onSave } );
				await editLabel( wrapper, 'Written root' );
				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, '' );

				expect( ( wrapper.vm as any ).hasChanged ).toBe( true );

				return wrapper;
			}

			function partialSaveHandler(): Mock {
				return vi.fn()
					.mockResolvedValueOnce( undefined )
					.mockRejectedValueOnce( new ValidationFailedError( [] ) );
			}

			it( 'starts clean when the host replaces the root subject', async () => {
				const wrapper = await partiallySave( partialSaveHandler() );

				await wrapper.setProps( { subject: targetSubject( 's99999999999999', 'New root' ) } );
				await flushPromises();
				// The old root, opened again as a target, is the fetched Subject and not the pane
				// the last session left behind.
				wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( rootSubjectId ) );
				await flushPromises();

				expect( ( wrapper.vm as any ).hasChanged ).toBe( false );
				expect( ( paneFor( wrapper, rootSubjectId ).vm as any ).label ).not.toBe( 'Written root' );
			} );

			it( 'starts clean when the dialog reopens', async () => {
				const wrapper = await partiallySave( partialSaveHandler() );

				await wrapper.setProps( { open: false } );
				await wrapper.setProps( { open: true } );
				await flushPromises();

				expect( ( wrapper.vm as any ).hasChanged ).toBe( false );
				expect( ( paneFor( wrapper, rootSubjectId ).vm as any ).label ).not.toBe( 'Written root' );
			} );
		} );

		describe( 'Partial save reporting', () => {
			function partialSaveLine( wrapper: VueWrapper ): DOMWrapper<Element> {
				return wrapper.find( '.ext-neowiki-subject-editor-dialog__partial-save' );
			}

			// By class rather than findComponent: the dialog renders other CdxMessages.
			function partialSaveMessage(
				wrapper: VueWrapper,
			): VueWrapper<InstanceType<typeof CdxMessage>> | undefined {
				return wrapper.findAllComponents( CdxMessage ).find( ( message ) =>
					message.classes().includes( 'ext-neowiki-subject-editor-dialog__partial-save' ) );
			}

			// The failure toast names only the Subject that failed, and then vanishes, while the
			// dialog stays open.
			it( 'reports how many subjects were written when a later one fails', async () => {
				const onSave = vi.fn()
					.mockResolvedValueOnce( undefined )
					.mockRejectedValueOnce( new ValidationFailedError( [] ) );
				const { wrapper } = await mountWithSecondPaneOpen( { onSave } );
				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );

				await triggerSave( wrapper, '' );

				expect( partialSaveLine( wrapper ).text() )
					.toBe( 'neowiki-subject-editor-partial-save12' );
				expect( partialSaveMessage( wrapper )?.props( 'type' ) ).toBe( 'warning' );
			} );

			// Two messages, not one slot they take turns in.
			it( 'leaves the note beside the save button to the scope of the next save', async () => {
				const onSave = vi.fn()
					.mockResolvedValueOnce( undefined )
					.mockRejectedValueOnce( new ValidationFailedError( [] ) );
				const { wrapper } = await mountWithThreePanesOpen( { onSave } );
				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );
				await makePaneDirty( wrapper, 2 );

				await triggerSave( wrapper, '' );

				// Two of the three are still dirty, and both targets are stored on one page.
				expect( footerTextOf( wrapper ) ).toBe( 'neowiki-subject-editor-save-scope21' );
			} );

			it( 'reports nothing when every subject was written', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountWithSecondPaneOpen( { onSave } );
				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );

				await triggerSave( wrapper, '' );

				expect( partialSaveLine( wrapper ).exists() ).toBe( false );
				expect( successToasts() ).toHaveLength( 1 );
				expect( wrapper.emitted( 'update:open' ) ).toEqual( [ [ false ] ] );
			} );

			it( 'clears the report when the next attempt starts', async () => {
				const onSave = vi.fn()
					.mockResolvedValueOnce( undefined )
					.mockRejectedValueOnce( new ValidationFailedError( [] ) );
				const { wrapper } = await mountWithSecondPaneOpen( { onSave } );
				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, '' );
				expect( partialSaveLine( wrapper ).text() )
					.toBe( 'neowiki-subject-editor-partial-save12' );

				( wrapper.findAllComponents( SubjectEditPane )[ 0 ].vm as any ).setLabel( '' );
				await nextTick();
				await triggerSave( wrapper, '' );

				expect( partialSaveLine( wrapper ).exists() ).toBe( false );
			} );
		} );

		describe( 'A Subject saved without a change', () => {
			function warning( wrapper: VueWrapper ): DOMWrapper<Element> {
				return wrapper.find( '.ext-neowiki-subject-editor-dialog__nothing-changed' );
			}

			async function saveChangingNothing( summary: string, onSave: Mock = vi.fn().mockResolvedValue( false ) ): Promise<VueWrapper> {
				const { wrapper } = mountWithTargetRepos( onSave );
				await flushPromises();
				await makePaneDirty( wrapper, 0 );
				await triggerSave( wrapper, summary );

				return wrapper;
			}

			it( 'warns that nothing was saved', async () => {
				const wrapper = await saveChangingNothing( 'a summary' );

				expect( warning( wrapper ).text() ).toBe( 'neowiki-subject-editor-nothing-changed' );
			} );

			it( 'leaves the dialog open, without a success message, when saved with a summary', async () => {
				const wrapper = await saveChangingNothing( 'a summary' );

				expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
				expect( successToasts() ).toHaveLength( 0 );
			} );

			it( 'closes the dialog with the success message when saved without a summary', async () => {
				const wrapper = await saveChangingNothing( '' );

				expect( wrapper.emitted( 'update:open' ) ).toEqual( [ [ false ] ] );
				expect( successToasts() ).toHaveLength( 1 );
			} );

			it( 'closes the dialog with the success message when the save handler answers nothing', async () => {
				const wrapper = await saveChangingNothing( 'a summary', vi.fn().mockResolvedValue( undefined ) );

				expect( wrapper.emitted( 'update:open' ) ).toEqual( [ [ false ] ] );
				expect( successToasts() ).toHaveLength( 1 );
			} );

			it( 'closes the dialog with the success message when an earlier attempt in the session changed another Subject', async () => {
				const onSave = vi.fn()
					.mockResolvedValueOnce( true )
					.mockRejectedValueOnce( new ValidationFailedError( [] ) )
					.mockResolvedValueOnce( false );
				const { wrapper } = await mountWithSecondPaneOpen( { onSave } );
				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, 'a summary' );

				await triggerSave( wrapper, 'a summary' );

				expect( wrapper.emitted( 'update:open' ) ).toEqual( [ [ false ] ] );
				expect( successToasts() ).toHaveLength( 1 );
			} );

			it( 'warns in a session that follows one whose save changed the Subject', async () => {
				const { wrapper } = mountWithTargetRepos( vi.fn().mockResolvedValueOnce( true ).mockResolvedValueOnce( false ) );
				await flushPromises();
				await makePaneDirty( wrapper, 0 );
				await triggerSave( wrapper, 'a summary' );
				await wrapper.setProps( { open: false } );
				await wrapper.setProps( { open: true } );
				await flushPromises();
				await makePaneDirty( wrapper, 0 );

				await triggerSave( wrapper, 'a summary' );

				expect( warning( wrapper ).exists() ).toBe( true );
			} );

			it( 'disables Save once it warns', async () => {
				const wrapper = await saveChangingNothing( 'a summary' );

				expect( saveDisabled( wrapper ) ).toBe( true );
			} );

			it( 'closes the dialog with the success message when another Subject saved with it changed', async () => {
				const onSave = vi.fn()
					.mockResolvedValueOnce( false )
					.mockResolvedValueOnce( true )
					.mockResolvedValueOnce( false );
				const { wrapper } = await mountWithThreePanesOpen( { onSave } );
				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );
				await makePaneDirty( wrapper, 2 );

				await triggerSave( wrapper, 'a summary' );

				expect( wrapper.emitted( 'update:open' ) ).toEqual( [ [ false ] ] );
				expect( successToasts() ).toHaveLength( 1 );
			} );

			it( 'takes the warning away when the next save starts', async () => {
				const onSave = vi.fn()
					.mockResolvedValueOnce( false )
					.mockRejectedValueOnce( new ValidationFailedError( [] ) );
				const wrapper = await saveChangingNothing( 'a summary', onSave );

				await makePaneDirty( wrapper, 0 );
				await triggerSave( wrapper, 'a summary' );

				expect( warning( wrapper ).exists() ).toBe( false );
			} );

			it( 'takes the warning away when the dialog reopens', async () => {
				const wrapper = await saveChangingNothing( 'a summary' );

				await wrapper.setProps( { open: false } );
				await wrapper.setProps( { open: true } );
				await flushPromises();

				expect( warning( wrapper ).exists() ).toBe( false );
			} );
		} );

		// An edit made on another Subject goes out with the Save, on that Subject's own page and
		// as its own revision. The note says so, and only when the screen does not.
		describe( 'Save scope', () => {
			// A root Subject that knows which page holds it, as the store's copy does.
			function rootOnPage( pageId: number, pageName: string ): Subject {
				return newSubject( {
					id: rootSubjectId,
					label: mockSubject.getLabel(),
					schemaName: 'TestSchema',
					pageIdentifiers: new PageIdentifiers( pageId, pageName ),
				} );
			}

			async function mountWithBothSubjectsOn( page: PageIdentifiers ): Promise<VueWrapper> {
				const { wrapper, mockSubjectRepository } = mountWithTargetRepos(
					undefined,
					{},
					mockSchema,
					newSubject( { id: rootSubjectId, schemaName: 'TestSchema', pageIdentifiers: page } ),
				);
				mockSubjectRepository.getSubjectForEditing.mockResolvedValue( newSubject( {
					id: 's22222222222222',
					schemaName: 'Person',
					pageIdentifiers: page,
				} ) );
				await flushPromises();
				wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
				await flushPromises();
				return wrapper;
			}

			it( 'says nothing while nothing is dirty', async () => {
				const { wrapper } = await mountWithSecondPaneOpen();

				expect( footerTextOf( wrapper ) ).toBe( '' );
			} );

			it( 'says nothing when the only dirty subject is the one on screen', async () => {
				const { wrapper } = await mountWithSecondPaneOpen();

				await makePaneDirty( wrapper, 1 );

				expect( footerTextOf( wrapper ) ).toBe( '' );
			} );

			it( 'says nothing on a subject-first wiki when the only dirty subject is the one on screen', async () => {
				wikiConfig.wgNeoWikiSubjectFirst = true;
				const { wrapper } = await mountWithSecondPaneOpen();

				await makePaneDirty( wrapper, 1 );

				expect( footerTextOf( wrapper ) ).toBe( '' );
			} );

			it( 'names the scope when the one dirty subject is not on screen', async () => {
				const { wrapper } = await mountWithSecondPaneOpen();

				await makePaneDirty( wrapper, 0 );

				expect( footerTextOf( wrapper ) ).toBe( 'neowiki-subject-editor-save-scope11' );
			} );

			// Two Subjects on one page are one revision, so the count follows the pages.
			it( 'counts two dirty subjects stored on one page as a single page', async () => {
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSubject: rootOnPage( 0, 'TestSubjectPage' ),
				} );

				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );

				expect( footerTextOf( wrapper ) ).toBe( 'neowiki-subject-editor-save-scope21' );
			} );

			it( 'counts dirty subjects stored on different pages separately', async () => {
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSubject: rootOnPage( 7, 'Another page' ),
				} );

				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );

				expect( footerTextOf( wrapper ) ).toBe( 'neowiki-subject-editor-save-scope22' );
			} );

			// Both on one page, so a page count would say 1 where the Subjects number 2.
			it( 'counts no pages on a subject-first wiki', async () => {
				wikiConfig.wgNeoWikiSubjectFirst = true;
				const wrapper = await mountWithBothSubjectsOn( new PageIdentifiers( 7, 'Shared page' ) );

				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );

				expect( footerTextOf( wrapper ) ).toBe( 'neowiki-subject-editor-save-scope-subject-first2' );
			} );

			it( 'counts each dirty subject without a resolved page as a page of its own', async () => {
				const wrapper = await mountWithBothSubjectsOn( unresolvedPage() );

				await makePaneDirty( wrapper, 0 );
				await makePaneDirty( wrapper, 1 );

				expect( footerTextOf( wrapper ) ).toBe( 'neowiki-subject-editor-save-scope22' );
			} );

			it( 'leaves a clean subject out of both counts', async () => {
				const { wrapper } = await mountWithThreePanesOpen( {
					rootSubject: rootOnPage( 7, 'Another page' ),
				} );

				await makePaneDirty( wrapper, 0 );

				expect( footerTextOf( wrapper ) ).toBe( 'neowiki-subject-editor-save-scope11' );
			} );
		} );

		// Switching the Subject on screen hides the pane the control that caused it sits in, so
		// nothing may be left holding focus inside a display:none subtree. Mounted into the
		// document throughout: a detached element cannot take focus at all.
		describe( 'Focus on navigation', () => {
			async function mountAttached(
				rootSchema: Schema,
				rootSubject: Subject,
				stubs: Record<string, unknown>,
			): Promise<TargetReposMount> {
				const mounted = mountWithTargetRepos(
					undefined, stubs, rootSchema, rootSubject, document.body,
				);
				await flushPromises();
				await openingFocusPlaced();
				return mounted;
			}

			async function openTargetFromForm( wrapper: VueWrapper, id: string ): Promise<void> {
				wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( id ) );
				await flushPromises();
			}

			it( 'focuses the first field of a subject a form opens', async () => {
				const { wrapper, mockSchemaRepository } = await mountAttached( mockSchema, mockSubject, { SubjectEditor: false } );
				mockSchemaRepository.getSchema.mockResolvedValue( schemaWithProperty( 'Born' ) );

				await openTargetFromForm( wrapper, 's22222222222222' );

				await vi.waitFor( () => expect( document.activeElement ).toBe( controlOf( wrapper, 'Born', 'input' ) ) );
			} );

			// As the listbox pattern expects: the row the reader chose stays the tab stop, so the
			// next Tab leaves the navigator rather than restarting inside it.
			it( 'leaves focus on the list when a row shows a subject', async () => {
				const { wrapper } = await mountAttached( relationRootSchema, relationRootSubject, { teleport: false } );
				await openTargetFromForm( wrapper, 's22222222222222' );
				const row = listRow( wrapper, rootSubjectId ).element as HTMLElement;
				row.focus();

				await selectInList( wrapper, rootSubjectId );

				expect( document.activeElement ).toBe( row );
			} );

			it( 'takes the focus into the fields of a subject whose row is clicked', async () => {
				const { wrapper, mockSchemaRepository } = await mountAttached( mockSchema, mockSubject, { SubjectEditor: false } );
				mockSchemaRepository.getSchema.mockResolvedValue( schemaWithProperty( 'Born' ) );
				await openTargetFromForm( wrapper, 's22222222222222' );
				await selectInList( wrapper, mockSubject.getId().text );
				( listRow( wrapper, mockSubject.getId().text ).element as HTMLElement ).focus();

				await listRow( wrapper, 's22222222222222' ).trigger( 'click' );
				await flushPromises();

				expect( document.activeElement ).toBe( controlOf( wrapper, 'Born', 'input' ) );
			} );

			it( 'leaves Escape in a subject\'s fields to the dialog while it is the only one open', async () => {
				installEscapeLayers();
				const { wrapper } = await mountAttached( schemaWithProperty( 'Born' ), mockSubject, { SubjectEditor: false } );
				( controlOf( wrapper, 'Born', 'input' ) as HTMLElement ).focus();
				const dialogKeyup = listenForDialogKeys();

				await pressKey( 'Escape' );

				expect( dialogKeyup ).toHaveBeenCalledTimes( 1 );
			} );

			it( 'goes back to the subject\'s row on Escape in its fields', async () => {
				installEscapeLayers();
				const { wrapper, mockSchemaRepository } = await mountAttached( mockSchema, mockSubject, { SubjectEditor: false } );
				mockSchemaRepository.getSchema.mockResolvedValue( schemaWithProperty( 'Born' ) );
				await openTargetFromForm( wrapper, 's22222222222222' );
				await vi.waitFor( () => expect( document.activeElement ).toBe( controlOf( wrapper, 'Born', 'input' ) ) );
				const dialogKeyup = listenForDialogKeys();

				await pressKey( 'Escape' );

				expect( document.activeElement ).toBe( listRow( wrapper, 's22222222222222' ).element );
				expect( dialogKeyup ).not.toHaveBeenCalled();
			} );

		} );

		it( 'reports the root subject\'s label to its host while another subject is on screen', async () => {
			const { wrapper } = await mountWithSecondPaneOpen();

			( wrapper.findAllComponents( SubjectEditPane )[ 1 ].vm as any ).setLabel( 'Edited child' );
			await nextTick();

			expect( exposedToHost( wrapper ).rootLabel ).toBe( 'Test Subject' );
		} );

		describe( 'Navigator', () => {
			// A relation-change event on the pane is the one path by which a pick or a clear reaches
			// the dialog. The root pane is found through the component tree, because a teleported
			// dialog puts its panel outside the wrapper's own element.
			async function setRootFormTargets( wrapper: VueWrapper, ...targetIds: string[] ): Promise<void> {
				editorStatementsBySchema = { TestSchema: [ colleagueStatement( ...targetIds ) ] };
				wrapper.findAllComponents( SubjectEditPane )[ 0 ]
					.findComponent( SubjectEditor ).vm.$emit( 'relation-change' );
				await flushPromises();

				// Every caller below asserts that something did NOT change, so a relation change
				// that never reached the dialog would satisfy all of them. Checked here once.
				expect( rootFormTargets( wrapper ) ).toEqual( targetIds );
			}

			// The root's relation targets as its own pane now holds them. Through the component
			// tree, not the panel's id: these callers run the real Teleport, which moves the
			// dialog out of the wrapper's own element.
			function rootFormTargets( wrapper: VueWrapper ): string[] {
				const statements = ( wrapper.findAllComponents( SubjectEditPane )[ 0 ].vm as any )
					.editedSubject.getStatements() as StatementList;

				if ( !statements.has( new PropertyName( 'Colleague' ) ) ) {
					return [];
				}

				const value = statements.get( new PropertyName( 'Colleague' ) ).value;
				return value instanceof RelationValue ?
					value.relations.map( ( relation ) => relation.target.text ) :
					[];
			}

			// Pointing at a Subject is not opening it: the panel would otherwise arrive under the
			// reader's cursor listing the one Subject they can already see.
			it( 'renders no navigator when the form picks a relation target', async () => {
				const { wrapper } = mountWithTargetRepos(
					undefined, { teleport: false }, relationRootSchema,
				);
				await flushPromises();

				await setRootFormTargets( wrapper, 's22222222222222' );

				expect( wrapper.findComponent( OpenSubjectList ).exists() ).toBe( false );
			} );

			// A pane holds its values in its inputs' own refs, so an unmount destroys unsaved work.
			// The gate flips as the second pane arrives, which is the only moment it can flip at all.
			it( 'unmounts no pane when a second subject brings the navigator in', async () => {
				const { wrapper } = mountWithTargetRepos(
					undefined, { teleport: false }, relationRootSchema, relationRootSubject,
				);
				await flushPromises();
				( wrapper.findComponent( SubjectEditPane ).vm as any ).setLabel( 'Edited root' );
				await nextTick();
				expect( wrapper.findComponent( OpenSubjectList ).exists() ).toBe( false );

				wrapper.findComponent( SubjectEditPane )
					.vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
				await flushPromises();

				expect( wrapper.findComponent( OpenSubjectList ).exists() ).toBe( true );
				expect( ( wrapper.findAllComponents( SubjectEditPane )[ 0 ].vm as any ).label )
					.toBe( 'Edited root' );
			} );

			// The list names the Subjects the dialog holds, so one Subject is a list of one: a
			// panel restating what the form beside it already says.
			it( 'renders no navigator while only the root subject is open, whatever it points at', async () => {
				const { wrapper } = mountWithTargetRepos(
					undefined, {}, relationRootSchema, relationRootSubject,
				);
				await flushPromises();

				expect( wrapper.findComponent( OpenSubjectList ).exists() ).toBe( false );
				// The second column is declared with the navigator, so without this the dialog
				// would hold a navigator-wide void open beside the form.
				expect( wrapper.find( '.cdx-dialog' ).classes() )
					.not.toContain( 'ext-neowiki-subject-editor-dialog--wide' );
			} );

			it( 'renders the navigator once a second subject is open', async () => {
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
				} );

				expect( wrapper.findComponent( OpenSubjectList ).exists() ).toBe( true );
			} );

			// The root's last target is cleared while the Subject it led to is still open and dirty.
			// That pane is still written on Save, so hiding the navigator would leave the user no way
			// to review or correct what the next Save writes.
			it( 'keeps the navigator when the last relation target is cleared while another subject is open', async () => {
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
					stubs: { teleport: false },
				} );
				( wrapper.findAllComponents( SubjectEditPane )[ 1 ].vm as any ).setLabel( 'Edited child' );
				await nextTick();
				await selectInList( wrapper, rootSubjectId );

				await setRootFormTargets( wrapper );

				expect( wrapper.findComponent( OpenSubjectList ).exists() ).toBe( true );
			} );

			it( 'keeps the dirty subject reachable once the relation that led to it is cleared', async () => {
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
					stubs: { teleport: false },
				} );
				( wrapper.findAllComponents( SubjectEditPane )[ 1 ].vm as any ).setLabel( 'Edited child' );
				await nextTick();
				await selectInList( wrapper, rootSubjectId );
				await setRootFormTargets( wrapper );

				await clickListRow( wrapper, 's22222222222222' );

				expect( visibleSubjectId( wrapper ) ).toBe( 's22222222222222' );
				expect( ( wrapper.findAllComponents( SubjectEditPane )[ 1 ].vm as any ).label )
					.toBe( 'Edited child' );
			} );

			// The list names the panes, so it needs nothing the dialog has not already got. A store
			// that never answers would leave a list built on fetched Subjects empty or unnamed.
			it( 'lists the open subjects by name while the subject store answers nothing', async () => {
				useSubjectStore().getOrFetchSubject = vi.fn( () => new Promise<never>( () => {
					// Intentionally left pending.
				} ) );

				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
					stubs: { teleport: false },
				} );

				expect( listedSubjectIds( wrapper ) ).toEqual( [ rootSubjectId, 's22222222222222' ] );
				expect( listRowLabel( wrapper, 's22222222222222' ) ).toBe( 'Target subject' );
			} );

			it( 'carries --wide once a second subject is open', async () => {
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
				} );

				expect( wrapper.find( '.cdx-dialog' ).classes() ).toContain( 'ext-neowiki-subject-editor-dialog--wide' );
			} );

			// The width follows the navigator's own gate.
			// A second open Subject holds the navigator on, and with it the width, however the
			// root's own relations end up.
			it( 'keeps --wide while a second subject is open without the root reaching one', async () => {
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
				} );

				await wrapper.setProps( { schema: mockSchema } );
				await flushPromises();

				expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 2 );
				expect( wrapper.find( '.cdx-dialog' ).classes() )
					.toContain( 'ext-neowiki-subject-editor-dialog--wide' );
			} );

			// Both hosts keep the dialog mounted after it closes, so a fetch started in one
			// opening settles in the next unless it is told which opening it belongs to.
			describe( 'A target fetch outliving its opening', () => {
				const TARGET_ID = 's22222222222222';

				function mountWithPendingTargetFetch(): TargetReposMount & { land: () => Promise<void> } {
					const mounted = mountWithTargetRepos();
					let resolveTarget!: ( subject: Subject ) => void;
					mounted.mockSubjectRepository.getSubjectForEditing.mockImplementation(
						() => new Promise( ( resolve ) => {
							resolveTarget = resolve;
						} ),
					);
					return {
						...mounted,
						land: async () => {
							resolveTarget( mounted.target );
							await flushPromises();
						},
					};
				}

				async function clickEditTarget( wrapper: VueWrapper ): Promise<void> {
					wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( TARGET_ID ) );
					await flushPromises();
				}

				it( 'does not open a pane in the next opening of the dialog', async () => {
					const { wrapper, land } = mountWithPendingTargetFetch();
					await flushPromises();
					await clickEditTarget( wrapper );

					await wrapper.setProps( { open: false } );
					await wrapper.setProps( { open: true } );
					await land();

					expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 1 );
					expect( visibleSubjectId( wrapper ) ).toBe( mockSubject.getId().text );
				} );

				it( 'does not open a pane under a root the host replaced', async () => {
					const { wrapper, land } = mountWithPendingTargetFetch();
					await flushPromises();
					await clickEditTarget( wrapper );

					const otherRoot = targetSubject( 's33333333333333', 'Other root' );
					await wrapper.setProps( { subject: otherRoot } );
					await land();

					expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 1 );
					expect( visibleSubjectId( wrapper ) ).toBe( otherRoot.getId().text );
				} );

				it( 'does not stand in for the same target clicked in the next opening', async () => {
					const { wrapper, mockSubjectRepository } = mountWithPendingTargetFetch();
					await flushPromises();
					await clickEditTarget( wrapper );

					await wrapper.setProps( { open: false } );
					await wrapper.setProps( { open: true } );
					await flushPromises();
					await clickEditTarget( wrapper );

					expect( mockSubjectRepository.getSubjectForEditing ).toHaveBeenCalledTimes( 2 );
				} );
			} );

			it( 'puts the form in the main pane, beside the navigator', async () => {
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
				} );

				const mainPane = ( wrapper.findComponent( EditorPanes ).vm as unknown as { mainPane: Element } ).mainPane;

				expect( mainPane.contains( wrapper.find( '.ext-neowiki-subject-editor-dialog__panels' ).element ) ).toBe( true );
				expect( mainPane.contains( wrapper.findComponent( OpenSubjectList ).element ) ).toBe( false );
			} );

			it( 'shows neither the navigator nor its divider while one Subject is open', async () => {
				const wrapper = mountComponent( false, {} );
				await flushPromises();

				expect( wrapper.findComponent( OpenSubjectList ).exists() ).toBe( false );
				expect( wrapper.findComponent( PaneDivider ).exists() ).toBe( false );
			} );

			// Every listed Subject is a pane already, so a choice is a switch and never a load.
			it( 'shows a chosen subject without fetching it again', async () => {
				const { wrapper, mockSubjectRepository } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
				} );
				mockSubjectRepository.getSubjectForEditing.mockClear();

				await selectInList( wrapper, rootSubjectId );

				expect( mockSubjectRepository.getSubjectForEditing ).not.toHaveBeenCalled();
				expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 2 );
				expect( visibleSubjectId( wrapper ) ).toBe( rootSubjectId );
			} );

			// Asserted on the rendered dot rather than on the unsavedIds prop: that prop restates
			// what the dialog already knows and says nothing about whether the list has a row to
			// hang the dot on.
			it( 'keeps the unsaved dot for a subject that is no longer on screen', async () => {
				useSubjectStore().setSubject( targetSubject( 's22222222222222', 'Target subject' ) );
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
					stubs: { teleport: false },
				} );
				await makePaneDirty( wrapper, 1 );

				await selectInList( wrapper, rootSubjectId );

				expect( visibleSubjectId( wrapper ) ).toBe( rootSubjectId );
				expect( listRowHasDot( wrapper, 's22222222222222' ) ).toBe( true );
			} );

			// The root stores no target here, so the open Subject is one nothing points at. It is
			// listed all the same: the list is the panes, not the relations between them.
			it( 'lists a subject the stored root does not point at, dot and all', async () => {
				useSubjectStore().setSubject( targetSubject( 's22222222222222', 'Target subject' ) );
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					stubs: { teleport: false },
				} );
				expect( listHasRow( wrapper, 's22222222222222' ) ).toBe( true );

				await makePaneDirty( wrapper, 1 );
				await flushPromises();

				expect( listRowHasDot( wrapper, 's22222222222222' ) ).toBe( true );
			} );

			// The relation is gone and the save still writes the Subject, so the row that leads to
			// it stays, dot and all.
			it( 'keeps the dot after the relation to an edited subject is removed from the form', async () => {
				useSubjectStore().setSubject( targetSubject( 's22222222222222', 'Target subject' ) );
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
				} );
				await makePaneDirty( wrapper, 1 );
				await flushPromises();
				expect( listRowHasDot( wrapper, 's22222222222222' ) ).toBe( true );

				// The harvest drops a statement with no value, so the form no longer links the target.
				await setRootFormTargets( wrapper, 's33333333333333' );

				expect( listRowHasDot( wrapper, 's22222222222222' ) ).toBe( true );
			} );

			// The live label lives on the pane, not on the copy the dialog harvests from it, which
			// is refreshed on relation changes alone.
			it( 'renames the root subject\'s row when it is renamed in the header', async () => {
				useSubjectStore().setSubject( targetSubject( 's22222222222222', 'Target subject' ) );
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
				} );
				expect( listRowLabel( wrapper, rootSubjectId ) ).toBe( 'Test Subject' );

				await editLabel( wrapper, 'Renamed Subject' );

				expect( listRowLabel( wrapper, rootSubjectId ) ).toBe( 'Renamed Subject' );
			} );

			// A cleared field means no label, not an empty one, so the node falls back to a name
			// rather than rendering a blank row the user cannot read or aim at.
			it( 'keeps a name on the root subject\'s row when its label is cleared', async () => {
				useSubjectStore().setSubject( targetSubject( 's22222222222222', 'Target subject' ) );
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
				} );

				await editLabel( wrapper, '' );

				expect( listRowLabel( wrapper, rootSubjectId ) ).toBe( 'Test Subject' );
			} );

			// A child Subject has no rename control of its own, but the pane that edits it already
			// owns its label.
			it( 'renames the row of a child subject its pane renames', async () => {
				useSubjectStore().setSubject( targetSubject( 's22222222222222', 'Target subject' ) );
				const { wrapper } = await mountWithSecondPaneOpen( {
					rootSchema: relationRootSchema,
					rootSubject: relationRootSubject,
				} );
				expect( listRowLabel( wrapper, 's22222222222222' ) ).toBe( 'Target subject' );

				( wrapper.findAllComponents( SubjectEditPane )[ 1 ].vm as any ).setLabel( 'Renamed child' );
				await nextTick();

				expect( listRowLabel( wrapper, 's22222222222222' ) ).toBe( 'Renamed child' );
			} );
		} );

		// The relation picker that offers creation is stubbed out of these tests, so the
		// injection it reads is driven directly: it is the whole contract between this dialog
		// and SubjectPicker.
		describe( 'Creating a relation target', () => {
			const CreationAwareSubjectEditorStub = {
				...SubjectEditorStub,
				setup( props: { schema?: Schema } ) {
					return {
						...SubjectEditorStub.setup( props ),
						subjectCreation: inject<SubjectCreation | null>( SubjectCreationKey, null ),
					};
				},
			};

			const hostPage = new PageIdentifiers( 42, 'Host page' );
			const otherPage = new PageIdentifiers( 77, 'Other page' );

			// What StubSubjectRepository mints for a single id.
			const mintedId = 'smintedAAAAAAA1';
			// Where a test needs to tell two drafts apart.
			const firstDraftId = 's1draftAAAAAAA1';
			const secondDraftId = 's1draftBBBBBBB1';

			// The schemas the drafts of these tests are edited against. Person carries a relation
			// of its own, so a draft can point at another draft; Employer ends the chain.
			const personCreationSchema = newSchema( {
				title: 'Person',
				description: 'A person',
				properties: new PropertyDefinitionList( [
					createPropertyDefinitionFromJson( 'Colleague', { type: 'relation', targetSchemas: [ 'Employer' ] } ),
				] ),
			} );
			const employerSchema = newSchema( { title: 'Employer', description: 'An employer', properties: new PropertyDefinitionList( [] ) } );
			const creationSchemas: Record<string, Schema> = {
				Person: personCreationSchema,
				Employer: employerSchema,
			};

			// mockSubject's page was not resolved, which leaves a Subject made beside it nowhere to be
			// stored. The tests that expect a draft to be created need a page.
			const rootOnHostPage = newSubject( {
				id: rootSubjectId,
				label: mockSubject.getLabel(),
				pageIdentifiers: hostPage,
			} );

			interface CreationMountOptions {
				onSave?: Mock;
				onCreate?: Mock;
				rootSubject?: Subject;
				extraProps?: Record<string, unknown>;
				attachTo?: Element;
			}

			function mountForCreation( {
				onSave, onCreate, rootSubject, extraProps, attachTo,
			}: CreationMountOptions = {} ): TargetReposMount {
				const mounted = mountWithTargetRepos(
					onSave ?? vi.fn().mockResolvedValue( undefined ),
					{ SubjectEditor: CreationAwareSubjectEditorStub },
					// Declares the relation a created draft is picked into, so a draft the
					// requesting field then holds is one the root really points at.
					relationRootSchema,
					rootSubject ?? rootOnHostPage,
					attachTo,
					onCreate ?? vi.fn().mockResolvedValue( undefined ),
					extraProps,
				);
				mounted.mockSchemaRepository.getSchema.mockImplementation(
					( name: string ) => Promise.resolve( creationSchemas[ name ] ?? personSchema ),
				);
				return mounted;
			}

			async function mountReadyForCreation(
				options: CreationMountOptions = {},
			): Promise<TargetReposMount> {
				const result = mountForCreation( options );
				await flushPromises();
				return result;
			}

			// Null where the host passed no create handler, which is what a field reading the
			// injection sees.
			function providedCreation( wrapper: VueWrapper ): SubjectCreation | null {
				return ( wrapper.findComponent( SubjectEditor ).vm as unknown as {
					subjectCreation: SubjectCreation | null;
				} ).subjectCreation;
			}

			interface CreateTargetOptions {
				label?: string | null;
				schemaName?: string;
			}

			async function createTarget(
				wrapper: VueWrapper,
				{ label = 'New colleague', schemaName = 'Person' }: CreateTargetOptions = {},
			): Promise<Subject | null> {
				const created = await providedCreation( wrapper )?.create( schemaName, label );
				await flushPromises();
				return created ?? null;
			}

			// What the stubbed editor of one pane reports its relation fields hold. Stands in for
			// the pick a picker records, which is what makes a draft something the session still
			// owes the wiki.
			async function reportsRelationTo(
				wrapper: VueWrapper, paneIndex: number, targetIds: readonly string[],
			): Promise<void> {
				const pane = wrapper.findAllComponents( SubjectEditPane )[ paneIndex ];
				const schemaName = ( pane.props( 'schema' ) as Schema ).getName();
				editorStatementsBySchema[ schemaName ] = targetIds.length === 0 ?
					[] :
					[ colleagueStatement( ...targetIds ) ];
				pane.findComponent( SubjectEditor ).vm.$emit( 'relation-change' );
				await nextTick();
			}

			// A creation the requesting field then holds, which is the only way a draft reaches
			// the wiki: one nothing points at is left behind on purpose.
			async function createReferencedTarget(
				wrapper: VueWrapper,
				{ from = 0, schemaName = 'Person' }: { from?: number; schemaName?: string } = {},
			): Promise<Subject | null> {
				const created = await createTarget( wrapper, { schemaName } );
				await reportsRelationTo(
					wrapper, from, created === null ? [] : [ created.getId().text ],
				);
				return created;
			}

			async function openStoredTarget( wrapper: VueWrapper ): Promise<void> {
				wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
				await flushPromises();
			}

			function subjectIdsPassedTo( handler: Mock ): string[] {
				return handler.mock.calls.map( ( call ) => ( call[ 0 ] as { id: SubjectId } ).id.text );
			}

			beforeEach( () => {
				// A Subject the server has never seen is validated as a creation, which the
				// panes of these tests do on mount; keep it off the network like the update
				// dry-run the outer setup stubs.
				useSubjectStore().validateSubject = vi.fn().mockResolvedValue( [] );
			} );

			it( 'offers no creation to the relation fields when the host cannot create subjects', async () => {
				const { wrapper } = mountWithTargetRepos(
					undefined,
					{ SubjectEditor: CreationAwareSubjectEditorStub },
					relationRootSchema,
					rootOnHostPage,
				);
				await flushPromises();

				expect( providedCreation( wrapper ) ).toBeNull();
			} );

			it( 'offers creation to the relation fields when the host can create subjects', async () => {
				const { wrapper } = await mountReadyForCreation();

				expect( typeof providedCreation( wrapper )?.create ).toBe( 'function' );
			} );

			it( 'answers with a draft carrying the minted id, the typed label and the requested schema', async () => {
				const { wrapper } = await mountReadyForCreation();

				const created = await createTarget( wrapper, { label: 'Ada Lovelace' } );

				expect( created?.getId().text ).toBe( mintedId );
				expect( created?.getLabel() ).toBe( 'Ada Lovelace' );
				expect( created?.getSchemaName() ).toBe( 'Person' );
			} );

			it( 'opens the created draft as a pane of its own', async () => {
				const { wrapper } = await mountReadyForCreation();

				await createTarget( wrapper );

				expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 2 );
				expect( wrapper.find( `#ext-neowiki-panel-${ mintedId }` ).exists() ).toBe( true );
			} );

			it( 'brings the created draft on screen', async () => {
				const { wrapper } = await mountReadyForCreation();

				await createTarget( wrapper );

				expect( visibleSubjectId( wrapper ) ).toBe( mintedId );
			} );

			it( 'focuses the label of the created draft', async () => {
				const { wrapper } = await mountReadyForCreation( { attachTo: document.body } );
				await openingFocusPlaced();

				await createTarget( wrapper );

				await vi.waitFor( () => expect( document.activeElement )
					.toBe( controlOf( wrapper, 'neowiki-subject-editor-label', 'input' ) ) );
			} );

			it( 'shows no id beside the title while the created draft is on screen', async () => {
				const { wrapper } = await mountReadyForCreation();

				await createTarget( wrapper );

				expect( idBesideTitle( wrapper ) ).toBeNull();
			} );

			it( 'edits the created draft against the schema it was asked for', async () => {
				const { wrapper, mockSchemaRepository } = await mountReadyForCreation();

				await createTarget( wrapper );

				expect( mockSchemaRepository.getSchema ).toHaveBeenCalledWith( 'Person' );
				expect( paneFor( wrapper, mintedId ).props( 'schema' ) ).toBe( personCreationSchema );
			} );

			it( 'renders the navigator once a target has been created', async () => {
				const { wrapper } = await mountReadyForCreation();
				expect( wrapper.findComponent( OpenSubjectList ).exists() ).toBe( false );

				await createTarget( wrapper );

				expect( wrapper.findComponent( OpenSubjectList ).exists() ).toBe( true );
			} );

			// Nobody has to type into a draft for the relation pointing at it to need something
			// to point at, so an untouched one still has to be written.
			it( 'enables Save for an untouched draft', async () => {
				const { wrapper } = await mountReadyForCreation();

				await createReferencedTarget( wrapper );

				expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( false );
			} );

			it( 'marks an untouched draft unsaved in the navigator', async () => {
				const { wrapper } = await mountReadyForCreation();

				await createReferencedTarget( wrapper );

				expect( listRowHasDot( wrapper, mintedId ) ).toBe( true );
			} );

			it( 'creates the draft with the id minted for it, on the page it was opened against', async () => {
				const onCreate = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountReadyForCreation( { onCreate } );

				await createReferencedTarget( wrapper );
				await triggerSave( wrapper, 'my summary' );

				expect( onCreate ).toHaveBeenCalledTimes( 1 );
				expect( ( onCreate.mock.calls[ 0 ][ 0 ] as Required<NewSubject> ).id.text ).toBe( mintedId );
				expect( callsTo( onCreate, 'create' )[ 0 ].pageId ).toBe( hostPage.getPageId() );
			} );

			it( 'creates the draft with the label typed into its pane', async () => {
				const onCreate = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountReadyForCreation( { onCreate } );

				await createReferencedTarget( wrapper );
				( wrapper.findAllComponents( SubjectEditPane )[ 1 ].vm as unknown as SubjectEditPaneExposes ).setLabel( 'Ada Lovelace' );
				await triggerSave( wrapper, 'my summary' );

				expect( ( onCreate.mock.calls[ 0 ][ 0 ] as NewSubject ).label ).toBe( 'Ada Lovelace' );
			} );

			// The host's create handler, after a draft was created from a stored target on the given
			// page and saved.
			async function createHandlerAfterDraftFromTargetOn( page: PageIdentifiers ): Promise<Mock> {
				const onCreate = vi.fn().mockResolvedValue( undefined );
				const { wrapper, mockSubjectRepository } = await mountReadyForCreation( { onCreate } );
				mockSubjectRepository.getSubjectForEditing.mockResolvedValue( newSubject( {
					id: 's22222222222222',
					label: 'Target subject',
					schemaName: 'Person',
					pageIdentifiers: page,
				} ) );
				await openStoredTarget( wrapper );

				await createReferencedTarget( wrapper, { from: 1 } );
				await triggerSave( wrapper, '' );

				return onCreate;
			}

			// The Subject whose relation is being filled in is the one the new Subject belongs
			// beside, and panes routinely span pages.
			it( 'creates the draft on the page of the subject being edited, not the dialog\'s root', async () => {
				const onCreate = await createHandlerAfterDraftFromTargetOn( otherPage );

				expect( callsTo( onCreate, 'create' ) ).toContainEqual( expect.objectContaining( { pageId: otherPage.getPageId() } ) );
			} );

			it( 'creates the draft on the root\'s page when the subject being edited has no resolved page', async () => {
				const onCreate = await createHandlerAfterDraftFromTargetOn( unresolvedPage() );

				expect( callsTo( onCreate, 'create' ) ).toContainEqual( expect.objectContaining( { pageId: hostPage.getPageId() } ) );
			} );

			it( 'updates the subject that refers to the draft with the host\'s save handler', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountReadyForCreation( { onSave } );

				await createReferencedTarget( wrapper );
				await makePaneDirty( wrapper, 0 );
				await triggerSave( wrapper, '' );

				expect( subjectIdsPassedTo( onSave ) ).toEqual( [ rootSubjectId ] );
			} );

			// Or the update would name a target the wiki does not have yet.
			it( 'creates the draft before updating the subject that refers to it', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const onCreate = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountReadyForCreation( { onSave, onCreate } );

				await createReferencedTarget( wrapper );
				await makePaneDirty( wrapper, 0 );
				await triggerSave( wrapper, '' );

				expect( onCreate.mock.invocationCallOrder[ 0 ] )
					.toBeLessThan( onSave.mock.invocationCallOrder[ 0 ] );
			} );

			// The create landed; only the write after it was refused. Offering the same id a
			// second time would ask the wiki for a Subject it already has.
			it( 'updates rather than re-creates a draft the first attempt already wrote', async () => {
				const onSave = vi.fn()
					.mockRejectedValueOnce( new Error( 'Boom' ) )
					.mockResolvedValue( undefined );
				const onCreate = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountReadyForCreation( { onSave, onCreate } );
				await createReferencedTarget( wrapper );
				await makePaneDirty( wrapper, 0 );
				await triggerSave( wrapper, '' );

				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, '' );

				expect( onCreate ).toHaveBeenCalledTimes( 1 );
				expect( subjectIdsPassedTo( onSave ) ).toContain( mintedId );
			} );

			// A draft that points at another draft is written after it, or its own write would
			// name a target the wiki does not have yet.
			it( 'creates a draft before the draft that points at it, and both before the update', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const onCreate = vi.fn().mockResolvedValue( undefined );
				const { wrapper, mockSubjectRepository } = await mountReadyForCreation( { onSave, onCreate } );
				mockSubjectRepository.mintSubjectId
					.mockResolvedValueOnce( new SubjectId( firstDraftId ) )
					.mockResolvedValueOnce( new SubjectId( secondDraftId ) );
				await createReferencedTarget( wrapper );
				await createReferencedTarget( wrapper, { from: 1, schemaName: 'Employer' } );
				await makePaneDirty( wrapper, 0 );

				await triggerSave( wrapper, '' );

				expect( subjectIdsPassedTo( onCreate ) ).toEqual( [ secondDraftId, firstDraftId ] );
				expect( onCreate.mock.invocationCallOrder[ 1 ] )
					.toBeLessThan( onSave.mock.invocationCallOrder[ 0 ] );
			} );

			// The relation that justified it is gone, so writing it would leave exactly the
			// debris the editor promises not to.
			it( 'does not create a draft the user has pointed away from', async () => {
				const onCreate = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountReadyForCreation( { onCreate } );
				await createReferencedTarget( wrapper );
				await makePaneDirty( wrapper, 0 );

				await reportsRelationTo( wrapper, 0, [] );
				await triggerSave( wrapper, '' );

				expect( onCreate ).not.toHaveBeenCalled();
			} );

			it( 'stops counting a draft the user has pointed away from as unsaved', async () => {
				const { wrapper } = await mountReadyForCreation();
				await createReferencedTarget( wrapper );

				await reportsRelationTo( wrapper, 0, [] );

				expect( listRowHasDot( wrapper, mintedId ) ).toBe( false );
			} );

			it( 'creates a draft the user has pointed back at', async () => {
				const onCreate = vi.fn().mockResolvedValue( undefined );
				const { wrapper } = await mountReadyForCreation( { onCreate } );
				await createReferencedTarget( wrapper );
				await reportsRelationTo( wrapper, 0, [] );

				await reportsRelationTo( wrapper, 0, [ mintedId ] );
				await triggerSave( wrapper, '' );

				expect( subjectIdsPassedTo( onCreate ) ).toEqual( [ mintedId ] );
			} );

			// A Subject added while the write loop runs would be named by a Subject already
			// written and never written itself.
			it( 'refuses to create a draft while a save is running', async () => {
				const { wrapper } = await mountReadyForCreation();
				await makePaneDirty( wrapper, 0 );
				let releaseValidation!: () => void;
				useSubjectStore().validateSubjectUpdate = vi.fn( (): Promise<SubjectViolation[]> => new Promise( ( resolve ) => {
					releaseValidation = () => resolve( [] );
				} ) );
				await triggerSave( wrapper, '' );

				const created = await createTarget( wrapper );

				expect( created ).toBeNull();
				expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 1 );
				releaseValidation();
				await flushPromises();
			} );

			// The create landed and only its answer was lost, so the save has no reason to stop.
			it( 'carries on saving when the host reports the draft id as already in use', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const onCreate = vi.fn().mockRejectedValue( new SubjectIdInUseError( mintedId ) );
				const { wrapper } = await mountReadyForCreation( { onSave, onCreate } );
				await createReferencedTarget( wrapper );
				await makePaneDirty( wrapper, 0 );

				await triggerSave( wrapper, '' );

				expect( subjectIdsPassedTo( onSave ) ).toEqual( [ rootSubjectId ] );
			} );

			// The host says why where it can be answered, so a toast would only say it twice.
			it( 'adds no message of its own to a refusal the host reports itself', async () => {
				const onCreate = vi.fn().mockRejectedValue( new WriteRefusedError( 'Give the page a title.' ) );
				const { wrapper } = await mountReadyForCreation( { onCreate } );
				await createReferencedTarget( wrapper );

				await triggerSave( wrapper, '' );

				expect( mw.notify ).not.toHaveBeenCalled();
			} );

			// Offering the same id again would be refused forever.
			it( 'updates a draft the host reported as already in use when it is saved again', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const onCreate = vi.fn().mockRejectedValue( new SubjectIdInUseError( mintedId ) );
				const { wrapper } = await mountReadyForCreation( { onSave, onCreate } );
				await createReferencedTarget( wrapper );
				await triggerSave( wrapper, '' );

				await makePaneDirty( wrapper, 1 );
				await triggerSave( wrapper, '' );

				expect( subjectIdsPassedTo( onSave ) ).toEqual( [ mintedId ] );
				expect( onCreate ).toHaveBeenCalledTimes( 1 );
			} );

			it( 'notifies and adds no pane when no id can be minted', async () => {
				const { wrapper, mockSubjectRepository } = await mountReadyForCreation();
				mockSubjectRepository.mintSubjectId.mockRejectedValue( new Error( 'Minting failed' ) );

				await createTarget( wrapper );

				expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 1 );
				expect( mw.notify ).toHaveBeenCalledWith(
					'neowiki-subject-editor-create-target-error', { type: 'error' },
				);
			} );

			it( 'notifies and adds no pane when the target schema cannot be fetched', async () => {
				const { wrapper, mockSchemaRepository } = await mountReadyForCreation();
				mockSchemaRepository.getSchema.mockRejectedValue( new Error( 'Schema fetch failed' ) );

				await createTarget( wrapper );

				expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 1 );
				expect( mw.notify ).toHaveBeenCalledWith(
					'neowiki-subject-editor-create-target-error', { type: 'error' },
				);
			} );

			// Its panes are gone, so the failure would report itself over whatever the dialog
			// is editing now.
			it( 'reports nothing when a creation fails after the dialog was reopened', async () => {
				const { wrapper, mockSubjectRepository } = await mountReadyForCreation();
				let failMinting!: ( error: Error ) => void;
				mockSubjectRepository.mintSubjectId.mockReturnValue( new Promise( ( _resolve, reject ) => {
					failMinting = reject;
				} ) );
				const creation = providedCreation( wrapper )?.create( 'Person', 'Ada Lovelace' );

				await wrapper.setProps( { open: false } );
				await wrapper.setProps( { open: true } );
				await flushPromises();
				failMinting( new Error( 'Minting failed' ) );
				await creation;

				expect( mw.notify ).not.toHaveBeenCalled();
			} );

			it( 'answers with nothing when the subject being edited has no page to store a draft on', async () => {
				const { wrapper } = await mountReadyForCreation( { rootSubject: mockSubject } );

				const created = await createTarget( wrapper );

				expect( created ).toBeNull();
				expect( mw.notify ).toHaveBeenCalledWith(
					'neowiki-subject-editor-create-target-error', { type: 'error' },
				);
			} );

			// A subject-first wiki gives the draft a page of its own, so the pane it was created
			// from needs none to store it on (ADR 33).
			it( 'drafts a target for a pageless subject on a subject-first wiki', async () => {
				wikiConfig.wgNeoWikiSubjectFirst = true;
				const { wrapper } = await mountReadyForCreation( { rootSubject: mockSubject } );

				const created = await createTarget( wrapper );

				expect( created?.getId().text ).toBe( mintedId );
				expect( mw.notify ).not.toHaveBeenCalled();
			} );

			// A relation naming a draft is sound in the editor and unresolvable to the server,
			// so every pane has to know which ids to withhold that complaint for.
			it( 'tells every pane which target ids the session has yet to write', async () => {
				const { wrapper } = await mountReadyForCreation();
				await openStoredTarget( wrapper );

				await createTarget( wrapper );

				expect( wrapper.findAllComponents( SubjectEditPane )
					.map( ( pane ) => pane.props( 'unsavedTargetIds' ) ) )
					.toEqual( [ [ mintedId ], [ mintedId ], [ mintedId ] ] );
			} );

			// A draft made in one field is offered by every field with the same target schema,
			// and by no other.
			it( 'offers a field only the drafts of the schema it asks for', async () => {
				const { wrapper, mockSubjectRepository } = await mountReadyForCreation();
				mockSubjectRepository.mintSubjectId
					.mockResolvedValueOnce( new SubjectId( firstDraftId ) )
					.mockResolvedValueOnce( new SubjectId( secondDraftId ) );
				await createTarget( wrapper );
				await createTarget( wrapper, { schemaName: 'Employer' } );

				const offered = providedCreation( wrapper )?.drafts( 'Person' );

				expect( offered?.map( ( draft ) => draft.getId().text ) ).toEqual( [ firstDraftId ] );
			} );

			// Nothing was written, so the next opening starts from what the wiki holds.
			it( 'drops the draft when the dialog is reopened', async () => {
				const { wrapper } = await mountReadyForCreation();
				await createReferencedTarget( wrapper );

				await wrapper.setProps( { open: false } );
				await wrapper.setProps( { open: true } );
				await flushPromises();

				expect( wrapper.findAllComponents( SubjectEditPane ) ).toHaveLength( 1 );
				expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( true );
			} );

			describe( 'with Dependent Subjects', () => {
				const BIRTH_ID = 's1birthAAAAAAA1';
				const birthSchema = newSchema( {
					title: 'Birth',
					description: 'A birth',
					properties: new PropertyDefinitionList( [
						createPropertyDefinitionFromJson( 'Midwife', { type: 'relation', targetSchemas: [ 'Person' ] } ),
					] ),
					subjectsAreDependent: true,
				} );
				const bornSchema = newSchema( {
					title: 'Born',
					description: 'Someone born',
					properties: new PropertyDefinitionList( [
						createPropertyDefinitionFromJson( 'Birth', { type: 'relation', targetSchemas: [ 'Birth' ], required: true } ),
					] ),
				} );

				it( 'starts a Subject created from a relation field with the Dependent Subject a required field needs', async () => {
					const { wrapper, mockSchemaRepository, mockSubjectRepository } = await mountReadyForCreation();
					mockSchemaRepository.getSchema.mockImplementation(
						( name: string ) => Promise.resolve( { Born: bornSchema, Birth: birthSchema }[ name ] ?? personSchema ),
					);
					mockSchemaRepository.findSchema.mockResolvedValue( birthSchema );
					mockSubjectRepository.mintSubjectId
						.mockResolvedValueOnce( new SubjectId( mintedId ) )
						.mockResolvedValueOnce( new SubjectId( BIRTH_ID ) );

					await createTarget( wrapper, { schemaName: 'Born' } );

					const draft = paneFor( wrapper, mintedId ).props( 'subject' ) as Subject;
					expect( draft.getStatementValue( new PropertyName( 'Birth' ) ) )
						.toEqual( new RelationValue( [ newRelation( undefined, BIRTH_ID ) ] ) );
				} );

				const hostOfBirthSchema = newSchema( {
					title: 'TestSchema',
					description: 'A test schema',
					properties: new PropertyDefinitionList( [
						createPropertyDefinitionFromJson( 'Birth', { type: 'relation', targetSchemas: [ 'Birth' ] } ),
					] ),
				} );

				async function mountHostOfBirth( root: Subject, onCreate: Mock, extraProps: Record<string, unknown> = {} ): Promise<VueWrapper> {
					const wrapper = mountComponent(
						true,
						{ ...paneStackStubs, SubjectEditor: CreationAwareSubjectEditorStub },
						vi.fn().mockResolvedValue( undefined ),
						hostOfBirthSchema,
						{
							[ Service.SubjectRepository ]: new StubSubjectRepository( [] ),
							[ Service.SchemaRepository ]: new InMemorySchemaLookup(
								[ hostOfBirthSchema, birthSchema, personCreationSchema, employerSchema ],
							),
						},
						root,
						undefined,
						onCreate,
						extraProps,
					);
					await flushPromises();
					return wrapper;
				}

				// The root's Birth names the draft as its Midwife, as the stubbed editor reports it.
				async function birthOfTheRootPointsAt( wrapper: VueWrapper, draft: Subject ): Promise<void> {
					editorDependentSubjectsBySchema = { TestSchema: [ newSubject( {
						id: BIRTH_ID,
						label: null,
						schemaName: 'Birth',
						statements: new StatementList( [ new Statement(
							new PropertyName( 'Midwife' ),
							'relation',
							new RelationValue( [ newRelation( undefined, draft.getId().text ) ] ),
						) ] ),
					} ) ] };
					wrapper.findAllComponents( SubjectEditPane )[ 0 ].findComponent( SubjectEditor ).vm.$emit( 'relation-change' );
					await nextTick();
				}

				it( 'writes a draft that only a Dependent Subject points at', async () => {
					const onCreate = vi.fn().mockResolvedValue( undefined );
					const wrapper = await mountHostOfBirth( rootOnHostPage, onCreate );
					await birthOfTheRootPointsAt( wrapper, ( await createTarget( wrapper ) )! );

					await triggerSave( wrapper, '' );

					expect( subjectIdsPassedTo( onCreate ) ).toEqual( [ mintedId ] );
				} );

				it( 'writes a draft that only a Dependent Subject points at, once the root its save created starts over', async () => {
					const onCreate = vi.fn()
						.mockImplementationOnce( async () => {
							storeAsWritten( newSubject( { id: rootSubjectId, label: 'New company', pageIdentifiers: hostPage, revisionId: 50 } ) );
						} )
						.mockRejectedValueOnce( new Error( 'Server error' ) )
						.mockResolvedValue( undefined );
					const wrapper = await mountHostOfBirth(
						newSubject( { id: rootSubjectId, label: 'New company', pageIdentifiers: PageIdentifiers.notYetCreated() } ),
						onCreate,
						{ rootIsNew: true },
					);
					await birthOfTheRootPointsAt( wrapper, ( await createTarget( wrapper ) )! );
					await triggerSave( wrapper, '' );

					await triggerSave( wrapper, '' );

					expect( subjectIdsPassedTo( onCreate ) ).toEqual( [ rootSubjectId, mintedId, mintedId ] );
				} );
			} );

			// What the subject creator opens: the Subject at the root of the dialog is one the
			// wiki does not hold either, so the save creates it alongside whatever it points at.
			describe( 'when the root is new too', () => {
				const rootSchemaName = rootOnHostPage.getSchemaName();

				// A root bound for a page that its own write creates.
				const rootOnPageToCome = newSubject( {
					id: rootSubjectId,
					label: 'New company',
					pageIdentifiers: PageIdentifiers.notYetCreated(),
				} );

				function mountCreating( options: CreationMountOptions = {} ): Promise<TargetReposMount> {
					return mountReadyForCreation( {
						...options,
						extraProps: { rootIsNew: true, ...options.extraProps },
					} );
				}

				it( 'writes the root as a creation rather than an update', async () => {
					const onSave = vi.fn().mockResolvedValue( undefined );
					const onCreate = vi.fn().mockResolvedValue( undefined );
					const { wrapper } = await mountCreating( { onSave, onCreate } );

					await triggerSave( wrapper, 'a summary' );

					expect( subjectIdsPassedTo( onCreate ) ).toEqual( [ rootSubjectId ] );
					expect( onSave ).not.toHaveBeenCalled();
				} );

				it( 'writes the root as an update once its create landed, though a later write of that save failed', async () => {
					const onSave = vi.fn().mockResolvedValue( undefined );
					const onCreate = vi.fn( async ( subject: Required<NewSubject> ) => {
						if ( subject.id.text !== rootSubjectId ) {
							throw new Error( 'Server error' );
						}
					} );
					const { wrapper } = await mountCreating( { onSave, onCreate } );
					await createReferencedTarget( wrapper );
					await triggerSave( wrapper, '' );

					( wrapper.findAllComponents( SubjectEditPane )[ 0 ].vm as unknown as SubjectEditPaneExposes ).setLabel( 'Renamed root' );
					await makePaneDirty( wrapper, 0 );
					await triggerSave( wrapper, '' );

					expect( subjectIdsPassedTo( onCreate ).filter( ( id ) => id === rootSubjectId ) ).toHaveLength( 1 );
					expect( subjectIdsPassedTo( onSave ) ).toEqual( [ rootSubjectId ] );
				} );

				// The root anchors the walk itself. Without that there is nothing the wiki holds
				// to justify a draft, and the whole save would come to nothing.
				it( 'writes a draft the root points at, although the wiki holds nothing that does', async () => {
					const onCreate = vi.fn().mockResolvedValue( undefined );
					const { wrapper } = await mountCreating( { onCreate } );

					const created = await createReferencedTarget( wrapper );
					await triggerSave( wrapper, '' );

					expect( subjectIdsPassedTo( onCreate ) ).toContain( created?.getId().text );
				} );

				it( 'leaves save reachable although nothing has been typed into the root', async () => {
					const { wrapper } = await mountCreating();

					expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( false );
				} );

				// In the write set is not the same as worth keeping: nobody would be sorry to lose
				// a Subject they have put nothing into.
				it( 'asks nothing on close while the root is untouched', async () => {
					const { wrapper } = await mountCreating();

					wrapper.findComponent( CdxDialog ).vm.$emit( 'update:open', false );
					await flushPromises();

					expect( wrapper.emitted( 'update:open' ) ).toEqual( [ [ false ] ] );
				} );

				it( 'asks on close once a label is typed into the root', async () => {
					const { wrapper } = await mountCreating();
					const labelInput = wrapper.findComponent( SubjectEditPane )
						.get( '.ext-neowiki-subject-edit-pane__label input' );

					// An input event alone, as typing fires: setValue adds a change event, which only
					// leaving the field fires.
					( labelInput.element as HTMLInputElement ).value = 'Ada';
					await labelInput.trigger( 'input' );
					wrapper.findComponent( CdxDialog ).vm.$emit( 'update:open', false );
					await flushPromises();

					expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
					expect( wrapper.findComponent( CloseConfirmationDialog ).props( 'open' ) ).toBe( true );
				} );

				// The write that landed is what the amber line records, and closing takes that line
				// with it. Nothing else is left to say a Subject was made.
				it( 'asks on close once a save has written something and stopped', async () => {
					const onCreate = vi.fn()
						.mockResolvedValueOnce( undefined )
						.mockRejectedValueOnce( new Error( 'refused' ) );
					const { wrapper } = await mountCreating( { onCreate, rootSubject: rootOnPageToCome } );

					await createReferencedTarget( wrapper );
					await triggerSave( wrapper, '' );
					await reportsRelationTo( wrapper, 0, [] );

					wrapper.findComponent( CdxDialog ).vm.$emit( 'update:open', false );
					await flushPromises();

					expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
					expect( wrapper.findComponent( CloseConfirmationDialog ).props( 'open' ) ).toBe( true );
				} );

				it( 'asks on close once the host reports something of its own', async () => {
					const { wrapper } = await mountCreating( { extraProps: { hostHasUnsavedChanges: true } } );

					wrapper.findComponent( CdxDialog ).vm.$emit( 'update:open', false );
					await flushPromises();

					expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
					expect( wrapper.findComponent( CloseConfirmationDialog ).props( 'open' ) ).toBe( true );
				} );

				it( 'withholds save while the host has a question outstanding', async () => {
					const { wrapper } = await mountCreating( { extraProps: { saveDisabled: true } } );

					expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( true );
				} );

				// Its own write is what settles the page the Subjects beside it are stored on, so it
				// cannot wait for them the way relations would otherwise have it.
				it( 'writes the root before the Subjects it points at', async () => {
					const onCreate = vi.fn().mockResolvedValue( undefined );
					const { wrapper } = await mountCreating( { onCreate } );

					const created = await createReferencedTarget( wrapper );
					await triggerSave( wrapper, '' );

					expect( subjectIdsPassedTo( onCreate ) ).toEqual( [ rootSubjectId, created?.getId().text ] );
				} );

				it( 'writes the root first whatever page it carries', async () => {
					const onCreate = vi.fn().mockResolvedValue( undefined );
					const { wrapper } = await mountCreating( { onCreate, rootSubject: rootOnPageToCome } );

					const created = await createReferencedTarget( wrapper );
					await triggerSave( wrapper, '' );

					expect( subjectIdsPassedTo( onCreate ) ).toEqual( [ rootSubjectId, created?.getId().text ] );
				} );

				// Two of the three ways a root is created have the server mint its id, so a
				// relation recorded against the one held here could name an id it never gets.
				it( 'leaves the root out of the drafts a relation field may point at', async () => {
					const { wrapper } = await mountCreating();

					const created = await createTarget( wrapper, { schemaName: rootSchemaName } );

					expect( providedCreation( wrapper )?.drafts( rootSchemaName )
						.map( ( draft ) => draft.getId().text ) ).toEqual( [ created?.getId().text ] );
				} );

				it( 'reports the save to the host in place of closing itself', async () => {
					const onSaved = vi.fn();
					const { wrapper } = await mountCreating( { extraProps: { onSaved } } );

					await triggerSave( wrapper, '' );

					expect( onSaved ).toHaveBeenCalled();
					expect( wrapper.emitted( 'update:open' ) ).toBeUndefined();
				} );

				// The host leaves the page on it, so a report before the last write lands would
				// take the rest of the save with it.
				it( 'reports the save only once every write is through', async () => {
					const order: string[] = [];
					const onSaved = vi.fn( () => {
						order.push( 'saved' );
					} );
					const onCreate = vi.fn( async ( subject: Required<NewSubject> ) => {
						order.push( subject.id.text );
					} );
					const { wrapper } = await mountCreating( { onCreate, extraProps: { onSaved } } );

					const created = await createReferencedTarget( wrapper );
					await triggerSave( wrapper, '' );

					expect( order ).toEqual( [ rootSubjectId, created?.getId().text, 'saved' ] );
				} );

				it( 'names itself and its button for a creation', async () => {
					const { wrapper } = await mountCreating();

					expect( wrapper.findComponent( CdxDialog ).props( 'title' ) )
						.toBe( 'neowiki-subject-creator-title' );
					expect( wrapper.findComponent( SummaryAction ).props( 'saveButtonLabel' ) )
						.toBe( 'neowiki-subject-creator-save' );
				} );

				it( 'shows no id beside the title, not even for a stored subject on screen', async () => {
					const { wrapper } = await mountCreating();

					await openStoredTarget( wrapper );

					expect( visibleSubjectId( wrapper ) ).toBe( 's22222222222222' );
					expect( idBesideTitle( wrapper ) ).toBeNull();
				} );

				it( 'shows the schema of the subject being created beside the title', async () => {
					const { wrapper } = await mountCreating();

					expect( schemaBesideTitle( wrapper ) ).toBe( 'TestSchema' );
				} );

				it( 'writes with the create summary where the user gave none', async () => {
					const onCreate = vi.fn().mockResolvedValue( undefined );
					const { wrapper } = await mountCreating( { onCreate } );

					await triggerSave( wrapper, '' );

					expect( callsTo( onCreate, 'create' ) ).toContainEqual( expect.objectContaining( {
						comment: 'neowiki-subject-editor-summary-default-create',
					} ) );
				} );

				it( 'counts the root and a draft as one page on a page-first wiki', async () => {
					const { wrapper } = await mountCreating( { rootSubject: rootOnPageToCome } );

					await createReferencedTarget( wrapper );

					expect( footerTextOf( wrapper ) ).toBe( 'neowiki-subject-editor-save-scope21' );
				} );
			} );
		} );
	} );

	describe( 'Edit notices', () => {
		it( 'loads the viewed page\'s notices when the dialog opens', async () => {
			const getNotices = vi.fn().mockResolvedValue( [] );
			const repository = vi.spyOn( NeoWikiExtension.getInstance(), 'getEditNoticeRepository' )
				.mockReturnValue( { getNotices } as never );

			mountComponent( false, saveButtonTestStubs );
			await flushPromises();

			// Keyed on the page being viewed and the root Subject's Schema: a pane opened on a
			// target stored elsewhere still shows this page's notices.
			expect( getNotices ).toHaveBeenCalledWith( 42, 'TestSchema' );

			repository.mockRestore();
		} );

		// The notices take the grid's first row across both columns and the panes row takes what
		// they leave, so a notice rendered anywhere else is height that row does not account for.
		// jsdom resolves no layout: this pins the structure, and the sizing is verified in the
		// browser.
		it( 'renders the notices as the grid\'s first child, above the panes row', async () => {
			const repository = vi.spyOn( NeoWikiExtension.getInstance(), 'getEditNoticeRepository' )
				.mockReturnValue( {
					getNotices: vi.fn().mockResolvedValue( [ { key: 'editnotice-0', html: '<p>Heads up</p>' } ] ),
				} as never );

			const wrapper = mountComponent( false, saveButtonTestStubs );
			await flushPromises();

			const content = wrapper.find( '.ext-neowiki-subject-editor-dialog__content' );
			const children = Array.from( content.element.children );

			expect( children ).toHaveLength( 2 );
			expect( children[ 0 ].classList ).toContain( 'ext-neowiki-edit-notices' );
			expect( children[ 1 ].classList ).toContain( 'ext-neowiki-subject-editor-dialog__panes' );

			repository.mockRestore();
		} );

		// So the form does not jump down when a notice lands above it, while a slow request still
		// holds the editor up no longer than reading it does before it says so.
		describe( 'while they take a while', () => {
			const NOTICE = { key: 'editnotice-0', html: '<p>Heads up</p>' };
			let notices: ReturnType<typeof holdNotices>;

			beforeEach( () => {
				vi.useFakeTimers();
				notices = holdNotices();
			} );

			afterEach( () => {
				notices.restore();
				vi.useRealTimers();
			} );

			async function mountWaitingForNotices(): Promise<VueWrapper> {
				const wrapper = mountComponent( false, saveButtonTestStubs );
				await flushPromises();

				return wrapper;
			}

			it( 'waits for them before it opens', async () => {
				const wrapper = await mountWaitingForNotices();

				expect( wrapper.findComponent( CdxDialog ).props( 'open' ) ).toBe( false );
			} );

			it( 'leaves the page showing that an editor is opening until it opens', async () => {
				await mountWaitingForNotices();
				const whileWaiting = editorOpening.inProgress.value;

				notices.release( [] );
				await flushPromises();

				expect( whileWaiting ).toBe( true );
				expect( editorOpening.inProgress.value ).toBe( false );
			} );

			// A host keeps the dialog mounted once it has opened.
			it( 'leaves the page showing no editor opening once it has opened and closed', async () => {
				const wrapper = await mountWaitingForNotices();
				notices.release( [] );
				await flushPromises();

				await wrapper.setProps( { open: false } );

				expect( editorOpening.inProgress.value ).toBe( false );
			} );

			it( 'opens with the notices once they arrive', async () => {
				const wrapper = await mountWaitingForNotices();

				notices.release( [ NOTICE ] );
				await flushPromises();

				expect( exposedToHost( wrapper ).shown ).toBe( true );
				expect( wrapper.find( '.ext-neowiki-edit-notice' ).text() ).toBe( 'Heads up' );
			} );

			it( 'opens without them once it has waited as long as it waits before saying it is reading', async () => {
				const wrapper = await mountWaitingForNotices();

				await vi.advanceTimersByTimeAsync( 300 );

				expect( exposedToHost( wrapper ).shown ).toBe( true );
				expect( wrapper.find( '[role="progressbar"]' ).exists() ).toBe( false );
				expect( wrapper.find( '.ext-neowiki-edit-notices' ).exists() ).toBe( false );
			} );

			it( 'shows notices that arrive once it has opened without them', async () => {
				const wrapper = await mountWaitingForNotices();
				await vi.advanceTimersByTimeAsync( 300 );

				notices.release( [ NOTICE ] );
				await flushPromises();

				expect( wrapper.find( '.ext-neowiki-edit-notice' ).text() ).toBe( 'Heads up' );
			} );

			it( 'opens without the notices of the last opening when the new ones take a while', async () => {
				const wrapper = await mountWaitingForNotices();
				notices.release( [ NOTICE ] );
				await flushPromises();

				await wrapper.setProps( { open: false } );
				await wrapper.setProps( { open: true } );
				await flushPromises();
				await vi.advanceTimersByTimeAsync( 300 );

				expect( exposedToHost( wrapper ).shown ).toBe( true );
				expect( wrapper.find( '.ext-neowiki-edit-notice' ).exists() ).toBe( false );
			} );

			it( 'waits for them again on a later opening, however long the last one stayed open', async () => {
				const wrapper = await mountWaitingForNotices();
				await vi.advanceTimersByTimeAsync( 300 );
				notices.release( [] );
				await flushPromises();

				await wrapper.setProps( { open: false } );
				await wrapper.setProps( { open: true } );
				await flushPromises();

				expect( exposedToHost( wrapper ).shown ).toBe( false );
			} );
		} );
	} );

	// So the save-scope note, which comes and goes as Subjects are switched, does not move Save.
	it( 'keeps Save compact while it has no save-scope note to show', async () => {
		const wrapper = mountComponent( false, {} );
		await flushPromises();

		expect( wrapper.find( '.ext-neowiki-summary-action__footer-text' ).exists() ).toBe( false );
		expect( wrapper.find( '.ext-neowiki-summary-action__actions--compact' ).exists() ).toBe( true );
	} );

	describe( 'Height held through a session', () => {
		// jsdom has no ResizeObserver, and Codex's useResizeObserver reports nothing without one.
		const observers: FakeResizeObserver[] = [];

		class FakeResizeObserver {
			private readonly observed = new Set<Element>();

			public constructor( private readonly report: ( entries: unknown[] ) => void ) {
				observers.push( this );
			}

			public observe( element: Element ): void {
				this.observed.add( element );
			}

			public disconnect(): void {
				this.observed.clear();
			}

			public measure( element: Element, height: number ): void {
				if ( this.observed.has( element ) ) {
					this.report( [ { borderBoxSize: [ { inlineSize: 0, blockSize: height } ] } ] );
				}
			}
		}

		beforeEach( () => {
			observers.length = 0;
			vi.stubGlobal( 'ResizeObserver', FakeResizeObserver );
			vi.stubGlobal( 'ResizeObserverEntry', class {} );
		} );

		// Not vi.unstubAllGlobals(), which would also take away the `mw` the whole spec shares.
		afterEach( () => {
			Reflect.deleteProperty( globalThis, 'ResizeObserver' );
			Reflect.deleteProperty( globalThis, 'ResizeObserverEntry' );
		} );

		// Looked up each time: the stubbed Teleport renders the dialog anew when it updates.
		function dialogOf( wrapper: VueWrapper ): HTMLElement {
			return wrapper.get<HTMLElement>( '.cdx-dialog' ).element;
		}

		async function measureDialog( wrapper: VueWrapper, height: number ): Promise<void> {
			observers.forEach( ( observer ) => observer.measure( dialogOf( wrapper ), height ) );
			await nextTick();
		}

		function heldHeight( wrapper: VueWrapper ): string {
			return dialogOf( wrapper ).style.getPropertyValue( '--ext-neowiki-dialog-grown-height' );
		}

		it( 'holds the dialog at the height it is measured at', async () => {
			const wrapper = mountComponent( false, saveButtonTestStubs );
			await flushPromises();

			await measureDialog( wrapper, 500 );

			expect( heldHeight( wrapper ) ).toBe( '500px' );
		} );

		it( 'holds a later opening at its own height, not at the one before it', async () => {
			const wrapper = mountComponent( false, saveButtonTestStubs );
			await flushPromises();
			await measureDialog( wrapper, 500 );

			await wrapper.setProps( { open: false } );
			await wrapper.setProps( { open: true } );
			await flushPromises();
			await measureDialog( wrapper, 300 );

			expect( heldHeight( wrapper ) ).toBe( '300px' );
		} );
	} );

	describe( 'Fade when the Subject creator hands over', () => {
		const NEW_ROOT_CLASS = 'ext-neowiki-dialog--takes-over';

		it( 'names a dialog on a new root, for the stylesheet to leave its fade out', async () => {
			const wrapper = mountComponent(
				false, saveButtonTestStubs, undefined, mockSchema, {}, mockSubject, undefined, undefined, { rootIsNew: true },
			);
			await flushPromises();

			expect( wrapper.get( '.cdx-dialog' ).classes() ).toContain( NEW_ROOT_CLASS );
		} );

		it( 'leaves an edit of an existing Subject with its fade', async () => {
			const wrapper = mountComponent( false, saveButtonTestStubs );
			await flushPromises();

			expect( wrapper.get( '.cdx-dialog' ).classes() ).not.toContain( NEW_ROOT_CLASS );
		} );
	} );

	describe( 'Dependent Subjects', () => {
		const BIRTH_ID = 's1birthAAAAAAA1';
		const MINTED_ID = 'smintedAAAAAAA1';
		const hostPage = new PageIdentifiers( 42, 'Host page' );
		const birthSchema = newSchema( {
			title: 'Birth',
			description: 'A birth',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'Date', { type: TextType.typeName } ),
			] ),
			subjectsAreDependent: true,
		} );
		const hostSchema = newSchema( {
			title: 'TestSchema',
			description: 'A test schema',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'Birth', { type: 'relation', targetSchemas: [ 'Birth' ] } ),
			] ),
		} );

		function birthBorn( date: string ): Subject {
			return newSubject( {
				id: BIRTH_ID,
				label: null,
				schemaName: 'Birth',
				statements: new StatementList( [
					new Statement( new PropertyName( 'Date' ), TextType.typeName, newStringValue( date ) ),
				] ),
			} );
		}

		const hostPointingAtBirth = newSubject( {
			id: rootSubjectId,
			label: 'Test Subject',
			statements: new StatementList( [ new Statement(
				new PropertyName( 'Birth' ),
				'relation',
				new RelationValue( [ newRelation( undefined, BIRTH_ID ) ] ),
			) ] ),
			pageIdentifiers: hostPage,
		} );

		// Its Schema starts it with a Birth, and its page is yet to be created.
		const newRoot = newSubject( { id: rootSubjectId, pageIdentifiers: PageIdentifiers.notYetCreated() } );
		const requiredBirthSchema = newSchema( {
			title: 'TestSchema',
			description: 'A test schema',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'Birth', { type: 'relation', targetSchemas: [ 'Birth' ], required: true } ),
			] ),
		} );

		function pageHolding( pageId: number, subjects: Subject[] ): unknown {
			return {
				pageSubjects: new PageSubjects( pageId, null, subjects ),
				referencedSubjects: [],
				notFoundTargetIds: [],
				schemas: [],
			};
		}

		interface Wiki {
			provide: Record<string, unknown>;
			getPageSubjects: Mock;
			getSubjectForEditing: Mock;
		}

		// What the dialog reads through: the wiki's Schemas, and the Subjects on the page of the one it edits. Every
		// id it mints is MINTED_ID.
		function wikiHolding( schemas: Schema[], pageSubjects: Subject[] ): Wiki {
			const getPageSubjects = vi.fn( ( pageId: number ) => Promise.resolve( pageHolding( pageId, pageSubjects ) ) );
			const getSubjectForEditing = vi.fn();

			return {
				provide: {
					[ Service.SubjectRepository ]: {
						getPageSubjects,
						getSubjectForEditing,
						mintSubjectId: () => Promise.resolve( new SubjectId( MINTED_ID ) ),
					},
					[ Service.SchemaRepository ]: new InMemorySchemaLookup( schemas ),
				},
				getPageSubjects,
				getSubjectForEditing,
			};
		}

		// Holds the reads of the page of the Subject it edits until the test releases them, and answers any read
		// after that at once, as a slow network does, however many reads the dialog makes.
		function wikiReadingOnRelease(): { provide: Record<string, unknown>; release: () => void } {
			const wiki = wikiHolding( [ hostSchema, birthSchema ], [] );
			const held: ( () => void )[] = [];
			let released = false;

			wiki.getPageSubjects.mockImplementation( ( pageId: number ) => {
				const answer = (): unknown => pageHolding( pageId, [ hostPointingAtBirth, birthBorn( '1881' ) ] );

				return released ? Promise.resolve( answer() ) : new Promise( ( resolve ) => {
					held.push( () => resolve( answer() ) );
				} );
			} );

			return {
				provide: wiki.provide,
				release: () => {
					released = true;
					held.splice( 0 ).forEach( ( resolveHeld ) => resolveHeld() );
				},
			};
		}

		async function saveAfterAChange( wrapper: VueWrapper ): Promise<void> {
			await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
			await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', 'a summary' );
			await flushPromises();
		}

		afterEach( () => {
			vi.restoreAllMocks();
		} );

		describe( 'that the form edits', () => {
			const RECORD_ID = 's1recordAAAAAA1';
			const SECOND_BIRTH_ID = 's1birthAAAAAAA2';
			const recordSchema = newSchema( {
				title: 'Record',
				description: 'A record',
				properties: new PropertyDefinitionList( [
					createPropertyDefinitionFromJson( 'Archive', { type: TextType.typeName } ),
				] ),
				subjectsAreDependent: true,
			} );
			const birthWithRecordSchema = newSchema( {
				title: 'Birth',
				description: 'A birth',
				properties: new PropertyDefinitionList( [
					createPropertyDefinitionFromJson( 'Date', { type: TextType.typeName } ),
					createPropertyDefinitionFromJson( 'Record', { type: 'relation', targetSchemas: [ 'Record' ] } ),
				] ),
				subjectsAreDependent: true,
			} );
			const hostOfBirthsSchema = newSchema( {
				title: 'TestSchema',
				description: 'A test schema',
				properties: new PropertyDefinitionList( [
					createPropertyDefinitionFromJson( 'Births', { type: 'relation', targetSchemas: [ 'Birth' ], multiple: true } ),
				] ),
			} );

			function relationTo( propertyName: string, ...targetIds: string[] ): Statement {
				return new Statement(
					new PropertyName( propertyName ),
					'relation',
					new RelationValue( targetIds.map( ( targetId ) => newRelation( undefined, targetId ) ) ),
				);
			}

			function storedBirth( id: string, date: string, ...recordIds: string[] ): Subject {
				return newSubject( {
					id,
					label: null,
					schemaName: 'Birth',
					statements: new StatementList( [
						new Statement( new PropertyName( 'Date' ), TextType.typeName, newStringValue( date ) ),
						...( recordIds.length === 0 ? [] : [ relationTo( 'Record', ...recordIds ) ] ),
					] ),
				} );
			}

			const storedRecord = newSubject( {
				id: RECORD_ID,
				label: null,
				schemaName: 'Record',
				statements: new StatementList( [
					new Statement( new PropertyName( 'Archive' ), TextType.typeName, newStringValue( 'Malaga' ) ),
				] ),
			} );

			function mountHostOf( births: string[], stored: Subject[], onSave: Mock ): VueWrapper {
				const host = newSubject( {
					id: rootSubjectId,
					label: 'Test Subject',
					statements: new StatementList( [ relationTo( 'Births', ...births ) ] ),
					pageIdentifiers: hostPage,
				} );

				return mountComponent(
					true, {}, onSave, hostOfBirthsSchema,
					wikiHolding( [ hostOfBirthsSchema, birthWithRecordSchema, recordSchema ], [ host, ...stored ] ).provide,
					host,
				);
			}

			async function typeInto( field: Element, text: string ): Promise<void> {
				await new DOMWrapper( field ).setValue( text );
				await flushPromises();
			}

			async function save( wrapper: VueWrapper ): Promise<void> {
				await wrapper.findComponent( SummaryAction ).vm.$emit( 'save', 'a summary' );
				await flushPromises();
			}

			function idsWrittenAlong( onSave: Mock ): string[] {
				return ( callsTo( onSave, 'save' )[ 0 ].dependentSubjects as DependentSubjects ).map( ( subject ) => subject.id.text );
			}

			function birthsSaved( onSave: Mock ): string[] {
				const births = ( callsTo( onSave, 'save' )[ 0 ].edit as SubjectEdit ).statements.get( new PropertyName( 'Births' ) ).value;

				return births instanceof RelationValue ? births.relations.map( ( relation ) => relation.target.text ) : [];
			}

			// Through the pane rather than the wrapper, whose DOM does not reach a dialog the real Teleport moved.
			async function removeBirth( wrapper: VueWrapper, index: number ): Promise<void> {
				await wrapper.findComponent( SubjectEditPane ).findAll( '.ext-neowiki-dependent-subject-editor__remove' )[ index ].trigger( 'click' );
				await flushPromises();
			}

			async function undoRemoval( wrapper: VueWrapper ): Promise<void> {
				const undo = wrapper.findComponent( SubjectEditPane ).findAll( 'button' )
					.find( ( button ) => button.text() === 'neowiki-dependent-subject-undo' );

				if ( undo === undefined ) {
					throw new Error( 'No Undo button' );
				}

				await undo.trigger( 'click' );
				await flushPromises();
			}

			it( 'writes the Dependent Subjects edited in the form, and not the others', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const wrapper = mountHostOf(
					[ BIRTH_ID, SECOND_BIRTH_ID ],
					[ storedBirth( BIRTH_ID, '1881' ), storedBirth( SECOND_BIRTH_ID, '1882' ) ],
					onSave,
				);
				await flushPromises();

				await typeInto( controlOf( wrapper, 'Date', 'input' ), '25 October 1881' );
				await save( wrapper );

				expect( idsWrittenAlong( onSave ) ).toEqual( [ BIRTH_ID ] );
			} );

			it( 'writes a Dependent Subject edited in the form along once an edit conflict over it is resolved', async () => {
				const onSave = vi.fn().mockRejectedValueOnce( new EditConflictError( rootSubjectId ) ).mockResolvedValue( undefined );
				const host = newSubject( {
					id: rootSubjectId,
					label: 'Test Subject',
					statements: new StatementList( [ relationTo( 'Births', BIRTH_ID ) ] ),
					pageIdentifiers: hostPage,
				} );
				const wiki = wikiHolding( [ hostOfBirthsSchema, birthWithRecordSchema, recordSchema ], [ host, storedBirth( BIRTH_ID, '1881' ) ] );
				wiki.getSubjectForEditing.mockResolvedValue( host );
				const wrapper = mountComponent( true, {}, onSave, hostOfBirthsSchema, wiki.provide, host );
				await flushPromises();
				await typeInto( controlOf( wrapper, 'Date', 'input' ), '25 October 1881' );
				wiki.getPageSubjects.mockImplementation( ( pageId: number ) =>
					Promise.resolve( pageHolding( pageId, [ host, storedBirth( BIRTH_ID, '1882' ) ] ) ) );
				await save( wrapper );
				const editor = wrapper.findComponent( EditConflictEditor );
				await editor.vm.$emit( 'choose', ( editor.props( 'conflict' ) as EditConflict ).bothChanged[ 0 ].key, 'yours' );

				await save( wrapper );

				const written = callsTo( onSave, 'save' )[ 1 ].dependentSubjects as DependentSubjects;
				expect( written.map( ( subject ) => subject.id.text ) ).toEqual( [ BIRTH_ID ] );
				expect( written[ 0 ].statements.get( new PropertyName( 'Date' ) ).value ).toEqual( newStringValue( '25 October 1881' ) );
			} );

			it( 'writes a Dependent Subject edited inside one left as it was, without the one around it', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const wrapper = mountHostOf( [ BIRTH_ID ], [ storedBirth( BIRTH_ID, '1881', RECORD_ID ), storedRecord ], onSave );
				await flushPromises();

				await typeInto( controlOf( wrapper, 'Archive', 'input' ), 'Archivo Municipal' );
				await save( wrapper );

				expect( idsWrittenAlong( onSave ) ).toEqual( [ RECORD_ID ] );
			} );

			it( 'writes a Dependent Subject added in the form', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const wrapper = mountHostOf( [ BIRTH_ID ], [ storedBirth( BIRTH_ID, '1881' ) ], onSave );
				await flushPromises();

				await wrapper.findAll( 'button' )
					.find( ( button ) => button.text() === 'neowiki-dependent-subject-addBirth' )!
					.trigger( 'click' );
				await flushPromises();
				await save( wrapper );

				expect( idsWrittenAlong( onSave ) ).toEqual( [ MINTED_ID ] );
			} );

			it( 'writes neither a removed Dependent Subject nor the relation to it, though it was edited', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const wrapper = mountHostOf(
					[ BIRTH_ID, SECOND_BIRTH_ID ],
					[ storedBirth( BIRTH_ID, '1881' ), storedBirth( SECOND_BIRTH_ID, '1882' ) ],
					onSave,
				);
				await flushPromises();
				await typeInto( controlOf( wrapper, 'Date', 'input' ), '25 October 1881' );

				await removeBirth( wrapper, 0 );
				await save( wrapper );

				expect( birthsSaved( onSave ) ).toEqual( [ SECOND_BIRTH_ID ] );
				expect( idsWrittenAlong( onSave ) ).toEqual( [] );
			} );

			it( 'writes nothing for a Dependent Subject left as stored whose removal was undone', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const wrapper = mountHostOf( [ BIRTH_ID ], [ storedBirth( BIRTH_ID, '1881' ) ], onSave );
				await flushPromises();

				await removeBirth( wrapper, 0 );
				await undoRemoval( wrapper );
				await save( wrapper );

				expect( birthsSaved( onSave ) ).toEqual( [ BIRTH_ID ] );
				expect( idsWrittenAlong( onSave ) ).toEqual( [] );
			} );

			describe( 'once a later write of the save failed', () => {
				const FRIEND_ID = 's1friendAAAAAA1';
				const FRIENDS_BIRTH_ID = 's1birthCCCCCCC1';
				const WRITTEN_LABEL = 'Renamed meanwhile';
				const TYPED_DATE = '25 October 1881';
				const friendSchema = newSchema( {
					title: 'Person',
					description: 'A person',
					properties: new PropertyDefinitionList( [
						createPropertyDefinitionFromJson( 'Births', { type: 'relation', targetSchemas: [ 'Birth' ], multiple: true } ),
					] ),
				} );
				const birthWithPlaceSchema = newSchema( {
					title: 'Birth',
					description: 'A birth',
					properties: new PropertyDefinitionList( [
						createPropertyDefinitionFromJson( 'Date', { type: TextType.typeName } ),
						createPropertyDefinitionFromJson( 'Place', { type: TextType.typeName } ),
					] ),
					subjectsAreDependent: true,
				} );
				const hostWithFriendSchema = newSchema( {
					title: 'TestSchema',
					description: 'A test schema',
					properties: new PropertyDefinitionList( [
						createPropertyDefinitionFromJson( 'Births', { type: 'relation', targetSchemas: [ 'Birth' ], multiple: true } ),
						createPropertyDefinitionFromJson( 'Friend', { type: 'relation', targetSchemas: [ 'Person' ] } ),
					] ),
				} );

				function hostAt( revisionId: number | null, label: string, birthIds: string[] = [ BIRTH_ID ] ): Subject {
					return newSubject( {
						id: rootSubjectId,
						label,
						statements: new StatementList( [ relationTo( 'Births', ...birthIds ), relationTo( 'Friend', FRIEND_ID ) ] ),
						pageIdentifiers: hostPage,
						revisionId,
					} );
				}

				function birthAt( date: string, place: string, id = BIRTH_ID ): Subject {
					return newSubject( {
						id,
						label: null,
						schemaName: 'Birth',
						statements: new StatementList( [
							new Statement( new PropertyName( 'Date' ), TextType.typeName, newStringValue( date ) ),
							new Statement( new PropertyName( 'Place' ), TextType.typeName, newStringValue( place ) ),
						] ),
					} );
				}

				function pageAfterTheWrite( ...births: Subject[] ): ( wiki: Wiki ) => void {
					return ( wiki ) => wiki.getPageSubjects.mockImplementation( ( pageId: number ) => Promise.resolve( pageHolding( pageId, births ) ) );
				}

				// `whenTheHostIsWritten` changes what the wiki holds as the host's write lands.
				async function saveFailingAfterTheHost(
					onSave: Mock,
					whenTheHostIsWritten: ( wiki: Wiki ) => void,
					written = hostAt( 50, WRITTEN_LABEL ),
				): Promise<VueWrapper> {
					const wiki = wikiHolding(
						[ hostWithFriendSchema, birthWithPlaceSchema, friendSchema ],
						[ hostAt( null, 'Test Subject' ), birthAt( '1881', 'Malaga' ), birthAt( '1700', 'Lisbon', FRIENDS_BIRTH_ID ) ],
					);
					wiki.getSubjectForEditing.mockResolvedValue( newSubject( {
						id: FRIEND_ID,
						label: 'Friend',
						schemaName: 'Person',
						statements: new StatementList( [ relationTo( 'Births', FRIENDS_BIRTH_ID ) ] ),
					} ) );
					onSave
						.mockImplementationOnce( async () => {
							storeAsWritten( written );
							whenTheHostIsWritten( wiki );
						} )
						.mockRejectedValueOnce( new ValidationFailedError( [] ) );
					const wrapper = mountComponent( true, {}, onSave, hostWithFriendSchema, wiki.provide, hostAt( 41, 'Test Subject' ) );
					await flushPromises();
					wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( FRIEND_ID ) );
					await flushPromises();
					await typeInto( controlOf( wrapper, 'Date', 'input' ), TYPED_DATE );
					wrapper.findAllComponents( SubjectEditPane )[ 1 ].findComponent( SubjectEditor ).vm.$emit( 'change' );

					await save( wrapper );

					return wrapper;
				}

				function datesShown( wrapper: VueWrapper ): string[] {
					return wrapper.findAll( '.cdx-field' )
						.filter( ( field ) => field.find( '.cdx-label__label__text' ).text() === 'Date' )
						.map( ( field ) => ( field.get( 'input' ).element as HTMLInputElement ).value );
				}

				it( 'keeps a change merged into a Dependent Subject when it is edited and saved again', async () => {
					const onSave = vi.fn().mockResolvedValue( undefined );
					const wrapper = await saveFailingAfterTheHost( onSave, pageAfterTheWrite( birthAt( TYPED_DATE, 'Málaga, Spain' ) ) );

					await typeInto( controlOf( wrapper, 'Date', 'input' ), '26 October 1881' );
					await save( wrapper );

					const [ birth ] = callsTo( onSave, 'save' )[ 2 ].dependentSubjects as DependentSubjects;
					expect( birth.statements.get( new PropertyName( 'Place' ) ).value ).toEqual( newStringValue( 'Málaga, Spain' ) );
				} );

				// The friend's Birth, whose write failed, stays as it was beside them.
				it( 'shows a Dependent Subject the write merged in, which the form did not hold', async () => {
					const SECOND_BIRTH_ID = 's1birthBBBBBBB1';

					const wrapper = await saveFailingAfterTheHost(
						vi.fn().mockResolvedValue( undefined ),
						pageAfterTheWrite( birthAt( TYPED_DATE, 'Malaga' ), birthAt( '1900', 'Paris', SECOND_BIRTH_ID ) ),
						hostAt( 50, WRITTEN_LABEL, [ BIRTH_ID, SECOND_BIRTH_ID ] ),
					);

					expect( datesShown( wrapper ) ).toEqual( [ TYPED_DATE, '1900', '1700' ] );
				} );

				it( 'writes along no Dependent Subject it read again that nobody edited since', async () => {
					const onSave = vi.fn().mockResolvedValue( undefined );
					const wrapper = await saveFailingAfterTheHost( onSave, pageAfterTheWrite( birthAt( TYPED_DATE, 'Malaga' ) ) );

					await wrapper.findComponent( SubjectEditor ).vm.$emit( 'change' );
					await save( wrapper );

					expect( callsTo( onSave, 'save' )[ 2 ].dependentSubjects ).toEqual( [] );
				} );

				it( 'holds the next save back while the Subjects it wrote start over', async () => {
					const wrapper = await saveFailingAfterTheHost(
						vi.fn().mockResolvedValue( undefined ),
						( wiki ) => wiki.getPageSubjects.mockReturnValue( new Promise( () => {
							// Intentionally never settles.
						} ) ),
					);

					expect( wrapper.findComponent( SummaryAction ).props( 'saveDisabled' ) ).toBe( true );
				} );

				it( 'shows what it wrote when the Dependent Subjects cannot be read again', async () => {
					vi.spyOn( console, 'error' ).mockImplementation( () => undefined );

					const wrapper = await saveFailingAfterTheHost( vi.fn(), ( wiki ) => wiki.getPageSubjects.mockRejectedValue( new Error( 'read failed' ) ) );

					expect( ( wrapper.findAllComponents( SubjectEditPane )[ 0 ].vm as any ).label ).toBe( WRITTEN_LABEL );
					expect( datesShown( wrapper ) ).toEqual( [ TYPED_DATE, '1700' ] );
				} );
			} );

			it( 'writes what was typed into a Dependent Subject whose removal was undone', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const wrapper = mountHostOf( [ BIRTH_ID ], [ storedBirth( BIRTH_ID, '1881' ) ], onSave );
				await flushPromises();
				await typeInto( controlOf( wrapper, 'Date', 'input' ), '25 October 1881' );

				await removeBirth( wrapper, 0 );
				await undoRemoval( wrapper );
				await save( wrapper );

				const [ written ] = callsTo( onSave, 'save' )[ 0 ].dependentSubjects as DependentSubjects;
				expect( written.statements.get( new PropertyName( 'Date' ) ).value ).toEqual( newStringValue( '25 October 1881' ) );
			} );

			describe( 'showing an error the edit introduces', () => {
				beforeEach( () => {
					wikiConfig.wgNeoWikiEnforceValidation = true;
					useSubjectStore().validateSubjectUpdate = vi.fn( ( id: SubjectId ) =>
						Promise.resolve( id.text === BIRTH_ID ? [ introducedError( 'Date' ) ] : [] ) );
				} );

				// Blur-only, as every test here is: the dry-run runs when the field is left.
				async function editTheBirthDate( wrapper: VueWrapper ): Promise<void> {
					const field = controlOf( wrapper, 'Date', 'input' );
					await typeInto( field, '25 October 1881' );
					await new DOMWrapper( field ).trigger( 'focusout' );
					await flushPromises();
				}

				async function mountWithTheFirstOfTwoBirthsShowingTheError(): Promise<VueWrapper> {
					const wrapper = mountHostOf(
						[ BIRTH_ID, SECOND_BIRTH_ID ],
						[ storedBirth( BIRTH_ID, '1881' ), storedBirth( SECOND_BIRTH_ID, '1882' ) ],
						vi.fn(),
					);
					await flushPromises();
					await editTheBirthDate( wrapper );
					expect( saveDisabled( wrapper ) ).toBe( true );

					return wrapper;
				}

				it( 'disables save', async () => {
					const wrapper = mountHostOf( [ BIRTH_ID ], [ storedBirth( BIRTH_ID, '1881' ) ], vi.fn() );
					await flushPromises();

					await editTheBirthDate( wrapper );

					expect( saveDisabled( wrapper ) ).toBe( true );
				} );

				it( 'disables save for an error on a Dependent Subject inside another', async () => {
					useSubjectStore().validateSubjectUpdate = vi.fn( ( id: SubjectId ) =>
						Promise.resolve( id.text === RECORD_ID ? [ introducedError( 'Archive' ) ] : [] ) );
					const wrapper = mountHostOf( [ BIRTH_ID ], [ storedBirth( BIRTH_ID, '1881', RECORD_ID ), storedRecord ], vi.fn() );
					await flushPromises();

					const archive = controlOf( wrapper, 'Archive', 'input' );
					await typeInto( archive, 'Archivo Municipal' );
					await new DOMWrapper( archive ).trigger( 'focusout' );
					await flushPromises();

					expect( saveDisabled( wrapper ) ).toBe( true );
				} );

				it( 'enables save once that Dependent Subject is removed', async () => {
					const wrapper = await mountWithTheFirstOfTwoBirthsShowingTheError();

					await removeBirth( wrapper, 0 );

					expect( saveDisabled( wrapper ) ).toBe( false );
				} );

				it( 'disables save again once the removal is undone', async () => {
					const wrapper = await mountWithTheFirstOfTwoBirthsShowingTheError();
					await removeBirth( wrapper, 0 );

					await undoRemoval( wrapper );

					expect( saveDisabled( wrapper ) ).toBe( true );
				} );
			} );

			it( 'writes an edited Dependent Subject once, not again with a later save', async () => {
				const onSave = vi.fn().mockResolvedValue( undefined );
				const wrapper = mountHostOf( [ BIRTH_ID ], [ storedBirth( BIRTH_ID, '1881', RECORD_ID ), storedRecord ], onSave );
				await flushPromises();
				await typeInto( controlOf( wrapper, 'Date', 'input' ), '25 October 1881' );
				await save( wrapper );
				onSave.mockClear();

				await typeInto( controlOf( wrapper, 'Archive', 'input' ), 'Archivo Municipal' );
				await save( wrapper );

				expect( idsWrittenAlong( onSave ) ).toEqual( [ RECORD_ID ] );
			} );

			describe( 'with a relation field of their own', () => {
				const citySchema = newSchema( { title: 'City', description: 'A city', properties: new PropertyDefinitionList( [] ) } );
				const birthWithPlaceSchema = newSchema( {
					title: 'Birth',
					description: 'A birth',
					properties: new PropertyDefinitionList( [
						createPropertyDefinitionFromJson( 'Place', { type: 'relation', targetSchemas: [ 'City' ] } ),
					] ),
					subjectsAreDependent: true,
				} );

				function mountHostOfBirthWithPlace( onCreate: Mock ): VueWrapper {
					const host = newSubject( {
						id: rootSubjectId,
						label: 'Test Subject',
						statements: new StatementList( [ relationTo( 'Births', BIRTH_ID ) ] ),
						pageIdentifiers: hostPage,
					} );
					const birth = newSubject( { id: BIRTH_ID, label: null, schemaName: 'Birth' } );

					// The real Teleport: its stub remounts the panes when a created Subject brings the navigator in.
					return mountComponent(
						true, { teleport: false }, vi.fn().mockResolvedValue( undefined ), hostOfBirthsSchema,
						wikiHolding( [ hostOfBirthsSchema, birthWithPlaceSchema, citySchema ], [ host, birth ] ).provide,
						host, undefined, onCreate,
					);
				}

				// Picked by position, as a user picks it: the Place field offers "Create a new City" last.
				async function createCityFromPlace( wrapper: VueWrapper ): Promise<void> {
					const lookup = wrapper.findComponent( DependentSubjectEditor ).findComponent( CdxLookup );
					const items = lookup.props( 'menuItems' ) as MenuItemData[];

					lookup.vm.$emit( 'update:selected', items[ items.length - 1 ].value );
					await flushPromises();
				}

				function schemasCreated( onCreate: Mock ): string[] {
					return callsTo( onCreate, 'create' ).map( ( call ) => ( call.subject as NewSubject ).schemaName );
				}

				beforeEach( () => {
					useSubjectStore().validateSubject = vi.fn().mockResolvedValue( [] );
				} );

				it( 'creates a Subject made inside a Dependent Subject whose removal was undone', async () => {
					const onCreate = vi.fn().mockResolvedValue( undefined );
					const wrapper = mountHostOfBirthWithPlace( onCreate );
					await flushPromises();
					await createCityFromPlace( wrapper );

					await removeBirth( wrapper, 0 );
					await undoRemoval( wrapper );
					await save( wrapper );

					expect( schemasCreated( onCreate ) ).toEqual( [ 'City' ] );
				} );
			} );
		} );

		it( 'shows the Dependent Subjects of the Subject it edits, read from its page', async () => {
			const wrapper = mountComponent(
				true, {}, undefined, hostSchema,
				wikiHolding( [ hostSchema, birthSchema ], [ hostPointingAtBirth, birthBorn( '25 October 1881' ) ] ).provide,
				hostPointingAtBirth,
			);
			await flushPromises();

			expect( ( controlOf( wrapper, 'Date', 'input' ) as HTMLInputElement ).value ).toBe( '25 October 1881' );
		} );

		it( 'opens on one read of each Schema its relation fields target', async () => {
			const bornInACitySchema = newSchema( {
				title: 'TestSchema',
				properties: new PropertyDefinitionList( [
					createPropertyDefinitionFromJson( 'Birth', { type: 'relation', targetSchemas: [ 'Birth' ] } ),
					createPropertyDefinitionFromJson( 'City', { type: 'relation', targetSchemas: [ 'City' ] } ),
					createPropertyDefinitionFromJson( 'Other cities', { type: 'relation', targetSchemas: [ 'City' ], multiple: true } ),
				] ),
			} );
			const schemaLookup = new InMemorySchemaLookup( [ bornInACitySchema, birthSchema, newSchema( { title: 'City' } ) ] );
			const findSchema = vi.spyOn( schemaLookup, 'findSchema' );
			const fetchAllSchemaSummaries = vi.spyOn( useSchemaStore(), 'fetchAllSchemaSummaries' );

			mountComponent( true, {}, undefined, bornInACitySchema, { [ Service.SchemaRepository ]: schemaLookup } );
			await flushPromises();

			expect( findSchema.mock.calls.flat().sort() ).toEqual( [ 'Birth', 'City' ] );
			expect( fetchAllSchemaSummaries ).not.toHaveBeenCalled();
		} );

		it( 'edits inline the Dependent Subjects a Schema saved from the editor starts to target', async () => {
			const wrapper = mountComponent(
				true, { SchemaEditorDialog: true }, undefined, schemaWithProperty( 'name' ),
				wikiHolding( [ hostSchema, birthSchema ], [ hostPointingAtBirth, birthBorn( '25 October 1881' ) ] ).provide,
				hostPointingAtBirth,
			);
			await flushPromises();
			await openSchemaEditor( wrapper );

			wrapper.findComponent( SchemaEditorDialog ).vm.$emit( 'saved', hostSchema );
			await flushPromises();

			expect( wrapper.findComponent( { name: 'DependentSubjectsInput' } ).exists() ).toBe( true );
		} );

		it( 'opens a related Subject together with its Dependent Subjects', async () => {
			const related = newSubject( {
				id: 's22222222222222',
				label: 'Related',
				statements: hostPointingAtBirth.getStatements(),
				pageIdentifiers: hostPage,
			} );
			const wiki = wikiHolding( [ hostSchema, birthSchema ], [ related, birthBorn( '1881' ) ] );
			wiki.getSubjectForEditing.mockResolvedValue( related );
			const wrapper = mountComponent( true, {}, undefined, mockSchema, wiki.provide );
			await flushPromises();

			wrapper.findComponent( SubjectEditPane ).vm.$emit( 'edit-relation-target', new SubjectId( 's22222222222222' ) );
			await flushPromises();

			expect( ( controlOf( wrapper, 'Date', 'input' ) as HTMLInputElement ).value ).toBe( '1881' );
		} );

		it( 'opens once the Dependent Subjects of the Subject it edits are read, not before', async () => {
			const wiki = wikiReadingOnRelease();
			const wrapper = mountComponent( true, {}, undefined, hostSchema, wiki.provide, hostPointingAtBirth );
			await flushPromises();
			expect( wrapper.findComponent( CdxDialog ).props( 'open' ) ).toBe( false );

			wiki.release();
			await flushPromises();

			expect( wrapper.findComponent( CdxDialog ).props( 'open' ) ).toBe( true );
		} );

		describe( 'while reading what its form needs takes a while', () => {
			let releasePage!: () => void;

			function mountReadingSlowly(): VueWrapper {
				const wiki = wikiReadingOnRelease();
				releasePage = wiki.release;

				return mountComponent( true, {}, undefined, hostSchema, wiki.provide, hostPointingAtBirth );
			}

			function showsPending( wrapper: VueWrapper ): boolean {
				return wrapper.findComponent( CdxDialog ).props( 'open' ) === true &&
					wrapper.find( '[role="progressbar"]' ).exists();
			}

			beforeEach( () => {
				vi.useFakeTimers();
			} );

			afterEach( () => {
				vi.useRealTimers();
			} );

			it( 'shows that it is reading, without the form or its save', async () => {
				const wrapper = mountReadingSlowly();
				await flushPromises();

				await vi.advanceTimersByTimeAsync( 300 );

				expect( showsPending( wrapper ) ).toBe( true );
				expect( wrapper.find( '[aria-busy="true"]' ).exists() ).toBe( true );
				expect( wrapper.findComponent( SubjectEditor ).exists() ).toBe( false );
				expect( wrapper.findComponent( SummaryAction ).exists() ).toBe( false );
			} );

			// The dialog's own progress bar takes over from the page's.
			it( 'leaves the page showing no editor opening once it shows that it is reading', async () => {
				mountReadingSlowly();
				await flushPromises();

				await vi.advanceTimersByTimeAsync( 300 );

				expect( editorOpening.inProgress.value ).toBe( false );
			} );

			it( 'shows nothing for the moment a quick read takes', async () => {
				const wrapper = mountReadingSlowly();
				await flushPromises();

				await vi.advanceTimersByTimeAsync( 250 );

				expect( wrapper.findComponent( CdxDialog ).props( 'open' ) ).toBe( false );
			} );

			it( 'shows the form in place of the pending state once it is read', async () => {
				const wrapper = mountReadingSlowly();
				await flushPromises();
				await vi.advanceTimersByTimeAsync( 300 );

				releasePage();
				await flushPromises();

				expect( showsPending( wrapper ) ).toBe( false );
				expect( ( controlOf( wrapper, 'Date', 'input' ) as HTMLInputElement ).value ).toBe( '1881' );
			} );

			it( 'tells its host it shows only once the form does', async () => {
				const wrapper = mountReadingSlowly();
				await flushPromises();

				await vi.advanceTimersByTimeAsync( 300 );

				expect( exposedToHost( wrapper ).shown ).toBe( false );
				expect( exposedToHost( wrapper ).visible ).toBe( true );
			} );
		} );

		it( 'tells its host it shows once the Dependent Subjects of the Subject it edits are read', async () => {
			const wiki = wikiReadingOnRelease();
			const wrapper = mountComponent( true, {}, undefined, hostSchema, wiki.provide, hostPointingAtBirth );
			await flushPromises();
			expect( exposedToHost( wrapper ).shown ).toBe( false );

			wiki.release();
			await flushPromises();

			expect( exposedToHost( wrapper ).shown ).toBe( true );
		} );

		it( 'closes, saying so, when the Dependent Subjects of the Subject it edits cannot be read', async () => {
			vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
			const wiki = wikiHolding( [ hostSchema, birthSchema ], [] );
			wiki.getPageSubjects.mockRejectedValue( new Error( 'read failed' ) );

			const wrapper = mountComponent( true, {}, undefined, hostSchema, wiki.provide, hostPointingAtBirth );
			await flushPromises();

			expect( mw.notify ).toHaveBeenCalledWith( 'neowiki-subject-editor-load-error', { type: 'error' } );
			expect( wrapper.emitted( 'update:open' ) ).toEqual( [ [ false ] ] );
		} );

		it( 'says nothing of a read that fails after its host took it away', async () => {
			vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
			let failPage!: () => void;
			const wiki = wikiHolding( [ hostSchema, birthSchema ], [] );
			wiki.getPageSubjects.mockImplementation( () => new Promise( ( _resolve, reject ) => {
				failPage = () => reject( new Error( 'read failed' ) );
			} ) );
			const wrapper = mountComponent( true, {}, undefined, hostSchema, wiki.provide, hostPointingAtBirth );
			await flushPromises();

			wrapper.unmount();
			failPage();
			await flushPromises();

			expect( mw.notify ).not.toHaveBeenCalled();
		} );

		it( 'edits the Subject the host replaced it with, though the read for the one before lands later', async () => {
			let releaseFirstPage!: () => void;
			const firstRoot = newSubject( { id: 's1firstAAAAAAA1', label: 'First root', pageIdentifiers: hostPage } );
			const secondRoot = newSubject( { id: 's1secondAAAAAA1', label: 'Second root', pageIdentifiers: new PageIdentifiers( 77, 'Other page' ) } );
			const wiki = wikiHolding( [ hostSchema, birthSchema ], [] );
			wiki.getPageSubjects.mockImplementation( ( pageId: number ) => pageId === hostPage.getPageId() ?
				new Promise( ( resolve ) => {
					releaseFirstPage = () => resolve( pageHolding( pageId, [ firstRoot ] ) );
				} ) :
				Promise.resolve( pageHolding( pageId, [ secondRoot ] ) ) );
			const wrapper = mountComponent(
				true, {}, undefined, hostSchema, wiki.provide,
				firstRoot.withStatements( hostPointingAtBirth.getStatements() ),
			);
			await flushPromises();

			await wrapper.setProps( { subject: secondRoot.withStatements( hostPointingAtBirth.getStatements() ) } );
			await flushPromises();
			releaseFirstPage();
			await flushPromises();

			expect( titleText( wrapper ) ).toBe( 'Second root' );
		} );

		it( 'reads the Dependent Subjects of a Subject of another Schema it is opened on', async () => {
			const wrapper = mountComponent(
				true, {}, undefined, mockSchema,
				wikiHolding( [ mockSchema, hostSchema, birthSchema ], [ hostPointingAtBirth, birthBorn( '1881' ) ] ).provide,
			);
			await flushPromises();
			await wrapper.setProps( { open: false } );

			await wrapper.setProps( { open: true, subject: hostPointingAtBirth, schema: hostSchema } );
			await flushPromises();

			expect( ( controlOf( wrapper, 'Date', 'input' ) as HTMLInputElement ).value ).toBe( '1881' );
		} );

		describe( 'of a Subject the wiki does not hold yet', () => {
			beforeEach( () => {
				useSubjectStore().validateSubject = vi.fn().mockResolvedValue( [] );
			} );

			function mountNewRoot( stubs: Record<string, any>, onCreate: Mock ): VueWrapper {
				return mountComponent(
					true, stubs, undefined, requiredBirthSchema, wikiHolding( [ requiredBirthSchema, birthSchema ], [] ).provide,
					newRoot, undefined, onCreate, { rootIsNew: true },
				);
			}

			it( 'starts it with the Dependent Subject a required field needs', async () => {
				const wrapper = mountNewRoot( {}, vi.fn() );
				await flushPromises();

				expect( wrapper.findAll( '.ext-neowiki-dependent-subject-editor' ) ).toHaveLength( 1 );
			} );

			it( 'creates it together with its Dependent Subjects', async () => {
				const birth = newSubject( { id: MINTED_ID, label: null, schemaName: 'Birth' } );
				editorDependentSubjectsBySchema = { TestSchema: [ birth ] };
				const onCreate = vi.fn().mockResolvedValue( undefined );
				const wrapper = mountNewRoot( saveButtonTestStubs, onCreate );
				await flushPromises();

				await saveAfterAChange( wrapper );

				expect( callsTo( onCreate, 'create' )[ 0 ].dependentSubjects ).toEqual( [
					{ id: new SubjectId( MINTED_ID ), schemaName: 'Birth', statements: birth.getStatements() },
				] );
			} );

			it( 'withholds the complaint about a relation to a Dependent Subject it starts with', async () => {
				useSubjectStore().validateSubject = vi.fn().mockResolvedValue( [ {
					propertyName: 'Birth',
					code: 'relation-target-not-found',
					args: [ MINTED_ID ],
					severity: 'warning',
					valuePartIndex: null,
				} ] );
				const wrapper = mountNewRoot( saveButtonTestStubs, vi.fn() );
				await flushPromises();

				expect( wrapper.findComponent( SubjectEditor ).props( 'serverViolations' ) ).toEqual( [] );
			} );
		} );
	} );
} );
