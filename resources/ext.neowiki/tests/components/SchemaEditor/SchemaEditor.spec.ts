import { DOMWrapper, flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { describe, expect, it, vi, beforeEach, onTestFinished } from 'vitest';
import SchemaEditor, { type SchemaEditorExposes } from '@/components/SchemaEditor/SchemaEditor.vue';
import { LABEL_ROW, propertyRow, SCHEMA_ROW, type PropertyListRow } from '@/components/SchemaEditor/PropertyListRow.ts';
import { errorStatus, type ItemStatus } from '@/components/common/ItemStatus.ts';
import NumberInput from '@/components/Value/NumberInput.vue';
import { Schema } from '@/domain/Schema.ts';
import { PropertyDefinitionList } from '@/domain/PropertyDefinitionList.ts';
import { createPropertyDefinitionFromJson, PropertyName } from '@/domain/PropertyDefinition.ts';
import { TextType } from '@/domain/propertyTypes/Text.ts';
import { newNumberProperty } from '@/domain/propertyTypes/Number.ts';
import { newTextProperty } from '@/domain/propertyTypes/Text.ts';
import { newSchema } from '@/TestHelpers.ts';
import { newRelationProperty } from '@/domain/propertyTypes/Relation.ts';
import { newSelectProperty } from '@/domain/propertyTypes/Select.ts';
import type { PropertyDefinition } from '@/domain/PropertyDefinition.ts';
import {
	afterQueuedTasks,
	createI18nMock,
	findPropertyNameInput,
	installEscapeLayers,
	listenForDialogKeys,
	labelRows,
	labelTextInputs,
	pressKey,
	pressOn,
	renamingWithoutConfirmation,
	reportUnparseableNumber,
	searchLanguageFromHandle,
	selectedText,
	sendKey,
	typeNewPropertyName,
} from '../../VueTestHelpers.ts';
import { NeoWikiTestServices } from '../../NeoWikiTestServices.ts';
import PaneDivider from '@/components/common/PaneDivider.vue';
import { type PropertyRenaming, PropertyRenamingKey } from '@/components/SchemaEditor/PropertyRenaming.ts';
import { shownPropertyRows, type RemovedProperty } from '@/components/SchemaEditor/RemovedProperty.ts';
import { defineComponent, nextTick, ref } from 'vue';
import { createPinia } from 'pinia';

// For the two tests whose selected property is a relation: the real editor mounts the schema
// picker there, which needs an active Pinia that createWrapperWithPropertyEditor does not
// install. saveBlocker() asks the mounted editor for unparseable text before it reads the
// Schema, and the automatic stub answers no method at all.
const PropertyDefinitionEditorStub = defineComponent( {
	name: 'PropertyDefinitionEditor',
	template: '<div class="property-definition-editor-stub"></div>',
	props: {
		property: { type: Object, required: true },
		savedName: { type: String, default: null },
	},
	emits: [ 'update:property-definition' ],
	methods: {
		unparseableInputMessage(): string | null {
			return null;
		},
		focusFirstField(): void {
			// The stub has no field to focus.
		},
		commitName(): boolean {
			return false;
		},
	},
} );

// The list's part: what it shows, and the focus it hands back.
const PropertyListStub = {
	name: 'PropertyList',
	template: '<div class="property-list-stub"></div>',
	props: {
		properties: { type: Object, required: true },
		selection: { type: Object, required: true },
		showsLabelRow: { type: Boolean, required: true },
		statusOf: { type: Function, default: (): null => null },
		removedProperties: { type: Array, default: (): [] => [] },
	},
	emits: [ 'select', 'open', 'addProperty', 'propertyRemoved', 'propertyReordered', 'propertyRestored' ],
	methods: {
		focusSelectedRow(): void {
			// The stub has no rows to focus.
		},
	},
};

// What a host puts in the pane of the Schema's own row: its name field, and its other fields.
const SCHEMA_NAME_FIELD = '<label>The name of the Schema <input class="schema-name"></label>';
const SCHEMA_FIELDS = '<div class="schema-fields"><p>The fields of the Schema</p></div>';

function createWrapper( schema: Schema, props: Record<string, unknown> = {} ): VueWrapper {
	return mount( SchemaEditor, {
		props: {
			initialSchema: schema,
			schemaIsNew: false,
			...props,
		},
		slots: {
			name: SCHEMA_NAME_FIELD,
			schema: SCHEMA_FIELDS,
		},
		global: {
			mocks: {
				$i18n: createI18nMock(),
			},
			stubs: {
				PropertyList: PropertyListStub,
				PropertyDefinitionEditor: PropertyDefinitionEditorStub,
			},
		},
	} );
}

// With the real property list, which focuses the row it is asked to select, attached to the document for the focus.
function createWrapperWithPropertyList( schema: Schema, props: Record<string, unknown> = {} ): VueWrapper {
	const wrapper = mount( SchemaEditor, {
		props: { initialSchema: schema, schemaIsNew: false, ...props },
		slots: { name: SCHEMA_NAME_FIELD, schema: SCHEMA_FIELDS },
		attachTo: document.body,
		global: {
			provide: NeoWikiTestServices.getServices(),
			mocks: { $i18n: createI18nMock() },
			stubs: { PropertyDefinitionEditor: PropertyDefinitionEditorStub },
		},
	} );
	onTestFinished( () => wrapper.unmount() );
	return wrapper;
}

function createWrapperWithPropertyEditor(
	schema: Schema,
	props: Record<string, unknown> = {},
	provide: Record<symbol, unknown> = {},
): VueWrapper {
	return mount( SchemaEditor, {
		props: {
			initialSchema: schema,
			schemaIsNew: false,
			...props,
		},
		global: {
			plugins: [ createPinia() ],
			provide: { ...NeoWikiTestServices.getServices(), ...provide },
			mocks: {
				$i18n: createI18nMock(),
			},
			stubs: {
				PropertyList: PropertyListStub,
				TargetSchemasInput: true,
				SubjectPicker: true,
			},
		},
	} );
}

const LABEL_PANE_TEXT = 'neowiki-schema-editor-subject-label-help';

function selectedRow( wrapper: VueWrapper ): PropertyListRow {
	return wrapper.findComponent( { name: 'PropertyList' } ).props( 'selection' );
}

function selectedPropertyName( wrapper: VueWrapper ): string | undefined {
	const row = selectedRow( wrapper );
	return row.kind === 'property' ? row.name : undefined;
}

function showsSchemaFields( wrapper: VueWrapper ): boolean {
	return wrapper.find( '.schema-fields' ).exists();
}

async function selectProperty( wrapper: VueWrapper, name: string ): Promise<void> {
	await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'select', propertyRow( name ) );
	await flushPromises();
}

function saveBlocker( wrapper: VueWrapper ): ReturnType<SchemaEditorExposes['saveBlocker']> {
	return ( wrapper.vm as unknown as SchemaEditorExposes ).saveBlocker();
}

function editedSchema( wrapper: VueWrapper ): Schema {
	return ( wrapper.vm as unknown as SchemaEditorExposes ).getSchema();
}

async function revealErrors( wrapper: VueWrapper ): Promise<void> {
	( wrapper.vm as unknown as SchemaEditorExposes ).revealErrors();
	await nextTick();
}

function propertyList( wrapper: VueWrapper ): VueWrapper {
	return wrapper.findComponent( { name: 'PropertyList' } );
}

function schemaWith( ...properties: PropertyDefinition[] ): Schema {
	return newSchema( { title: 'Test', description: '', properties: new PropertyDefinitionList( properties ) } );
}

const THREE_PROPERTIES = schemaWith(
	newTextProperty( { name: 'Alpha' } ),
	newTextProperty( { name: 'Beta' } ),
	newTextProperty( { name: 'Gamma' } ),
);

function propertyNames( wrapper: VueWrapper ): string[] {
	return [ ...editedSchema( wrapper ).getPropertyDefinitions() ].map( ( property ) => property.name.toString() );
}

function statusOf( wrapper: VueWrapper, row: PropertyListRow ): ItemStatus | null {
	return wrapper.findComponent( { name: 'PropertyList' } ).props( 'statusOf' )( row );
}

function editSelectedProperty( wrapper: VueWrapper, property: PropertyDefinition ): void {
	wrapper.findComponent( { name: 'PropertyDefinitionEditor' } ).vm.$emit( 'update:propertyDefinition', property );
}

async function removeProperty( wrapper: VueWrapper, name: string ): Promise<void> {
	await propertyList( wrapper ).vm.$emit( 'propertyRemoved', new PropertyName( name ) );
	await flushPromises();
}

// The state switching a property's type to Relation leaves behind.
function relationPropertyWithoutTarget( name: string ): PropertyDefinition {
	return newRelationProperty( { name, targetSchemas: [] } );
}

