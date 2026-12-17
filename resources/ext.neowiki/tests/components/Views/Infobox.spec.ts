import { mount, VueWrapper, flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Infobox from '@/components/Views/Infobox.vue';
import { Subject } from '@/domain/Subject.ts';
import type { DependentSubjects, SubjectEdit } from '@/domain/SubjectEdit.ts';
import { StatementList } from '@/domain/StatementList.ts';
import { Statement } from '@/domain/Statement.ts';
import { createPropertyDefinitionFromJson, PropertyName } from '@/domain/PropertyDefinition.ts';
import { TextType } from '@/domain/propertyTypes/Text.ts';
import { NumberType } from '@/domain/propertyTypes/Number.ts';
import { UrlType } from '@/domain/propertyTypes/Url.ts';
import { newNumberValue, newStringValue } from '@/domain/Value.ts';
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { PropertyDefinitionList } from '@/domain/PropertyDefinitionList.ts';
import { createPinia, setActivePinia } from 'pinia';
import { useSchemaStore } from '@/stores/SchemaStore.ts';
import { Service } from '@/NeoWikiServices.ts';
import { useSubjectStore } from '@/stores/SubjectStore.ts';
import type { SubjectRepository } from '@/domain/SubjectRepository.ts';
import SubjectEditorDialog from '@/components/SubjectEditor/SubjectEditorDialog.vue';
import { CdxButton } from '@wikimedia/codex';
import {
	createI18nMock,
	holdAnotherEditorOpening,
	lazyComponentsRendered,
	setupMwMock,
	stubUpdateTooltipAccessKeys,
} from '../../VueTestHelpers.ts';
import { editorOpening } from '@/presentation/EditorOpening.ts';
import { newDisplayRules, newSubject, newSchema } from '@/TestHelpers.ts';
import { Layout } from '@/domain/Layout.ts';

const $i18n = createI18nMock();

describe( 'Infobox', () => {
	beforeEach( () => {
		setupMwMock( {
			functions: [ 'message', 'msg', 'config', 'language' ],
		} );
		( globalThis as any ).mw.util = {
			getUrl: vi.fn( ( title: string ) => `/wiki/${ title }` ),
		};
		stubUpdateTooltipAccessKeys();
	} );

	let pinia: ReturnType<typeof createPinia>;
	let schemaStore: any;
	let subjectStore: any;
	const getSubjectForEditingMock = vi.fn();
	const getSchemaMock = vi.fn();
	const updateSubjectMock = vi.fn();

	const mockSchema = newSchema( {
		title: 'TestSchema',
		description: 'A test schema',
		properties: new PropertyDefinitionList( [
			createPropertyDefinitionFromJson( 'name', { type: TextType.typeName } ),
			createPropertyDefinitionFromJson( 'age', { type: NumberType.typeName } ),
			createPropertyDefinitionFromJson( 'website', { type: UrlType.typeName } ),
		] ),
	} );

	const mockSubject = newSubject( {
		id: 's1demo5sssssss1',
		label: 'Test Subject',
		schemaName: 'TestSchema',
		statements: new StatementList( [
			new Statement(
				new PropertyName( 'name' ), TextType.typeName, newStringValue( 'John Doe', 'Jane Doe' ),
			),
			new Statement(
				new PropertyName( 'age' ), NumberType.typeName, newNumberValue( 30 ),
			),
			new Statement(
				new PropertyName( 'website' ), UrlType.typeName, newStringValue( 'https://example.com' ),
			),
		] ),
	} );

	const mountComponent = ( subject: Subject, canEditSubject: boolean, layout?: Layout ): VueWrapper => mount( Infobox, {
		props: {
			subjectId: subject.getId(),
			canEditSubject: canEditSubject,
			layout,
		},
		global: {
			mocks: {
				$i18n,
			},
			plugins: [ pinia ],
			provide: {
				[ Service.ComponentRegistry ]: NeoWikiExtension.getInstance().getTypeSpecificComponentRegistry(),
				[ Service.SchemaPermissionHints ]: NeoWikiExtension.getInstance().newSchemaPermissionHints(),
				[ Service.PropertyTypeRegistry ]: NeoWikiExtension.getInstance().getPropertyTypeRegistry(),
				[ Service.SubjectRepository ]: { getSubjectForEditing: getSubjectForEditingMock },
				[ Service.SchemaRepository ]: { getSchema: getSchemaMock },
			},
		},
	} );

	beforeEach( () => {
		pinia = createPinia();
		setActivePinia( pinia );

		schemaStore = useSchemaStore();
		schemaStore.setSchema( 'TestSchema', mockSchema );

		subjectStore = useSubjectStore();
		subjectStore.setSubject( mockSubject );
		subjectStore.validateSubjectUpdate = vi.fn().mockResolvedValue( [] );

		// openEditor reads through the injected repositories, not the stores the display renders from.
		getSubjectForEditingMock.mockReset();
		getSchemaMock.mockReset();

		// Saving goes through SubjectStore, which reaches its repository off the extension
		// singleton rather than through injection.
		updateSubjectMock.mockReset();
		vi.spyOn( NeoWikiExtension.getInstance(), 'getSubjectRepository' )
			.mockReturnValue( { updateSubject: updateSubjectMock } as unknown as SubjectRepository );
	} );

	afterEach( () => {
		vi.restoreAllMocks();
	} );

	// A reader of German, and a Schema labelling two of its three properties in German and one in English.
	function readsGermanLabels(): void {
		setupMwMock( { functions: [ 'message', 'msg', 'config', 'language', 'util' ], config: { wgUserLanguage: 'de' } } );
		schemaStore.setSchema( 'TestSchema', newSchema( {
			title: 'TestSchema',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'name', { type: TextType.typeName, labels: { en: 'Name', de: 'Name (de)' } } ),
				createPropertyDefinitionFromJson( 'age', { type: NumberType.typeName, labels: { de: 'Alter' } } ),
				createPropertyDefinitionFromJson( 'website', { type: UrlType.typeName } ),
			] ),
		} ) );
	}

	it( 'renders the title correctly', () => {
		const wrapper = mountComponent( mockSubject, false );

		expect( wrapper.find( '.ext-neowiki-infobox__title' ).text() ).toBe( 'Test Subject' );
	} );

	// The infobox heading is article content a reader sees, and is ADR 31's own example of a name
	// nobody chose.
	it( 'marks a title the server generated', () => {
		const generated = newSubject( {
			id: 's1demo5sssssss2',
			label: null,
			displayNameIsGenerated: true,
			schemaName: 'TestSchema',
		} );

		subjectStore.setSubject( generated );

		const wrapper = mountComponent( generated, false );

		expect( wrapper.find( '.ext-neowiki-infobox__title' ).text() ).toBe( '(s1demo5sssssss2)' );
	} );

	it( 'renders statements correctly', () => {
		const wrapper = mountComponent( mockSubject, false );

		// The badge's visible text, not the wrapper's: the wrapper also holds the
		// visually-hidden noun that names the concept for a screen reader.
		const schema = wrapper.find( '.ext-neowiki-schema-name__text' );
		expect( schema.text() ).toBe( 'TestSchema' );

		const statementElements = wrapper.findAll( '.ext-neowiki-infobox__item' );
		expect( statementElements ).toHaveLength( 3 ); // 3 properties + schema

		expect( statementElements[ 0 ].find( '.ext-neowiki-infobox__property' ).text() ).toBe( 'name' );
		expect( statementElements[ 0 ].find( '.ext-neowiki-infobox__value' ).text() ).toBe( 'John Doe, Jane Doe' );

		expect( statementElements[ 1 ].find( '.ext-neowiki-infobox__property' ).text() ).toBe( 'age' );
		expect( statementElements[ 1 ].find( '.ext-neowiki-infobox__value' ).text() ).toBe( '30' );

		expect( statementElements[ 2 ].find( '.ext-neowiki-infobox__property' ).text() ).toBe( 'website' );
		const linkElement = statementElements[ 2 ].find( '.ext-neowiki-infobox__value a' );
		expect( linkElement.attributes( 'href' ) ).toBe( 'https://example.com' );
		expect( linkElement.text() ).toBe( 'example.com' );
	} );

	it( 'shows the properties of a Layout it is handed, in that Layout\'s order', () => {
		const layout = new Layout( 'Unsaved', 'TestSchema', 'infobox', '', newDisplayRules( 'website', 'name' ), {} );

		const wrapper = mountComponent( mockSubject, false, layout );

		expect( wrapper.findAll( '.ext-neowiki-infobox__property' ).map( ( property ) => property.text() ) )
			.toEqual( [ 'website', 'name' ] );
	} );

	it( 'marks each property\'s row with the property\'s name, not its label', () => {
		readsGermanLabels();

		const wrapper = mountComponent( mockSubject, false );

		expect( wrapper.findAll( '.ext-neowiki-infobox__item' ).map( ( item ) => item.attributes( 'data-mw-neowiki-property' ) ) )
			.toEqual( [ 'name', 'age', 'website' ] );
	} );

	it( 'names each property by its label in the reader\'s language', () => {
		readsGermanLabels();

		const wrapper = mountComponent( mockSubject, false );

		expect( wrapper.findAll( '.ext-neowiki-infobox__property' ).map( ( property ) => property.text() ) )
			.toEqual( [ 'Name (de)', 'Alter', 'website' ] );
	} );

	it( 'renders without statements when subject has no statements', () => {
		const emptySubject = newSubject( { id: 's1demo6sssssss1', label: 'Empty Subject', schemaName: 'TestSchema' } );

		subjectStore.setSubject( emptySubject );

		const wrapper = mountComponent( emptySubject, false );

		const statementElements = wrapper.findAll( '.ext-neowiki-infobox__item' );
		expect( statementElements ).toHaveLength( 0 );
	} );

	it( 'does not render SubjectEditor button when canEditSubject is false', () => {
		const wrapper = mountComponent( mockSubject, false );

		expect( wrapper.findComponent( CdxButton ).exists() ).toBe( false );
	} );

	it( 'renders SubjectEditor button when canEditSubject is true', () => {
		const wrapper = mountComponent( mockSubject, true );

		const editButton = wrapper.findComponent( { name: 'CdxButton', props: { 'aria-label': 'neowiki-infobox-edit-link' } } );
		expect( editButton.exists() ).toBe( true );
	} );

	// What loads the editing code as the pointer or focus nears it.
	it( 'marks its edit button as an editing control', () => {
		const wrapper = mountComponent( mockSubject, true );

		expect( wrapper.find( '[aria-label="neowiki-infobox-edit-link"]' ).attributes() )
			.toHaveProperty( 'data-mw-neowiki-editing-control' );
	} );

	it( 'opens the dialog on the subject and schema fetched from the repositories', async () => {
		// Values the stores do not hold, so the assertions can only pass if the dialog was
		// handed the repositories' data rather than a registry read.
		const freshSubject = newSubject( { id: mockSubject.getId(), label: 'Fetched Subject', schemaName: 'TestSchema' } );
		const freshSchema = newSchema( { title: 'TestSchema', description: 'Fetched schema', properties: new PropertyDefinitionList( [] ) } );
		getSubjectForEditingMock.mockResolvedValue( freshSubject );
		getSchemaMock.mockResolvedValue( freshSchema );

		const wrapper = mountComponent( mockSubject, true );

		expect( wrapper.findComponent( SubjectEditorDialog ).exists() ).toBe( false );

		const editButton = wrapper.findComponent( { name: 'CdxButton', props: { 'aria-label': 'neowiki-infobox-edit-link' } } );
		await editButton.trigger( 'click' );
		await flushPromises();

		expect( getSubjectForEditingMock ).toHaveBeenCalledWith( mockSubject.getId() );
		expect( getSchemaMock ).toHaveBeenCalledWith( 'TestSchema' );
		const dialog = wrapper.findComponent( SubjectEditorDialog );
		expect( dialog.props( 'open' ) ).toBe( true );
		expect( dialog.props( 'subject' ) ).toStrictEqual( freshSubject );
		expect( dialog.props( 'schema' ) ).toStrictEqual( freshSchema );
	} );

	it( 'is opening an editor from the click until its dialog shows', async () => {
		let finishRead!: ( subject: Subject ) => void;
		getSubjectForEditingMock.mockReturnValue( new Promise<Subject>( ( resolve ) => {
			finishRead = resolve;
		} ) );
		getSchemaMock.mockResolvedValue( mockSchema );
		const wrapper = mountComponent( mockSubject, true );

		await wrapper.find( '[aria-label="neowiki-infobox-edit-link"]' ).trigger( 'click' );
		const whileReading = editorOpening.inProgress.value;
		finishRead( mockSubject );
		await lazyComponentsRendered();

		expect( whileReading ).toBe( true );
		expect( wrapper.findComponent( SubjectEditorDialog ).exists() ).toBe( true );
		expect( editorOpening.inProgress.value ).toBe( false );
	} );

	it( 'opens no editor while another editor is opening', async () => {
		getSubjectForEditingMock.mockResolvedValue( mockSubject );
		getSchemaMock.mockResolvedValue( mockSchema );
		holdAnotherEditorOpening();
		const wrapper = mountComponent( mockSubject, true );

		await wrapper.find( '[aria-label="neowiki-infobox-edit-link"]' ).trigger( 'click' );
		await lazyComponentsRendered();

		expect( wrapper.findComponent( SubjectEditorDialog ).exists() ).toBe( false );
	} );

	it( 'tells its editor when the store says a save changed nothing', async () => {
		getSubjectForEditingMock.mockResolvedValue( mockSubject );
		getSchemaMock.mockResolvedValue( mockSchema );
		vi.spyOn( subjectStore, 'updateSubject' ).mockResolvedValue( false );
		const wrapper = mountComponent( mockSubject, true );
		await wrapper.findComponent( { name: 'CdxButton', props: { 'aria-label': 'neowiki-infobox-edit-link' } } ).trigger( 'click' );
		await flushPromises();

		const changed = await wrapper.findComponent( SubjectEditorDialog ).props( 'onSave' )( mockSubject.edit(), [], 'a summary' );

		expect( changed ).toBe( false );
	} );

	it( 'shows no schema badge for a subject already named after its schema', () => {
		const labelledAfterSchema = newSubject( { id: 's1demo5sssssss2', label: 'TestSchema', schemaName: 'TestSchema' } );
		subjectStore.setSubject( labelledAfterSchema );

		const wrapper = mountComponent( labelledAfterSchema, false );

		expect( wrapper.find( '.ext-neowiki-infobox__title' ).text() ).toBe( 'TestSchema' );
		expect( wrapper.find( '.ext-neowiki-schema-name' ).exists() ).toBe( false );
		// And the heading around it goes too: a wrapper left behind is an empty
		// `role="heading"`, which assistive technology announces as an unnamed level 3.
		expect( wrapper.find( '.ext-neowiki-infobox__schema' ).exists() ).toBe( false );
	} );

	it( 'badges the schema with its label in the reader\'s language', () => {
		const labelled = newSubject( { id: 's1demo5sssssss3', label: 'Labelled', schemaName: 'TestSchema', schemaLabels: { en: 'Test type' } } );
		subjectStore.setSubject( labelled );

		const wrapper = mountComponent( labelled, false );

		expect( wrapper.get( '.ext-neowiki-schema-name__text' ).text() ).toBe( 'Test type' );
	} );

	it( 'renders schema name as a link to the Schema page', () => {
		const wrapper = mountComponent( mockSubject, false );

		const schemaLink = wrapper.find( '.ext-neowiki-infobox__schema a' );
		// Asserted before the attribute checks below: a missed find() yields an empty wrapper
		// whose attributes() are all undefined, which would satisfy them silently.
		expect( schemaLink.exists() ).toBe( true );
		expect( schemaLink.get( '.ext-neowiki-schema-name__text' ).text() ).toBe( 'TestSchema' );
		expect( schemaLink.attributes( 'href' ) ).toBe( '/wiki/Schema:TestSchema' );
		// Same tab: nothing on an article is at risk of being lost by navigating.
		expect( schemaLink.attributes( 'target' ) ).toBeUndefined();
	} );

	describe( 'rendering a Subject saved against an out-of-band Schema change', () => {
		// The display renders a value only when the Schema it holds defines that property, so a save
		// against a Schema that gained a property in another session has to bring both the Subject and
		// that Schema back — otherwise the value the user just entered is invisible until reload.
		const schemaWithCostCentre = newSchema( {
			title: 'TestSchema',
			description: 'A test schema',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'Cost centre', { type: TextType.typeName } ),
			] ),
		} );
		// What the editor hands to onSave, here without the statement the server ends up storing.
		const clientCopy = newSubject( {
			id: mockSubject.getId(),
			label: 'Test Subject',
			schemaName: 'TestSchema',
			revisionId: 1,
		} );
		const persistedSubject = newSubject( {
			id: mockSubject.getId(),
			label: 'Test Subject',
			schemaName: 'TestSchema',
			statements: new StatementList( [
				new Statement( new PropertyName( 'Cost centre' ), TextType.typeName, newStringValue( 'CC-42' ) ),
			] ),
		} );

		async function openEditorAndSave( wrapper: VueWrapper ): Promise<void> {
			await wrapper.findComponent(
				{ name: 'CdxButton', props: { 'aria-label': 'neowiki-infobox-edit-link' } },
			).trigger( 'click' );
			await flushPromises();

			const onSave = wrapper.findComponent( SubjectEditorDialog ).props( 'onSave' ) as
				( edit: SubjectEdit, dependentSubjects: DependentSubjects | null, comment: string ) => Promise<boolean | void>;
			await onSave( clientCopy.edit(), null, 'summary' );
			await flushPromises();
		}

		it( 'renders the value once the save answers with the Subject and its Schema', async () => {
			// Both halves of the response are load-bearing here: the value lives only on the
			// response Subject, and only the response Schema defines the property it sits under.
			getSubjectForEditingMock.mockResolvedValue( clientCopy );
			getSchemaMock.mockResolvedValue( schemaWithCostCentre );
			updateSubjectMock.mockResolvedValue( {
				subjectId: mockSubject.getId(),
				subject: persistedSubject,
				schema: schemaWithCostCentre,
			} );

			const wrapper = mountComponent( mockSubject, true );
			await openEditorAndSave( wrapper );

			expect( wrapper.text() ).toContain( 'Cost centre' );
			expect( wrapper.text() ).toContain( 'CC-42' );
		} );

		it( 'renders the Subject the save returned, not the one handed to it', async () => {
			const canonical = newSubject( {
				id: mockSubject.getId(),
				label: 'Server label',
				schemaName: 'TestSchema',
			} );
			getSubjectForEditingMock.mockResolvedValue( clientCopy );
			getSchemaMock.mockResolvedValue( mockSchema );
			updateSubjectMock.mockResolvedValue( {
				subjectId: mockSubject.getId(),
				subject: canonical,
				schema: null,
			} );

			const wrapper = mountComponent( mockSubject, true );
			await openEditorAndSave( wrapper );

			expect( wrapper.find( '.ext-neowiki-infobox__title' ).text() ).toBe( 'Server label' );
		} );

		it( 'leaves the display alone when the save answers without page context', async () => {
			getSubjectForEditingMock.mockResolvedValue( clientCopy );
			getSchemaMock.mockResolvedValue( mockSchema );
			updateSubjectMock.mockResolvedValue( {
				subjectId: mockSubject.getId(),
				subject: null,
				schema: null,
			} );

			const wrapper = mountComponent( mockSubject, true );
			await openEditorAndSave( wrapper );

			expect( wrapper.find( '.ext-neowiki-infobox__title' ).text() ).toBe( 'Test Subject' );
		} );
	} );
} );