describe( 'SchemaEditor', () => {

	beforeEach( () => {
		// Real text for the messages asserted on below, to tell a rendered message from its key.
		const messages: Record<string, string> = {
			'neowiki-property-editor-target-schema-required': 'Target schema is required.',
			'neowiki-property-editor-option-label-required': 'Every option needs a label.',
		};

		vi.stubGlobal( 'mw', {
			config: { get: vi.fn( ( key: string ) => ( {
				wgUserLanguage: 'en',
				wgContentLanguage: 'en',
				wgNeoWikiDataLanguages: [ 'en' ],
			} as Record<string, unknown> )[ key ] ) },
			language: { bcp47: ( code: string ) => code },
			notify: vi.fn(),
			msg: vi.fn( ( key: string ) => key ),
			message: vi.fn( ( str ) => ( {
				text: () => messages[ str ] ?? str,
				parse: () => messages[ str ] ?? str,
			} ) ),
		} );
	} );

	it( 'selects the first property by default when properties exist', () => {
		const schema = newSchema( {
			title: 'TestSchema',
			description: 'Description',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName } ),
				createPropertyDefinitionFromJson( 'secondProp', { type: TextType.typeName } ),
			] ),
		} );

		const wrapper = createWrapper( schema );

		expect( selectedPropertyName( wrapper ) ).toBe( 'firstProp' );
		expect( wrapper.findComponent( { name: 'PropertyDefinitionEditor' } ).props( 'property' ).name.toString() ).toBe( 'firstProp' );
		expect( wrapper.text() ).not.toContain( LABEL_PANE_TEXT );
	} );

	it( 'opens a schema without properties on the label pane', () => {
		const schema = newSchema( {
			title: 'EmptySchema',
			description: 'Description',
			properties: new PropertyDefinitionList( [] ),
		} );

		const wrapper = createWrapper( schema );

		expect( selectedRow( wrapper ) ).toEqual( LABEL_ROW );
		expect( wrapper.text() ).toContain( LABEL_PANE_TEXT );
		expect( wrapper.findComponent( { name: 'PropertyDefinitionEditor' } ).exists() ).toBe( false );
	} );

	it( 'opens on the Schema\'s row for a host that asks, showing the host\'s fields', () => {
		const wrapper = createWrapper( newSchema( {
			properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
		} ), { opensOnSchema: true } );

		expect( selectedRow( wrapper ) ).toEqual( SCHEMA_ROW );
		expect( showsSchemaFields( wrapper ) ).toBe( true );
		expect( wrapper.findComponent( { name: 'PropertyDefinitionEditor' } ).exists() ).toBe( false );
		expect( wrapper.text() ).not.toContain( LABEL_PANE_TEXT );
	} );

	it( 'names the host\'s fields after the Schema\'s row, for a field whose label leaves out whose it is', () => {
		const wrapper = createWrapper( newSchema(), { opensOnSchema: true } );

		const group = wrapper.get( '[role="group"]' );

		expect( group.attributes( 'aria-label' ) ).toBe( 'neowiki-schema-editor-schema' );
		expect( group.find( '.schema-fields' ).exists() ).toBe( true );
	} );

	it( 'shows the host\'s fields only while the Schema\'s row is selected', async () => {
		const wrapper = createWrapper( newSchema( {
			properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
		} ) );
		const shownBefore = showsSchemaFields( wrapper );

		await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'select', SCHEMA_ROW );

		expect( shownBefore ).toBe( false );
		expect( selectedRow( wrapper ) ).toEqual( SCHEMA_ROW );
		expect( showsSchemaFields( wrapper ) ).toBe( true );
	} );

	it( 'focuses the first of the host\'s fields once the Schema\'s row is clicked, as a property\'s name is', async () => {
		const wrapper = createWrapperWithPropertyList( newSchema( {
			properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
		} ) );

		await wrapper.get( '.ext-neowiki-property-list__item--schema' ).trigger( 'click' );
		await flushPromises();

		expect( document.activeElement ).toBe( wrapper.get( '.schema-name' ).element );
	} );

	it( 'focuses the first of the host\'s fields when the host asks for the Schema\'s row it is on', async () => {
		const wrapper = createWrapperWithPropertyList( newSchema(), { opensOnSchema: true } );

		( wrapper.vm as unknown as SchemaEditorExposes ).showSchema();

		expect( document.activeElement ).toBe( wrapper.get( '.schema-name' ).element );
	} );

	it( 'leaves the focus to the host when it opens on the Schema\'s row', async () => {
		const wrapper = createWrapperWithPropertyList( newSchema(), { opensOnSchema: true } );
		await flushPromises();

		expect( document.activeElement ).not.toBe( wrapper.get( '.schema-name' ).element );
	} );

	it( 'shows the Schema\'s row when the host asks', async () => {
		const wrapper = createWrapper( newSchema( {
			properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
		} ) );

		( wrapper.vm as unknown as SchemaEditorExposes ).showSchema();
		await nextTick();

		expect( showsSchemaFields( wrapper ) ).toBe( true );
	} );

	it( 'opens a property named Label on its definition rather than on the label pane', () => {
		const wrapper = createWrapper( newSchema( {
			properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Label' } ) ] ),
		} ) );

		expect( wrapper.findComponent( { name: 'PropertyDefinitionEditor' } ).props( 'property' ).name.toString() ).toBe( 'Label' );
		expect( wrapper.text() ).not.toContain( LABEL_PANE_TEXT );
	} );

	it( 'shows the label pane when the Label row is selected', async () => {
		const wrapper = createWrapper( newSchema( {
			properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
		} ) );

		await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'select', LABEL_ROW );

		expect( selectedRow( wrapper ) ).toEqual( LABEL_ROW );
		expect( wrapper.text() ).toContain( LABEL_PANE_TEXT );
		expect( wrapper.findComponent( { name: 'PropertyDefinitionEditor' } ).exists() ).toBe( false );
	} );

	it( 'removes property when propertyRemoved event is emitted', async () => {
		const schema = newSchema( {
			title: 'TestSchema',
			description: 'Description',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName } ),
				createPropertyDefinitionFromJson( 'secondProp', { type: TextType.typeName } ),
			] ),
		} );

		const wrapper = createWrapper( schema );
		const propertyList = wrapper.findComponent( { name: 'PropertyList' } );

		await propertyList.vm.$emit( 'propertyRemoved', schema.getPropertyDefinition( 'firstProp' ).name );

		const updatedSchema = ( wrapper.vm as any ).getSchema();
		expect( updatedSchema.getPropertyDefinitions().has( schema.getPropertyDefinition( 'firstProp' ).name ) ).toBe( false );
		expect( updatedSchema.getPropertyDefinitions().has( schema.getPropertyDefinition( 'secondProp' ).name ) ).toBe( true );
	} );

	it( 'updates selection when selected property is removed', async () => {
		const schema = newSchema( {
			title: 'TestSchema',
			description: 'Description',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName } ),
				createPropertyDefinitionFromJson( 'secondProp', { type: TextType.typeName } ),
			] ),
		} );

		const wrapper = createWrapper( schema );
		const propertyList = wrapper.findComponent( { name: 'PropertyList' } );

		await propertyList.vm.$emit( 'propertyRemoved', schema.getPropertyDefinition( 'firstProp' ).name );

		expect( selectedPropertyName( wrapper ) ).toBe( 'secondProp' );
	} );

	it( 'maintains selection when non-selected property is removed', async () => {
		const schema = newSchema( {
			title: 'TestSchema',
			description: 'Description',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName } ),
				createPropertyDefinitionFromJson( 'secondProp', { type: TextType.typeName } ),
				createPropertyDefinitionFromJson( 'thirdProp', { type: TextType.typeName } ),
			] ),
		} );

		const wrapper = createWrapper( schema );
		const propertyList = wrapper.findComponent( { name: 'PropertyList' } );

		await propertyList.vm.$emit( 'select', propertyRow( 'thirdProp' ) );
		await propertyList.vm.$emit( 'propertyRemoved', schema.getPropertyDefinition( 'firstProp' ).name );

		expect( selectedPropertyName( wrapper ) ).toBe( 'thirdProp' );
	} );

	it( 'returns to the label pane when the last property is removed', async () => {
		const wrapper = createWrapper( newSchema( {
			properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
		} ) );

		await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'propertyRemoved', new PropertyName( 'Alpha' ) );

		expect( selectedRow( wrapper ) ).toEqual( LABEL_ROW );
		expect( wrapper.text() ).toContain( LABEL_PANE_TEXT );
	} );

	it( 'returns to the Schema\'s row when the last property of a Schema of Dependent Subjects is removed', async () => {
		const wrapper = createWrapper( newSchema( {
			properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
			subjectsAreDependent: true,
		} ) );

		await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'propertyRemoved', new PropertyName( 'Alpha' ) );

		expect( selectedRow( wrapper ) ).toEqual( SCHEMA_ROW );
		expect( showsSchemaFields( wrapper ) ).toBe( true );
	} );

	it( 'keeps the Schema\'s name and description when a property is edited', async () => {
		const schema = newSchema( {
			title: 'TestSchema',
			description: 'The description it arrived with',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName } ),
			] ),
		} );

		const wrapper = createWrapper( schema );
		const updatedProperty = createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName, description: 'Updated' } );
		await wrapper.findComponent( { name: 'PropertyDefinitionEditor' } ).vm.$emit( 'update:propertyDefinition', updatedProperty );

		const built = ( wrapper.vm as unknown as SchemaEditorExposes ).getSchema();
		expect( built.getDescription() ).toBe( 'The description it arrived with' );
		expect( built.getName() ).toBe( 'TestSchema' );
	} );

	it( 'keeps the declaration that the subjects are dependent when a property is edited', async () => {
		const schema = newSchema( {
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName } ),
			] ),
			subjectsAreDependent: true,
		} );

		const wrapper = createWrapper( schema );
		const updatedProperty = createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName, description: 'Updated' } );
		await wrapper.findComponent( { name: 'PropertyDefinitionEditor' } ).vm.$emit( 'update:propertyDefinition', updatedProperty );

		expect( ( ( wrapper.vm as any ).getSchema() as Schema ).subjectsAreDependent() ).toBe( true );
	} );

	it( 'keeps the labels of the schema when a property is edited', async () => {
		const schema = newSchema( {
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName } ),
			] ),
			labels: { de: 'Unternehmen' },
		} );

		const wrapper = createWrapper( schema );
		const updatedProperty = createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName, description: 'Updated' } );
		await wrapper.findComponent( { name: 'PropertyDefinitionEditor' } ).vm.$emit( 'update:propertyDefinition', updatedProperty );

		expect( ( ( wrapper.vm as any ).getSchema() as Schema ).getLabels() ).toEqual( { de: 'Unternehmen' } );
	} );

	describe( 'the Schema\'s labels', () => {
		it( 'show in the Schema\'s pane', () => {
			const wrapper = createWrapper( newSchema( { labels: { en: 'Firm' } } ), { opensOnSchema: true } );

			expect( labelTextInputs( wrapper )[ 0 ].element.value ).toBe( 'Firm' );
		} );

		it( 'come after the host\'s name field and before its other fields', () => {
			const wrapper = createWrapper( newSchema(), { opensOnSchema: true } );

			expect( wrapper.text() ).toMatch( /The name of the Schema.*neowiki-schema-editor-labels.*The fields of the Schema/s );
		} );

		it( 'are taken from their field', async () => {
			const wrapper = createWrapper( newSchema(), { opensOnSchema: true } );

			await labelTextInputs( wrapper )[ 0 ].setValue( 'Firm' );

			expect( editedSchema( wrapper ).getLabels() ).toEqual( { en: 'Firm' } );
		} );

		it( 'count as a change', async () => {
			const wrapper = createWrapper( newSchema(), { opensOnSchema: true } );

			await labelTextInputs( wrapper )[ 0 ].setValue( 'Firm' );

			expect( wrapper.emitted( 'change' ) ).toHaveLength( 1 );
		} );

		it( 'are shown again when the Schema\'s row is chosen again', async () => {
			const wrapper = createWrapper( newSchema( {
				properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
			} ), { opensOnSchema: true } );
			await labelTextInputs( wrapper )[ 0 ].setValue( 'Firm' );
			await selectProperty( wrapper, 'Alpha' );

			await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'select', SCHEMA_ROW );

			expect( labelTextInputs( wrapper )[ 0 ].element.value ).toBe( 'Firm' );
		} );

		// Leaving the Schema's row rebuilds its fields, which would drop the second label while it is on screen.
		describe( 'with a second label in a language', () => {
			async function editorHoldingTwoEnglishLabels(): Promise<VueWrapper> {
				const wrapper = createWrapper( newSchema( {
					properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
					labels: { en: 'Firm' },
				} ), { opensOnSchema: true } );
				await labelTextInputs( wrapper )[ 1 ].setValue( 'Company' );
				await searchLanguageFromHandle( labelRows( wrapper )[ 1 ], 'English' );

				return wrapper;
			}

			it( 'stays on the Schema\'s row when a property is chosen', async () => {
				const wrapper = await editorHoldingTwoEnglishLabels();

				await selectProperty( wrapper, 'Alpha' );

				expect( selectedRow( wrapper ) ).toEqual( SCHEMA_ROW );
			} );

			it( 'says why it stays on the Schema\'s row', async () => {
				const wrapper = await editorHoldingTwoEnglishLabels();

				await selectProperty( wrapper, 'Alpha' );

				expect( mw.notify ).toHaveBeenCalledWith( 'neowiki-field-single-value-per-language', expect.objectContaining( { type: 'error' } ) );
			} );

			it( 'adds no property', async () => {
				const wrapper = await editorHoldingTwoEnglishLabels();

				await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'addProperty' );

				expect( Object.keys( editedSchema( wrapper ).getPropertyDefinitions().asRecord() ) ).toEqual( [ 'Alpha' ] );
			} );

			it( 'holds the save, with the message its field shows', async () => {
				const wrapper = await editorHoldingTwoEnglishLabels();

				expect( saveBlocker( wrapper ) ).toEqual( { message: 'neowiki-field-single-value-per-language' } );
			} );

			it( 'stays on the Schema\'s row, without a further notice, when the host refuses a save', async () => {
				const wrapper = await editorHoldingTwoEnglishLabels();

				( wrapper.vm as unknown as SchemaEditorExposes ).revealErrors();
				await flushPromises();

				expect( selectedRow( wrapper ) ).toEqual( SCHEMA_ROW );
				expect( mw.notify ).not.toHaveBeenCalled();
			} );
		} );
	} );

	describe( 'the Label row', () => {
		function labelRowShown( wrapper: VueWrapper ): boolean {
			return wrapper.findComponent( { name: 'PropertyList' } ).props( 'showsLabelRow' );
		}

		it( 'is left out for a Schema whose Subjects are dependent', () => {
			const wrapper = createWrapper( newSchema( { subjectsAreDependent: true } ) );

			expect( labelRowShown( wrapper ) ).toBe( false );
		} );

		it( 'is shown for a Schema whose Subjects are standalone', () => {
			const wrapper = createWrapper( newSchema() );

			expect( labelRowShown( wrapper ) ).toBe( true );
		} );

		it( 'follows what the host decides about the Subjects', async () => {
			const wrapper = createWrapper( newSchema() );

			await wrapper.setProps( { subjectsAreDependent: true } );

			expect( labelRowShown( wrapper ) ).toBe( false );
		} );

		it( 'gives way to the Schema\'s row while a Schema of Dependent Subjects has no properties', () => {
			const wrapper = createWrapper( newSchema( { subjectsAreDependent: true } ) );

			expect( selectedRow( wrapper ) ).toEqual( SCHEMA_ROW );
			expect( showsSchemaFields( wrapper ) ).toBe( true );
		} );
	} );

	it( 'emits change when a property is added', async () => {
		const schema = newSchema( {
			title: 'TestSchema',
			description: 'Description',
			properties: new PropertyDefinitionList( [] ),
		} );

		const wrapper = createWrapper( schema );

		await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'addProperty' );

		expect( wrapper.emitted( 'change' ) ).toHaveLength( 1 );
	} );

	it( 'names each added property after the New Property names already taken', async () => {
		const wrapper = createWrapper( newSchema( {
			properties: new PropertyDefinitionList( [ newTextProperty( { name: 'New Property 1' } ) ] ),
		} ) );

		await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'addProperty' );
		await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'addProperty' );

		const schema = ( wrapper.vm as unknown as SchemaEditorExposes ).getSchema();
		expect( Object.keys( schema.getPropertyDefinitions().asRecord() ) )
			.toEqual( [ 'New Property 1', 'New Property 2', 'New Property 3' ] );
	} );

	it( 'emits change when a property is removed', async () => {
		const schema = newSchema( {
			title: 'TestSchema',
			description: 'Description',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName } ),
				createPropertyDefinitionFromJson( 'secondProp', { type: TextType.typeName } ),
			] ),
		} );

		const wrapper = createWrapper( schema );
		const propertyList = wrapper.findComponent( { name: 'PropertyList' } );

		await propertyList.vm.$emit( 'propertyRemoved', schema.getPropertyDefinition( 'firstProp' ).name );

		expect( wrapper.emitted( 'change' ) ).toHaveLength( 1 );
	} );

	it( 'emits change when a property definition is updated', async () => {
		const schema = newSchema( {
			title: 'TestSchema',
			description: 'Description',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName } ),
			] ),
		} );

		const wrapper = createWrapper( schema );
		const editor = wrapper.findComponent( { name: 'PropertyDefinitionEditor' } );

		const updatedProperty = createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName, description: 'Updated' } );
		await editor.vm.$emit( 'update:propertyDefinition', updatedProperty );

		expect( wrapper.emitted( 'change' ) ).toHaveLength( 1 );
	} );

	it( 'reorders properties when propertyReordered event is emitted', async () => {
		const schema = newSchema( {
			title: 'TestSchema',
			description: 'Description',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName } ),
				createPropertyDefinitionFromJson( 'secondProp', { type: TextType.typeName } ),
				createPropertyDefinitionFromJson( 'thirdProp', { type: TextType.typeName } ),
			] ),
		} );

		const wrapper = createWrapper( schema );
		const propertyList = wrapper.findComponent( { name: 'PropertyList' } );

		await propertyList.vm.$emit( 'propertyReordered', [
			new PropertyName( 'thirdProp' ),
			new PropertyName( 'firstProp' ),
			new PropertyName( 'secondProp' ),
		] );

		const updatedSchema = ( wrapper.vm as any ).getSchema();
		const propertyNames = Object.keys( updatedSchema.getPropertyDefinitions().asRecord() );
		expect( propertyNames ).toEqual( [ 'thirdProp', 'firstProp', 'secondProp' ] );
	} );

	it( 'emits change when properties are reordered', async () => {
		const schema = newSchema( {
			title: 'TestSchema',
			description: 'Description',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName } ),
				createPropertyDefinitionFromJson( 'secondProp', { type: TextType.typeName } ),
			] ),
		} );

		const wrapper = createWrapper( schema );
		const propertyList = wrapper.findComponent( { name: 'PropertyList' } );

		await propertyList.vm.$emit( 'propertyReordered', [
			new PropertyName( 'secondProp' ),
			new PropertyName( 'firstProp' ),
		] );

		expect( wrapper.emitted( 'change' ) ).toHaveLength( 1 );
	} );

	it( 'reinitializes state when initialSchema prop changes', async () => {
		const schema = newSchema( {
			title: 'TestSchema',
			description: 'Original',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName } ),
			] ),
		} );

		const wrapper = createWrapper( schema );

		expect( selectedPropertyName( wrapper ) ).toBe( 'firstProp' );

		const updatedSchema = newSchema( {
			title: 'UpdatedSchema',
			description: 'Updated description',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'alphaProperty', { type: TextType.typeName } ),
				createPropertyDefinitionFromJson( 'betaProperty', { type: TextType.typeName } ),
			] ),
		} );

		await wrapper.setProps( { initialSchema: updatedSchema } );

		expect( ( ( wrapper.vm as any ).getSchema() as Schema ).getName() ).toBe( 'UpdatedSchema' );
		expect( selectedPropertyName( wrapper ) ).toBe( 'alphaProperty' );
	} );

	it( 'does not emit change when a property is selected', async () => {
		const schema = newSchema( {
			title: 'TestSchema',
			description: 'Description',
			properties: new PropertyDefinitionList( [
				createPropertyDefinitionFromJson( 'firstProp', { type: TextType.typeName } ),
				createPropertyDefinitionFromJson( 'secondProp', { type: TextType.typeName } ),
			] ),
		} );

		const wrapper = createWrapper( schema );
		const propertyList = wrapper.findComponent( { name: 'PropertyList' } );

		await propertyList.vm.$emit( 'select', propertyRow( 'secondProp' ) );

		expect( wrapper.emitted( 'change' ) ).toBeUndefined();
	} );

	describe( 'Unparseable initial value', () => {
		function schemaWithScore(): Schema {
			return newSchema( {
				title: 'TestSchema',
				description: 'Description',
				properties: new PropertyDefinitionList( [ newNumberProperty( { name: 'Score' } ) ] ),
			} );
		}

		it( 'reports nothing while the selected property editor reports nothing', () => {
			const wrapper = createWrapperWithPropertyEditor( schemaWithScore() );

			expect( saveBlocker( wrapper ) ).toBeNull();
		} );

		it( 'names the selected property when its editor holds text it cannot turn into a value', async () => {
			const wrapper = createWrapperWithPropertyEditor( schemaWithScore() );

			await reportUnparseableNumber( wrapper.findComponent( NumberInput ).find( 'input' ) );

			expect( saveBlocker( wrapper ) ).toEqual( {
				propertyName: 'Score',
				message: 'neowiki-field-invalid-number',
			} );
		} );

		it( 'keeps holding the text it cannot turn into a value while the property is renamed', async () => {
			const wrapper = createWrapperWithPropertyEditor( schemaWithScore(), { schemaIsNew: true } );
			await reportUnparseableNumber( wrapper.findComponent( NumberInput ).find( 'input' ) );

			await findPropertyNameInput( wrapper ).setValue( 'Points' );
			await flushPromises();

			expect( saveBlocker( wrapper ) ).toEqual( {
				propertyName: 'Points',
				message: 'neowiki-field-invalid-number',
			} );
		} );

		it( 'keeps holding the text it cannot turn into a value when the property is selected again', async () => {
			const wrapper = createWrapperWithPropertyEditor( schemaWithScore() );
			await reportUnparseableNumber( wrapper.findComponent( NumberInput ).find( 'input' ) );

			await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'select', propertyRow( 'Score' ) );
			await flushPromises();

			expect( saveBlocker( wrapper ) ).toEqual( {
				propertyName: 'Score',
				message: 'neowiki-field-invalid-number',
			} );
		} );

		it( 'reports nothing when no property is selected', () => {
			const wrapper = createWrapperWithPropertyEditor( newSchema( {
				title: 'EmptySchema',
				description: 'Description',
				properties: new PropertyDefinitionList( [] ),
			} ) );

			expect( saveBlocker( wrapper ) ).toBeNull();
		} );
	} );

	// Choosing another row rebuilds the property editor, which would drop that text while it is on screen.
	describe( 'Leaving a property whose editor holds text it cannot read', () => {
		async function editorHoldingUnreadableScore(): Promise<VueWrapper> {
			const wrapper = createWrapperWithPropertyEditor( newSchema( {
				properties: new PropertyDefinitionList( [
					newNumberProperty( { name: 'Score' } ),
					newTextProperty( { name: 'Rank' } ),
				] ),
			} ) );
			await reportUnparseableNumber( wrapper.findComponent( NumberInput ).find( 'input' ) );

			return wrapper;
		}

		it( 'stays on the property when another is chosen', async () => {
			const wrapper = await editorHoldingUnreadableScore();

			await selectProperty( wrapper, 'Rank' );

			expect( selectedPropertyName( wrapper ) ).toBe( 'Score' );
		} );

		it( 'stays on the property when the Label row is chosen', async () => {
			const wrapper = await editorHoldingUnreadableScore();

			await propertyList( wrapper ).vm.$emit( 'select', LABEL_ROW );

			expect( selectedPropertyName( wrapper ) ).toBe( 'Score' );
		} );

		it( 'stays on the property when the Schema\'s row is chosen', async () => {
			const wrapper = await editorHoldingUnreadableScore();

			await propertyList( wrapper ).vm.$emit( 'select', SCHEMA_ROW );

			expect( selectedPropertyName( wrapper ) ).toBe( 'Score' );
		} );

		it( 'adds no property', async () => {
			const wrapper = await editorHoldingUnreadableScore();

			await propertyList( wrapper ).vm.$emit( 'addProperty' );

			expect( Object.keys( ( wrapper.vm as unknown as SchemaEditorExposes ).getSchema().getPropertyDefinitions().asRecord() ) )
				.toEqual( [ 'Score', 'Rank' ] );
		} );

		it( 'says why it stays on the property', async () => {
			const wrapper = await editorHoldingUnreadableScore();

			await selectProperty( wrapper, 'Rank' );

			expect( mw.notify ).toHaveBeenCalledWith( 'neowiki-field-invalid-number', expect.objectContaining( { title: 'Score' } ) );
		} );

		it( 'says nothing when the property itself is chosen again', async () => {
			const wrapper = await editorHoldingUnreadableScore();

			await selectProperty( wrapper, 'Score' );

			expect( mw.notify ).not.toHaveBeenCalled();
		} );

		// The property keeps the last name it could take, as a field keeps the last value it could read.
		it( 'stays on a property whose name is taken', async () => {
			const wrapper = createWrapperWithPropertyEditor( newSchema( {
				properties: new PropertyDefinitionList( [
					newTextProperty( { name: 'Score' } ),
					newTextProperty( { name: 'Rank' } ),
				] ),
			} ), { schemaIsNew: true } );
			await findPropertyNameInput( wrapper ).setValue( 'Rank' );

			await selectProperty( wrapper, 'Rank' );

			expect( selectedPropertyName( wrapper ) ).toBe( 'Score' );
		} );

		it( 'moves on once the property is removed', async () => {
			const wrapper = await editorHoldingUnreadableScore();

			await propertyList( wrapper ).vm.$emit( 'propertyRemoved', new PropertyName( 'Score' ) );

			expect( selectedPropertyName( wrapper ) ).toBe( 'Rank' );
		} );
	} );

	describe( 'property editor', () => {
		it( 'opens on a property just added with its generated name selected, so typing replaces it', async () => {
			const wrapper = createWrapperWithPropertyEditor( newSchema( {
				properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
			} ) );

			await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'addProperty' );
			await flushPromises();

			expect( selectedText( findPropertyNameInput( wrapper ).element ) ).toBe( 'New Property 1' );
		} );

		it( 'adds a property on Ctrl+Enter in a field of a definition, with its generated name selected', async () => {
			const wrapper = createWrapperWithPropertyEditor( newSchema( {
				properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
			} ) );

			await pressOn( wrapper.find( 'textarea' ), 'Enter', { ctrlKey: true } );
			await afterQueuedTasks();
			await flushPromises();

			expect( selectedPropertyName( wrapper ) ).toBe( 'New Property 1' );
			expect( selectedText( findPropertyNameInput( wrapper ).element ) ).toBe( 'New Property 1' );
		} );

		it( 'adds a property on Cmd+Enter', async () => {
			const wrapper = createWrapperWithPropertyEditor( newSchema( {
				properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
			} ) );

			await pressOn( wrapper.find( 'textarea' ), 'Enter', { metaKey: true } );
			await afterQueuedTasks();

			expect( selectedPropertyName( wrapper ) ).toBe( 'New Property 1' );
		} );

		it( 'adds a property on Ctrl+Enter on a menu control, which stops Enter itself', async () => {
			const wrapper = createWrapperWithPropertyEditor( newSchema( {
				properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
			} ) );

			await pressOn( wrapper.find( '.cdx-select-vue__handle' ), 'Enter', { ctrlKey: true } );
			await afterQueuedTasks();

			expect( selectedPropertyName( wrapper ) ).toBe( 'New Property 1' );
		} );

		it( 'adds a property on Ctrl+Enter while the label pane is shown', async () => {
			const wrapper = createWrapperWithPropertyEditor( newSchema() );

			await pressOn( wrapper.find( '.ext-neowiki-schema-editor__subject-label-help' ), 'Enter', { ctrlKey: true } );
			await afterQueuedTasks();

			expect( selectedPropertyName( wrapper ) ).toBe( 'New Property 1' );
		} );

		it( 'ignores the autorepeat of a held Ctrl+Enter', async () => {
			const wrapper = createWrapperWithPropertyEditor( newSchema( {
				properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
			} ) );

			await pressOn( wrapper.find( 'textarea' ), 'Enter', { ctrlKey: true, repeat: true } );

			expect( selectedPropertyName( wrapper ) ).toBe( 'Alpha' );
		} );

		it( 'leaves Enter without Ctrl or Cmd to the field', async () => {
			const wrapper = createWrapperWithPropertyEditor( newSchema( {
				properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Alpha' } ) ] ),
			} ) );

			await pressOn( wrapper.find( 'textarea' ), 'Enter' );

			expect( selectedPropertyName( wrapper ) ).toBe( 'Alpha' );
		} );

		it( 'keeps both properties when one is given the name of the other', async () => {
			const wrapper = createWrapperWithPropertyEditor( newSchema( {
				properties: new PropertyDefinitionList( [
					newTextProperty( { name: 'Alpha' } ),
					newTextProperty( { name: 'Beta' } ),
				] ),
			} ), { schemaIsNew: true } );

			await findPropertyNameInput( wrapper ).setValue( 'Beta' );
			await flushPromises();

			const schema = ( wrapper.vm as unknown as SchemaEditorExposes ).getSchema();
			expect( Object.keys( schema.getPropertyDefinitions().asRecord() ) ).toEqual( [ 'Alpha', 'Beta' ] );
		} );

		it( 'leaves the name of an existing property unselected when it gets selected', async () => {
			const wrapper = createWrapperWithPropertyEditor( newSchema( {
				properties: new PropertyDefinitionList( [
					newTextProperty( { name: 'Alpha' } ),
					newTextProperty( { name: 'Beta' } ),
					newTextProperty( { name: 'Gamma' } ),
				] ),
			} ), { schemaIsNew: true } );

			await selectProperty( wrapper, 'Beta' );

			expect( selectedText( findPropertyNameInput( wrapper ).element ) ).toBe( '' );
		} );
	} );

	describe( 'Property names', () => {
		function schemaWithPropertiesNamed( ...names: string[] ): Schema {
			return newSchema( {
				properties: new PropertyDefinitionList( names.map( ( name ) => newTextProperty( { name } ) ) ),
			} );
		}

		// A Schema saved before the rules, or written outside the editor, opens with such a name.
		it( 'names a property whose name breaks a rule, also when it is not the selected one', () => {
			const wrapper = createWrapper( schemaWithPropertiesNamed( 'Title', 'id', 'Score' ) );

			expect( saveBlocker( wrapper ) ).toEqual( {
				propertyName: 'id',
				message: 'neowiki-property-name-reserved',
			} );
		} );

		it( 'names the first of several properties whose names break a rule', () => {
			const wrapper = createWrapper( schemaWithPropertiesNamed( 'Title', 'id', 'wiki_id' ) );

			expect( saveBlocker( wrapper )?.propertyName ).toBe( 'id' );
		} );

		it( 'names the later of two properties whose names are near-duplicates', () => {
			const wrapper = createWrapper( schemaWithPropertiesNamed( 'Score', 'Birth date', 'birth date' ) );

			expect( saveBlocker( wrapper ) ).toEqual( {
				propertyName: 'birth date',
				message: 'neowiki-property-name-near-duplicate',
			} );
		} );

		it( 'names each added property so that it is no near-duplicate of a name already taken', async () => {
			const wrapper = createWrapper( schemaWithPropertiesNamed( 'new property 1' ) );

			await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'addProperty' );

			const schema = ( wrapper.vm as unknown as SchemaEditorExposes ).getSchema();
			expect( Object.keys( schema.getPropertyDefinitions().asRecord() ) )
				.toEqual( [ 'new property 1', 'New Property 2' ] );
		} );

		it( 'moves on from a property whose name breaks a rule, leaving it to the save to refuse', async () => {
			const wrapper = createWrapperWithPropertyEditor( schemaWithPropertiesNamed( 'id', 'Title' ) );

			await selectProperty( wrapper, 'Title' );

			expect( selectedPropertyName( wrapper ) ).toBe( 'Title' );
		} );

		describe( 'saved names', () => {
			function editorOn( ...propertyNames: string[] ): VueWrapper {
				return createWrapperWithPropertyEditor( schemaWithPropertiesNamed( ...propertyNames ) );
			}

			function nameIsTyped( wrapper: VueWrapper ): boolean {
				return findPropertyNameInput( wrapper ).exists();
			}

			async function addProperty( wrapper: VueWrapper ): Promise<void> {
				await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'addProperty' );
				await flushPromises();
			}

			it( 'shows rather than offers to type the name of a property the Schema opens with', async () => {
				const wrapper = editorOn( 'Title', 'Birth date', 'Score' );

				await selectProperty( wrapper, 'Birth date' );

				expect( nameIsTyped( wrapper ) ).toBe( false );
				expect( wrapper.find( 'h3' ).text() ).toBe( 'Birth date' );
			} );

			it( 'offers to type the name of a property added since open', async () => {
				const wrapper = editorOn( 'Birth date' );

				await addProperty( wrapper );

				expect( nameIsTyped( wrapper ) ).toBe( true );
			} );

			it( 'offers to type the name of a property the Schema being created opens with', () => {
				const wrapper = createWrapperWithPropertyEditor( schemaWithPropertiesNamed( 'Birth date' ), { schemaIsNew: true } );

				expect( nameIsTyped( wrapper ) ).toBe( true );
			} );

			it( 'offers to type the name of a property added under the name of a removed one', async () => {
				const wrapper = editorOn( 'Birth date', 'Title' );
				await removeProperty( wrapper, 'Birth date' );
				await addProperty( wrapper );
				await findPropertyNameInput( wrapper ).setValue( 'Birth date' );
				await selectProperty( wrapper, 'Title' );

				await selectProperty( wrapper, 'Birth date' );

				expect( nameIsTyped( wrapper ) ).toBe( true );
			} );

			it( 'shows a removed property\'s name in a Schema the host switches it to', async () => {
				const wrapper = editorOn( 'Birth date', 'Title' );
				await removeProperty( wrapper, 'Birth date' );

				await wrapper.setProps( { initialSchema: schemaWithPropertiesNamed( 'Birth date', 'Score' ) } );
				await flushPromises();

				expect( nameIsTyped( wrapper ) ).toBe( false );
			} );

			it( 'offers to type a name that breaks a rule, since the wiki refuses the Schema with it', () => {
				const wrapper = editorOn( 'id', 'Title' );

				expect( nameIsTyped( wrapper ) ).toBe( true );
			} );

			it( 'shows the earlier of two near-duplicate names, as renaming the later one is enough', () => {
				const wrapper = editorOn( 'Birth date', 'birth date', 'Title' );

				expect( nameIsTyped( wrapper ) ).toBe( false );
			} );

			it( 'offers to type the later of two near-duplicate names, since the wiki refuses the pair', async () => {
				const wrapper = editorOn( 'Birth date', 'birth date', 'Title' );

				await selectProperty( wrapper, 'birth date' );

				expect( nameIsTyped( wrapper ) ).toBe( true );
			} );

			describe( 'renamed in place', () => {
				async function renameSelected( wrapper: VueWrapper, name: string ): Promise<void> {
					await pressOn( await typeNewPropertyName( wrapper, name ), 'Enter' );
					await flushPromises();
				}

				async function editorRenamingBirthDate( renaming: PropertyRenaming ): Promise<VueWrapper> {
					const wrapper = createWrapperWithPropertyEditor(
						schemaWithPropertiesNamed( 'Title', 'Birth date', 'Score' ),
						{},
						{ [ PropertyRenamingKey as symbol ]: renaming },
					);
					await selectProperty( wrapper, 'Birth date' );

					return wrapper;
				}

				it( 'renames the property in its place, staying on it', async () => {
					const wrapper = await editorRenamingBirthDate( renamingWithoutConfirmation() );

					await renameSelected( wrapper, 'Date of birth' );

					expect( Object.keys( editedSchema( wrapper ).getPropertyDefinitions().asRecord() ) )
						.toEqual( [ 'Title', 'Date of birth', 'Score' ] );
					expect( selectedPropertyName( wrapper ) ).toBe( 'Date of birth' );
				} );

				it( 'keeps showing the name it has now', async () => {
					const wrapper = await editorRenamingBirthDate( renamingWithoutConfirmation() );

					await renameSelected( wrapper, 'Date of birth' );

					expect( nameIsTyped( wrapper ) ).toBe( false );
					expect( wrapper.find( 'h3' ).text() ).toBe( 'Date of birth' );
				} );

				it( 'renames it again from the name it was saved with', async () => {
					const renaming = renamingWithoutConfirmation();
					const wrapper = await editorRenamingBirthDate( renaming );
					await renameSelected( wrapper, 'Date of birth' );
					await selectProperty( wrapper, 'Score' );
					await selectProperty( wrapper, 'Date of birth' );

					await renameSelected( wrapper, 'Born' );

					expect( renaming.needsConfirmation ).toHaveBeenLastCalledWith(
						expect.objectContaining( { savedName: 'Birth date', newName: 'Born' } ),
					);
				} );

				async function addPropertyWhileTyping( wrapper: VueWrapper, name: string ): Promise<void> {
					await pressOn( await typeNewPropertyName( wrapper, name ), 'Enter', { ctrlKey: true } );
					await afterQueuedTasks();
					await flushPromises();
				}

				it( 'keeps the new name being typed when Ctrl+Enter adds a property', async () => {
					const wrapper = await editorRenamingBirthDate( renamingWithoutConfirmation() );

					await addPropertyWhileTyping( wrapper, 'Date of birth' );

					expect( Object.keys( editedSchema( wrapper ).getPropertyDefinitions().asRecord() ) )
						.toEqual( [ 'Title', 'Date of birth', 'Score', 'New Property 1' ] );
				} );

				it( 'stays on the property on Ctrl+Enter while its rename waits for confirmation', async () => {
					const wrapper = await editorRenamingBirthDate( {
						offered: ref( true ),
						needsConfirmation: () => true,
						confirm: () => new Promise( () => {
							// Never answered.
						} ),
					} );

					await addPropertyWhileTyping( wrapper, 'Date of birth' );

					expect( selectedPropertyName( wrapper ) ).toBe( 'Birth date' );
					expect( Object.keys( editedSchema( wrapper ).getPropertyDefinitions().asRecord() ) )
						.toEqual( [ 'Title', 'Birth date', 'Score' ] );
				} );
			} );
		} );
	} );

	describe( 'Incomplete property definition', () => {
		it( 'reports nothing when every relation property has what it needs', () => {
			const wrapper = createWrapper( schemaWith(
				newRelationProperty( { name: 'Maker', targetSchemas: [ 'Company' ] } ),
			) );

			expect( saveBlocker( wrapper ) ).toBeNull();
		} );

		it( 'names a relation property left without a target schema', () => {
			const wrapper = createWrapper( schemaWith(
				relationPropertyWithoutTarget( 'Maker' ),
			) );

			expect( saveBlocker( wrapper ) ).toEqual( {
				propertyName: 'Maker',
				message: 'Target schema is required.',
			} );
		} );

		// The wiki stores such a property, then drops it on reading the Schema back.
		it( 'names a select property with an option without a label', () => {
			const wrapper = createWrapper( schemaWith( newSelectProperty( {
				name: 'Status',
				options: [ { id: 'o1', label: 'Draft' }, { id: 'o2', label: ' ' } ],
			} ) ) );

			expect( saveBlocker( wrapper ) ).toEqual( {
				propertyName: 'Status',
				message: 'Every option needs a label.',
			} );
		} );

		// Only the selected property has an editor mounted, so a probe that asked the editors
		// would miss one the user added and then navigated away from.
		it( 'names an incomplete property that is not the selected one', () => {
			const wrapper = createWrapperWithPropertyEditor( schemaWith(
				newNumberProperty( { name: 'Score' } ),
				relationPropertyWithoutTarget( 'Maker' ),
			) );

			expect( saveBlocker( wrapper )?.propertyName ).toBe( 'Maker' );
		} );

		it( 'names an incomplete property while the label pane is shown', async () => {
			const wrapper = createWrapper( schemaWith( relationPropertyWithoutTarget( 'Maker' ) ) );

			await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'select', LABEL_ROW );

			expect( saveBlocker( wrapper )?.propertyName ).toBe( 'Maker' );
		} );

		it( 'leaves properties of other types alone', () => {
			const wrapper = createWrapperWithPropertyEditor( schemaWith( newNumberProperty( { name: 'Score' } ) ) );

			expect( saveBlocker( wrapper ) ).toBeNull();
		} );

		it( 'names the first incomplete property when several are incomplete', () => {
			const wrapper = createWrapperWithPropertyEditor( schemaWith(
				newNumberProperty( { name: 'Score' } ),
				relationPropertyWithoutTarget( 'Maker' ),
				relationPropertyWithoutTarget( 'Owner' ),
			) );

			expect( saveBlocker( wrapper )?.propertyName ).toBe( 'Maker' );
		} );

		// The user is looking at the field holding the text, so naming the other property
		// would send them somewhere they did not just type.
		it( 'names the field holding unparseable text before an incomplete property', async () => {
			const wrapper = createWrapperWithPropertyEditor( schemaWith(
				newNumberProperty( { name: 'Score' } ),
				relationPropertyWithoutTarget( 'Maker' ),
			) );

			await reportUnparseableNumber( wrapper.findComponent( NumberInput ).find( 'input' ) );

			expect( saveBlocker( wrapper ) ).toEqual( {
				propertyName: 'Score',
				message: 'neowiki-field-invalid-number',
			} );
		} );

		describe( 'once errors are revealed', () => {
			it( 'shows the missing target of the selected relation property', async () => {
				const wrapper = createWrapperWithPropertyEditor( schemaWith( relationPropertyWithoutTarget( 'Maker' ) ) );

				await revealErrors( wrapper );

				expect( wrapper.text() ).toContain( 'Target schema is required.' );
			} );

			it( 'selects the property whose definition is incomplete, so its errors show', async () => {
				const wrapper = createWrapperWithPropertyEditor( schemaWith(
					newNumberProperty( { name: 'Score' } ),
					relationPropertyWithoutTarget( 'Maker' ),
				) );

				await revealErrors( wrapper );
				await flushPromises();

				expect( selectedPropertyName( wrapper ) ).toBe( 'Maker' );
				expect( wrapper.text() ).toContain( 'Target schema is required.' );
			} );

			// Only the selected property has an editor mounted, so the one for this property is
			// created after the errors were revealed.
			it( 'shows the missing target of a relation property selected afterwards', async () => {
				const wrapper = createWrapperWithPropertyEditor( schemaWith(
					newNumberProperty( { name: 'Score' } ),
					relationPropertyWithoutTarget( 'Maker' ),
				) );
				await revealErrors( wrapper );

				await wrapper.findComponent( { name: 'PropertyList' } ).vm.$emit( 'select', propertyRow( 'Maker' ) );
				await flushPromises();

				expect( wrapper.text() ).toContain( 'Target schema is required.' );
			} );
		} );

		// Its editor is rebuilt for the selection, with fields that have forgotten being left.
		it( 'shows the missing target of a relation property the user left and came back to', async () => {
			const wrapper = createWrapperWithPropertyEditor( schemaWith(
				newNumberProperty( { name: 'Score' } ),
				relationPropertyWithoutTarget( 'Maker' ),
			) );
			await selectProperty( wrapper, 'Maker' );
			await selectProperty( wrapper, 'Score' );

			await selectProperty( wrapper, 'Maker' );

			expect( wrapper.text() ).toContain( 'Target schema is required.' );
		} );
	} );

	describe( 'Marks on the rows', () => {
		const SCORE = newNumberProperty( { name: 'Score' } );
		const MAKER_WITHOUT_TARGET = relationPropertyWithoutTarget( 'Maker' );

		it( 'marks the Schema\'s row with the problem the host reports in its fields', () => {
			const wrapper = createWrapper( schemaWith( SCORE ), { schemaError: 'A schema with this name already exists.' } );

			expect( statusOf( wrapper, SCHEMA_ROW ) ).toEqual( errorStatus( 'A schema with this name already exists.' ) );
		} );

		// The creator's name field holds no message as an empty one.
		it( 'does not mark the Schema\'s row for an empty message', () => {
			const wrapper = createWrapper( schemaWith( SCORE ), { schemaError: '' } );

			expect( statusOf( wrapper, SCHEMA_ROW ) ).toBeNull();
		} );

		it( 'marks no row while nothing is wrong', () => {
			const wrapper = createWrapper( schemaWith( SCORE ) );

			expect( [ SCHEMA_ROW, LABEL_ROW, propertyRow( 'Score' ) ].map( ( row ) => statusOf( wrapper, row ) ) )
				.toStrictEqual( [ null, null, null ] );
		} );

		// Its fields show the problem once they are left, not while the user is still filling them in.
		it( 'does not mark an incomplete property the user has not left', async () => {
			const wrapper = createWrapper( schemaWith( SCORE, MAKER_WITHOUT_TARGET ) );

			await selectProperty( wrapper, 'Maker' );

			expect( statusOf( wrapper, propertyRow( 'Maker' ) ) ).toBeNull();
		} );

		it( 'marks an incomplete property once the user has left it', async () => {
			const wrapper = createWrapper( schemaWith( SCORE, MAKER_WITHOUT_TARGET ) );

			await selectProperty( wrapper, 'Maker' );
			await selectProperty( wrapper, 'Score' );

			expect( statusOf( wrapper, propertyRow( 'Maker' ) ) ).toEqual( errorStatus( 'Target schema is required.' ) );
		} );

		it( 'marks every faulty property once errors are revealed', async () => {
			const wrapper = createWrapper( schemaWith(
				SCORE, MAKER_WITHOUT_TARGET, relationPropertyWithoutTarget( 'Owner' ), newTextProperty( { name: 'id' } ),
			) );

			await revealErrors( wrapper );

			expect( [ 'Score', 'Maker', 'Owner', 'id' ].map( ( name ) => statusOf( wrapper, propertyRow( name ) ) ) ).toStrictEqual( [
				null,
				errorStatus( 'Target schema is required.' ),
				errorStatus( 'Target schema is required.' ),
				errorStatus( 'neowiki-property-name-reserved' ),
			] );
		} );

		it( 'keeps marking a property the user left once it is renamed', async () => {
			const wrapper = createWrapper( schemaWith( SCORE, MAKER_WITHOUT_TARGET ) );
			await selectProperty( wrapper, 'Maker' );
			await selectProperty( wrapper, 'Score' );
			await selectProperty( wrapper, 'Maker' );

			editSelectedProperty( wrapper, relationPropertyWithoutTarget( 'Makers' ) );

			expect( statusOf( wrapper, propertyRow( 'Makers' ) ) ).toEqual( errorStatus( 'Target schema is required.' ) );
		} );

		// A new property can take a removed one's name by being renamed to it.
		it( 'does not mark a new property for a removed one of the same name that the user left', async () => {
			const wrapper = createWrapper( schemaWith( SCORE ) );
			await propertyList( wrapper ).vm.$emit( 'addProperty' );
			await selectProperty( wrapper, 'Score' );
			await propertyList( wrapper ).vm.$emit( 'propertyRemoved', new PropertyName( 'New Property 1' ) );
			await propertyList( wrapper ).vm.$emit( 'addProperty' );

			editSelectedProperty( wrapper, relationPropertyWithoutTarget( 'New Property 1' ) );

			expect( statusOf( wrapper, propertyRow( 'New Property 1' ) ) ).toBeNull();
		} );

		it( 'forgets the properties left in another Schema when it is given a new one', async () => {
			const wrapper = createWrapper( schemaWith( SCORE, MAKER_WITHOUT_TARGET ) );
			await selectProperty( wrapper, 'Maker' );
			await selectProperty( wrapper, 'Score' );

			await wrapper.setProps( { initialSchema: schemaWith( SCORE, MAKER_WITHOUT_TARGET ) } );

			expect( statusOf( wrapper, propertyRow( 'Maker' ) ) ).toBeNull();
		} );
	} );
	describe( 'keyboard and focus', () => {

		// The real list beside the real property editor: which of them takes the focus is what is asserted.
		async function createAttached( schema: Schema, props: Record<string, unknown> = {} ): Promise<VueWrapper> {
			installEscapeLayers();
			const wrapper = mount( SchemaEditor, {
				props: { initialSchema: schema, schemaIsNew: false, ...props },
				slots: { name: SCHEMA_NAME_FIELD, schema: SCHEMA_FIELDS },
				attachTo: document.body,
				global: {
					plugins: [ createPinia() ],
					provide: NeoWikiTestServices.getServices(),
					mocks: { $i18n: createI18nMock() },
					stubs: { TargetSchemasInput: true, SubjectPicker: true },
				},
			} );
			onTestFinished( () => wrapper.unmount() );
			await flushPromises();

			return wrapper;
		}

		function row( wrapper: VueWrapper, name: string ): DOMWrapper<Element> {
			return wrapper.findAll( '.ext-neowiki-property-list > [role="option"]' )
				.find( ( option ) => option.find( '.ext-neowiki-editor-list-item__label' ).text() === name )!;
		}

		async function openRow( wrapper: VueWrapper, name: string ): Promise<void> {
			await row( wrapper, name ).trigger( 'click' );
			await flushPromises();
		}

		// As a keyboard user does, from the button holding the focus.
		async function clickRemoveButton( wrapper: VueWrapper, name: string ): Promise<void> {
			const button = row( wrapper, name ).find<HTMLElement>( '[aria-label="neowiki-schema-editor-remove-property"]' );
			button.element.focus();
			await button.trigger( 'click' );
			await flushPromises();
		}

		async function pressCtrlEnterOn( element: HTMLElement ): Promise<void> {
			element.focus();
			await sendKey( 'keydown', 'Enter', { ctrlKey: true } );
			await afterQueuedTasks();
			await flushPromises();
			await sendKey( 'keyup', 'Enter', { ctrlKey: true } );
			await flushPromises();
		}

		it( 'adds one property on Ctrl+Enter on the button that adds one', async () => {
			const wrapper = await createAttached( THREE_PROPERTIES );

			await pressCtrlEnterOn( wrapper.find<HTMLElement>( '.ext-neowiki-property-list__add-item' ).element );

			expect( propertyNames( wrapper ) ).toEqual( [ 'Alpha', 'Beta', 'Gamma', 'New Property 1' ] );
		} );

		it( 'keeps the property whose remove button has the focus on Ctrl+Enter', async () => {
			const wrapper = await createAttached( THREE_PROPERTIES );

			await pressCtrlEnterOn( row( wrapper, 'Beta' ).find<HTMLElement>( '[aria-label="neowiki-schema-editor-remove-property"]' ).element );

			expect( propertyNames( wrapper ) ).toEqual( [ 'Alpha', 'Beta', 'Gamma', 'New Property 1' ] );
		} );

		// Chrome and Safari on a Mac send no keyup for a key released while Command is down.
		it( 'adds a property on Cmd+Enter whose release goes unseen', async () => {
			const wrapper = await createAttached( THREE_PROPERTIES );
			await openRow( wrapper, 'Alpha' );

			await sendKey( 'keydown', 'Enter', { metaKey: true } );
			await afterQueuedTasks();
			await flushPromises();

			expect( propertyNames( wrapper ) ).toEqual( [ 'Alpha', 'Beta', 'Gamma', 'New Property 1' ] );
		} );

		it( 'keeps the focus in the list while the arrow keys move through it', async () => {
			const wrapper = await createAttached( THREE_PROPERTIES );
			( row( wrapper, 'Alpha' ).element as HTMLElement ).focus();

			await pressKey( 'ArrowDown' );
			await flushPromises();
			await pressKey( 'ArrowDown' );
			await flushPromises();

			expect( selectedPropertyName( wrapper ) ).toBe( 'Gamma' );
			expect( document.activeElement ).toBe( row( wrapper, 'Gamma' ).element );
		} );

		it( 'takes the focus to a property\'s name when its row is clicked', async () => {
			const wrapper = await createAttached( THREE_PROPERTIES, { schemaIsNew: true } );

			await openRow( wrapper, 'Beta' );

			expect( document.activeElement ).toBe( findPropertyNameInput( wrapper ).element );
		} );

		it( 'takes the focus to the first field of a property whose name is shown rather than typed', async () => {
			const wrapper = await createAttached( THREE_PROPERTIES );

			await openRow( wrapper, 'Beta' );

			expect( document.activeElement ).toBe( labelTextInputs( wrapper )[ 0 ].element );
		} );

		it( 'takes the focus to a property\'s name on Enter on its row', async () => {
			const wrapper = await createAttached( THREE_PROPERTIES, { schemaIsNew: true } );
			( row( wrapper, 'Alpha' ).element as HTMLElement ).focus();

			await pressKey( 'Enter' );
			await flushPromises();

			expect( document.activeElement ).toBe( findPropertyNameInput( wrapper ).element );
		} );

		it( 'keeps the focus on the selected row when it cannot leave that row for the one clicked', async () => {
			const wrapper = await createAttached( schemaWith( newNumberProperty( { name: 'Score' } ), newTextProperty( { name: 'Rank' } ) ) );
			await reportUnparseableNumber( wrapper.findComponent( NumberInput ).find( 'input' ) );

			await openRow( wrapper, 'Rank' );

			expect( selectedPropertyName( wrapper ) ).toBe( 'Score' );
			expect( document.activeElement ).toBe( row( wrapper, 'Score' ).element );
		} );

		it( 'goes back to the selected row on Escape in its fields', async () => {
			const wrapper = await createAttached( THREE_PROPERTIES );
			await openRow( wrapper, 'Beta' );

			await pressKey( 'Escape' );
			await flushPromises();

			expect( document.activeElement ).toBe( row( wrapper, 'Beta' ).element );
		} );

		it( 'takes the focus into the fields of the property a refused save is over', async () => {
			const wrapper = await createAttached(
				schemaWith( newTextProperty( { name: 'Alpha' } ), relationPropertyWithoutTarget( 'Author' ) ),
				{ schemaIsNew: true },
			);

			( wrapper.vm as unknown as SchemaEditorExposes ).revealErrors();
			await flushPromises();

			expect( selectedPropertyName( wrapper ) ).toBe( 'Author' );
			expect( document.activeElement ).toBe( findPropertyNameInput( wrapper ).element );
		} );

		it( 'keeps the Escape that goes back to the row from the dialog', async () => {
			const wrapper = await createAttached( THREE_PROPERTIES );
			await openRow( wrapper, 'Beta' );
			const dialogKeyup = listenForDialogKeys();

			await pressKey( 'Escape' );

			expect( dialogKeyup ).not.toHaveBeenCalled();
		} );

		it( 'selects and focuses the next property once the selected one is removed', async () => {
			const wrapper = await createAttached( THREE_PROPERTIES );
			await openRow( wrapper, 'Beta' );

			await clickRemoveButton( wrapper, 'Beta' );

			expect( selectedPropertyName( wrapper ) ).toBe( 'Gamma' );
			expect( document.activeElement ).toBe( row( wrapper, 'Gamma' ).element );
		} );

		it( 'selects and focuses the property before a removed last one', async () => {
			const wrapper = await createAttached( THREE_PROPERTIES );
			await openRow( wrapper, 'Gamma' );

			await clickRemoveButton( wrapper, 'Gamma' );

			expect( selectedPropertyName( wrapper ) ).toBe( 'Beta' );
			expect( document.activeElement ).toBe( row( wrapper, 'Beta' ).element );
		} );

		it( 'focuses the selected row once another property is removed', async () => {
			const wrapper = await createAttached( THREE_PROPERTIES );
			await openRow( wrapper, 'Alpha' );

			await clickRemoveButton( wrapper, 'Beta' );

			expect( selectedPropertyName( wrapper ) ).toBe( 'Alpha' );
			expect( document.activeElement ).toBe( row( wrapper, 'Alpha' ).element );
		} );

		it( 'selects and focuses a restored property once its Undo button is clicked', async () => {
			const wrapper = await createAttached( THREE_PROPERTIES );
			await openRow( wrapper, 'Alpha' );
			await clickRemoveButton( wrapper, 'Beta' );

			await row( wrapper, 'Beta' ).find( '[aria-label="neowiki-schema-editor-undo-removal-labelBeta"]' ).trigger( 'click' );
			await flushPromises();

			expect( selectedPropertyName( wrapper ) ).toBe( 'Beta' );
			expect( document.activeElement ).toBe( row( wrapper, 'Beta' ).element );
		} );
	} );

	describe( 'removed properties', () => {

		function removedProperties( wrapper: VueWrapper ): RemovedProperty[] {
			return wrapper.findComponent( { name: 'PropertyList' } ).props( 'removedProperties' );
		}

		function removedNames( wrapper: VueWrapper ): string[] {
			return removedProperties( wrapper ).map( ( removal ) => removal.definition.name.toString() );
		}

		// Each row as the list shows it: a removed property's name in brackets.
		function shownRows( wrapper: VueWrapper ): string[] {
			return shownPropertyRows( editedSchema( wrapper ).getPropertyDefinitions(), removedProperties( wrapper ) ).map( ( row ) =>
				row.removal === null ? row.definition.name.toString() : `[${ row.definition.name.toString() }]`,
			);
		}

		async function undoRemoval( wrapper: VueWrapper, name: string ): Promise<void> {
			const removal = removedProperties( wrapper ).find( ( candidate ) => candidate.definition.name.toString() === name );
			await propertyList( wrapper ).vm.$emit( 'propertyRestored', removal );
			await flushPromises();
		}

		it( 'keeps the row of a removed property in its place in the list', async () => {
			const wrapper = createWrapper( THREE_PROPERTIES );

			await removeProperty( wrapper, 'Beta' );

			expect( shownRows( wrapper ) ).toEqual( [ 'Alpha', '[Beta]', 'Gamma' ] );
		} );

		it( 'keeps the rows of several removed properties each in its place', async () => {
			const wrapper = createWrapper( THREE_PROPERTIES );

			await removeProperty( wrapper, 'Alpha' );
			await removeProperty( wrapper, 'Gamma' );

			expect( shownRows( wrapper ) ).toEqual( [ '[Alpha]', 'Beta', '[Gamma]' ] );
		} );

		it( 'puts a restored property back in the Schema in its place', async () => {
			const wrapper = createWrapper( THREE_PROPERTIES );
			await removeProperty( wrapper, 'Beta' );

			await undoRemoval( wrapper, 'Beta' );

			expect( propertyNames( wrapper ) ).toEqual( [ 'Alpha', 'Beta', 'Gamma' ] );
		} );

		it( 'no longer lists a restored property as removed', async () => {
			const wrapper = createWrapper( THREE_PROPERTIES );
			await removeProperty( wrapper, 'Beta' );

			await undoRemoval( wrapper, 'Beta' );

			expect( removedNames( wrapper ) ).toEqual( [] );
		} );

		it( 'restores a property with the changes made to it before it was removed', async () => {
			const wrapper = createWrapper( THREE_PROPERTIES );
			await selectProperty( wrapper, 'Beta' );
			editSelectedProperty( wrapper, newTextProperty( { name: 'Beta', required: true } ) );
			await removeProperty( wrapper, 'Beta' );

			await undoRemoval( wrapper, 'Beta' );

			expect( editedSchema( wrapper ).getPropertyDefinition( 'Beta' ).required ).toBe( true );
		} );

		it( 'restores a renamed saved property as saved under its old name, so that renaming it stays a rename', async () => {
			const wrapper = createWrapper( THREE_PROPERTIES );
			await selectProperty( wrapper, 'Beta' );
			editSelectedProperty( wrapper, newTextProperty( { name: 'Bet2' } ) );
			await removeProperty( wrapper, 'Bet2' );

			await undoRemoval( wrapper, 'Bet2' );

			expect( wrapper.findComponent( { name: 'PropertyDefinitionEditor' } ).props( 'savedName' ) ).toBe( 'Beta' );
		} );

		it( 'does not mark a restored property\'s problem the user had not left', async () => {
			const wrapper = createWrapper( schemaWith( newTextProperty( { name: 'Alpha' } ), relationPropertyWithoutTarget( 'Author' ) ) );
			await removeProperty( wrapper, 'Author' );

			await undoRemoval( wrapper, 'Author' );

			expect( statusOf( wrapper, propertyRow( 'Author' ) ) ).toBeNull();
		} );

		it( 'marks a restored property\'s problem again when the user had left it', async () => {
			const wrapper = createWrapper( schemaWith( newTextProperty( { name: 'Alpha' } ), relationPropertyWithoutTarget( 'Author' ) ) );
			await selectProperty( wrapper, 'Author' );
			await selectProperty( wrapper, 'Alpha' );
			await removeProperty( wrapper, 'Author' );

			await undoRemoval( wrapper, 'Author' );

			expect( statusOf( wrapper, propertyRow( 'Author' ) ) ).not.toBeNull();
		} );

		it( 'counts restoring a property as a change', async () => {
			const wrapper = createWrapper( THREE_PROPERTIES );
			await removeProperty( wrapper, 'Beta' );
			const changesBefore = wrapper.emitted( 'change' )!.length;

			await undoRemoval( wrapper, 'Beta' );

			expect( wrapper.emitted( 'change' )!.length ).toBeGreaterThan( changesBefore );
		} );

		it( 'keeps one row, in the place of the property removed last, for a name whose property is removed again', async () => {
			const wrapper = createWrapper( schemaWith(
				newTextProperty( { name: 'Alpha' } ),
				newTextProperty( { name: 'Beta' } ),
				newTextProperty( { name: 'Gamma' } ),
				newTextProperty( { name: 'Delta' } ),
			) );
			await removeProperty( wrapper, 'Beta' );
			await selectProperty( wrapper, 'Gamma' );
			editSelectedProperty( wrapper, newTextProperty( { name: 'Beta' } ) );

			await removeProperty( wrapper, 'Beta' );

			expect( shownRows( wrapper ) ).toEqual( [ 'Alpha', '[Beta]', 'Delta' ] );
		} );

		it( 'restores nothing while the selected property holds text it cannot be left with', async () => {
			const wrapper = createWrapperWithPropertyEditor( schemaWith( newNumberProperty( { name: 'Score' } ), newTextProperty( { name: 'Beta' } ) ) );
			await removeProperty( wrapper, 'Beta' );
			await reportUnparseableNumber( wrapper.findComponent( NumberInput ).find( 'input' ) );

			await undoRemoval( wrapper, 'Beta' );

			expect( propertyNames( wrapper ) ).toEqual( [ 'Score' ] );
		} );

		it( 'gives an added property a name no removed property has', async () => {
			const wrapper = createWrapper( THREE_PROPERTIES );
			await propertyList( wrapper ).vm.$emit( 'addProperty' );
			await removeProperty( wrapper, 'New Property 1' );

			await propertyList( wrapper ).vm.$emit( 'addProperty' );
			await flushPromises();

			expect( shownRows( wrapper ) ).toEqual( [ 'Alpha', 'Beta', 'Gamma', '[New Property 1]', 'New Property 2' ] );
		} );

		it( 'forgets the removed properties when the host switches it to another Schema', async () => {
			const wrapper = createWrapper( THREE_PROPERTIES );
			await removeProperty( wrapper, 'Beta' );

			await wrapper.setProps( { initialSchema: schemaWith( newTextProperty( { name: 'Delta' } ) ) } );

			expect( removedNames( wrapper ) ).toEqual( [] );
		} );

	} );
} );

describe( 'SchemaEditor pane divider', () => {

	const schemaWithProperty = newSchema( {
		title: 'Test',
		description: '',
		properties: new PropertyDefinitionList( [
			createPropertyDefinitionFromJson( 'Name', { type: 'text' } ),
		] ),
	} );

	const emptySchema = newSchema( { title: 'Test', description: '', properties: new PropertyDefinitionList( [] ) } );

	it( 'sits between the list and the editor', () => {
		const wrapper = createWrapper( schemaWithProperty );

		const children = [ ...wrapper.element.children ].map( ( child ) => child.className );

		expect( wrapper.findComponent( PaneDivider ).exists() ).toBe( true );
		expect( children[ 1 ] ).toContain( 'ext-neowiki-pane-divider' );
	} );

	it( 'sits beside the label pane too', () => {
		const wrapper = createWrapper( emptySchema );

		expect( wrapper.findComponent( PaneDivider ).exists() ).toBe( true );
	} );

	it( 'points at the property list it sizes', () => {
		const wrapper = createWrapper( schemaWithProperty );

		const listId = wrapper.find( '.ext-neowiki-schema-editor' ).element.children[ 0 ].id;

		expect( listId ).not.toBe( '' );
		expect( wrapper.findComponent( PaneDivider ).props( 'controls' ) ).toBe( listId );
	} );

	it( 'gives the list the width the divider asks for', async () => {
		const wrapper = createWrapper( schemaWithProperty );

		wrapper.findComponent( PaneDivider ).vm.$emit( 'resize', 500 );
		await nextTick();

		expect( wrapper.find( '.ext-neowiki-schema-editor' ).attributes( 'style' ) )
			.toContain( '--ext-neowiki-pane-size: 500px' );
		expect( wrapper.findComponent( PaneDivider ).props( 'size' ) ).toBe( 500 );
	} );

	it( 'remembers the width once the gesture ends', async () => {
		const global = globalThis as unknown as { mw?: Record<string, unknown> };
		const before = global.mw;
		const storage = { get: vi.fn( () => null ), set: vi.fn( () => true ) };
		global.mw = { ...before, storage };

		try {
			const wrapper = createWrapper( schemaWithProperty );
			wrapper.findComponent( PaneDivider ).vm.$emit( 'resize', 500 );
			wrapper.findComponent( PaneDivider ).vm.$emit( 'commit' );
			await nextTick();

			expect( storage.set ).toHaveBeenCalledWith( 'neowiki-schema-editor-pane-size', '500' );
		} finally {
			global.mw = before;
		}
	} );

	it( 'tells the divider the bounds it may move between', () => {
		const divider = createWrapper( schemaWithProperty ).findComponent( PaneDivider );

		expect( divider.props( 'min' ) ).toBe( 192 );
		// jsdom measures nothing, so the bound is the current width and the divider still moves.
		expect( divider.props( 'max' ) ).toBe( 320 );
		expect( divider.props( 'disabled' ) ).toBe( false );
	} );

} );
