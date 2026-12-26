import { DOMWrapper, flushPromises, VueWrapper } from '@vue/test-utils';
import { defineComponent, markRaw, ref } from 'vue';
import { beforeEach, describe, expect, it, type Mock, onTestFinished, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useSchemaStore } from '@/stores/SchemaStore.ts';
import { newRelationProperty } from '@/domain/propertyTypes/Relation';
import { CdxButton, CdxCheckbox, CdxLookup, CdxSelect, type MenuItemData } from '@wikimedia/codex';
import PropertyDefinitionEditor, { type PropertyDefinitionEditorExposes } from '@/components/SchemaEditor/PropertyDefinitionEditor.vue';
import SubjectPicker from '@/components/common/SubjectPicker.vue';
import { SubjectCreationKey } from '@/components/common/SubjectCreation.ts';
import NumberInput from '@/components/Value/NumberInput.vue';
import DateInput from '@/components/Value/DateInput.vue';
import DateTimeInput from '@/components/Value/DateTimeInput.vue';
import { newTextProperty, TextProperty } from '@/domain/propertyTypes/Text';
import { newNumberProperty, type NumberProperty } from '@/domain/propertyTypes/Number';
import { DateType, newDateProperty } from '@/domain/propertyTypes/Date';
import { EdtfType } from '@/domain/propertyTypes/Edtf';
import { NeoWikiExtension } from '@/NeoWikiExtension';
import { registerBuiltInEditingComponents } from '../../NeoWikiTestServices.ts';
import { Service } from '@/NeoWikiServices';
import { newFrontendRegistrar } from '../../presentation/newFrontendRegistrar';
import { PropertyTypeRegistry } from '@/domain/PropertyType';
import { OPTIONAL_PROPERTY_TYPES, registerEnabledPropertyTypes } from '@/presentation/optionalPropertyTypes';
import { newDateTimeProperty } from '@/domain/propertyTypes/DateTime';
import DateAttributesEditor from '@/components/SchemaEditor/Property/DateAttributesEditor.vue';
import TextAttributesEditor from '@/components/SchemaEditor/Property/TextAttributesEditor.vue';
import NumberAttributesEditor from '@/components/SchemaEditor/Property/NumberAttributesEditor.vue';
import ConstraintField from '@/components/SchemaEditor/Property/ConstraintField.vue';
import type { PropertyTypeRegistration } from '@/domain/PropertyTypeRegistration';
import { ValueType } from '@/domain/Value';
import { newSelectProperty, SelectProperty } from '@/domain/propertyTypes/Select';
import SelectAttributesEditor from '@/components/SchemaEditor/Property/SelectAttributesEditor.vue';
import RelationAttributesEditor from '@/components/SchemaEditor/Property/RelationAttributesEditor.vue';
import { PropertyDefinition, PropertyName } from '@/domain/PropertyDefinition';
import { newNumberValue, newRelation, newStringValue, RelationValue, type StringValue } from '@/domain/Value';
import { newUrlProperty } from '@/domain/propertyTypes/Url';
import type { Schema } from '@/domain/Schema';
import type { SubjectViolation } from '@/domain/SubjectViolation';
import { InMemorySchemaRepository } from '@/application/SchemaRepository';
import { type PropertyRenaming, PropertyRenamingKey } from '@/components/SchemaEditor/PropertyRenaming.ts';
import { newSubject } from '@/TestHelpers.ts';
import {
	accessibleName,
	createTestWrapper,
	FieldProps,
	findPropertyNameInput,
	labelRows,
	labelTextInputs,
	offeredInfo,
	pickSeverity,
	precedes,
	pressOn,
	renamingWithoutConfirmation,
	reportPartlyClearedDate,
	reportUnparseableNumber,
	searchLanguageFromHandle,
	selectedText,
	setupMwMock,
	shownSeverity,
	typeNewPropertyName,
} from '../../VueTestHelpers.ts';

const INITIAL_VALUE_FIELD = '.property-definition-editor__default';

describe( 'PropertyDefinitionEditor', () => {
	beforeEach( () => {
		// The relation attributes editor reaches TargetSchemasInput, which calls useSchemaStore() at setup.
		setActivePinia( createPinia() );
		setupMwMock( { config: { wgUserLanguage: 'en' } } );
	} );

	function newWrapper(
		property: PropertyDefinition,
		props: { otherPropertyNames?: string[] } = {},
	): VueWrapper {
		return createTestWrapper( PropertyDefinitionEditor, { property, otherPropertyNames: [], savedName: null, ...props } );
	}

	function unparseableInputMessage( wrapper: VueWrapper ): string | null {
		return ( wrapper.vm as unknown as PropertyDefinitionEditorExposes ).unparseableInputMessage();
	}

	function lastEmittedProperty( wrapper: VueWrapper ): PropertyDefinition {
		const emitted = wrapper.emitted( 'update:property-definition' );
		return emitted![ emitted!.length - 1 ][ 0 ] as PropertyDefinition;
	}

	async function changeTypeTo( wrapper: VueWrapper, type: string ): Promise<void> {
		await wrapper.findComponent( CdxSelect ).vm.$emit( 'update:selected', type );
	}

	async function setRequired( wrapper: VueWrapper, required: boolean ): Promise<void> {
		await wrapper.findComponent( '.ext-neowiki-property-editor__required' ).findComponent( CdxCheckbox ).vm.$emit( 'update:modelValue', required );
	}

	function newWrapperOnWikiWithEdtf(): VueWrapper {
		setupMwMock( { config: { wgUserLanguage: 'en', wgNeoWikiEnabledPropertyTypes: [ EdtfType.typeName ] } } );

		// A registry of its own, since registering EDTF date in the shared one would offer it to every other test.
		const componentRegistry = new NeoWikiExtension().getTypeSpecificComponentRegistry();
		registerBuiltInEditingComponents( componentRegistry );
		registerEnabledPropertyTypes(
			newFrontendRegistrar( { components: componentRegistry } ),
			OPTIONAL_PROPERTY_TYPES,
		);

		return createTestWrapper(
			PropertyDefinitionEditor,
			{ property: newTextProperty(), otherPropertyNames: [], savedName: null },
			{ [ Service.ComponentRegistry ]: componentRegistry },
		);
	}

	function offeredTypes( wrapper: VueWrapper ): string[] {
		return ( wrapper.findComponent( CdxSelect ).props( 'menuItems' ) as MenuItemData[] ).map( ( item ) => String( item.value ) );
	}

	it( 'offers EDTF date right after Date on a wiki that turns it on', () => {
		const types = offeredTypes( newWrapperOnWikiWithEdtf() );

		expect( types.indexOf( EdtfType.typeName ) ).toBe( types.indexOf( DateType.typeName ) + 1 );
	} );

	it( 'keeps the definition when its own type is picked again', async () => {
		const wrapper = newWrapper( newDateProperty( { name: 'Born', minimum: '1990' } ) );

		await changeTypeTo( wrapper, 'date' );

		expect( wrapper.findComponent( DateAttributesEditor ).props( 'property' ) )
			.toEqual( expect.objectContaining( { minimum: '1990' } ) );
	} );

	it( 'initializes the type-specific fields when the type changes to Select', async () => {
		const wrapper = newWrapper( newTextProperty( { name: 'Status' } ) );

		await changeTypeTo( wrapper, 'select' );

		const property = lastEmittedProperty( wrapper ) as SelectProperty;
		expect( property.type ).toBe( 'select' );
		expect( property.options ).toEqual( [] );
		expect( property.multiple ).toBe( false );
	} );

	it( 'starts a property that becomes Text with language at one value per language', async () => {
		// The initial value field of such a property starts in the wiki's language.
		setupMwMock( { config: { wgContentLanguage: 'en' } } );
		const wrapper = newWrapper( newTextProperty( { name: 'Caption' } ) );

		await changeTypeTo( wrapper, 'monolingualText' );

		expect( lastEmittedProperty( wrapper ) ).toMatchObject( { multiple: true, uniqueLanguages: true } );
	} );

	it( 'preserves the shared fields when the type changes', async () => {
		const wrapper = newWrapper( newTextProperty( { name: 'Status', required: true } ) );

		await changeTypeTo( wrapper, 'select' );

		const property = lastEmittedProperty( wrapper );
		expect( property.name.toString() ).toBe( 'Status' );
		expect( property.required ).toBe( true );
	} );

	it( 'clears the now-invalid default value when the type changes', async () => {
		const wrapper = newWrapper( newTextProperty( { name: 'Status', default: newStringValue( 'draft' ) } ) );

		await changeTypeTo( wrapper, 'select' );

		expect( lastEmittedProperty( wrapper ).default ).toBeUndefined();
	} );

	it( 'says where a property\'s description shows to its Description field too, for screen readers', () => {
		const wrapper = newWrapper( newTextProperty( { name: 'Motto' } ) );

		expect( wrapper.findAll( '.cdx-label__description' ).map( ( description ) => description.text() ) )
			.toContain( 'neowiki-property-editor-description-info' );
	} );

	it( 'says where a property\'s description shows, behind an info button', () => {
		const wrapper = newWrapper( newTextProperty( { name: 'Motto' } ) );

		expect( offeredInfo( wrapper ) ).toContainEqual(
			{ name: 'neowiki-info-button-labelneowiki-property-editor-description', text: 'neowiki-property-editor-description-info' },
		);
	} );

	describe( 'labels', () => {
		it( 'are taken from the labels field', async () => {
			const wrapper = newWrapper( newDateProperty( { name: 'Birth date' } ) );

			await labelTextInputs( wrapper )[ 0 ].setValue( 'Date of birth' );

			expect( lastEmittedProperty( wrapper ).labels ).toEqual( { en: 'Date of birth' } );
		} );

		it( 'keep the ones the property has when another is typed', async () => {
			const wrapper = newWrapper( { ...newDateProperty( { name: 'Birth date' } ), labels: { de: 'Geburtsdatum' } } );

			await labelTextInputs( wrapper )[ 1 ].setValue( 'Date of birth' );

			expect( lastEmittedProperty( wrapper ).labels ).toEqual( { de: 'Geburtsdatum', en: 'Date of birth' } );
		} );

		it( 'are kept when the type changes', async () => {
			const wrapper = newWrapper( { ...newTextProperty( { name: 'Birth date' } ), labels: { de: 'Geburtsdatum' } } );

			await changeTypeTo( wrapper, 'date' );

			expect( lastEmittedProperty( wrapper ).labels ).toEqual( { de: 'Geburtsdatum' } );
		} );

		it( 'hold the save while the labels field holds two in one language', async () => {
			const wrapper = newWrapper( { ...newDateProperty( { name: 'Birth date' } ), labels: { en: 'Date of birth' } } );

			await labelTextInputs( wrapper )[ 1 ].setValue( 'Birthday' );
			await searchLanguageFromHandle( labelRows( wrapper )[ 1 ], 'English' );

			expect( unparseableInputMessage( wrapper ) ).toBe( 'neowiki-field-single-value-per-language' );
		} );
	} );

	it( 'puts Require a value before the fields of the property\'s type, which differ from type to type', () => {
		const wrapper = newWrapper( newNumberProperty() );

		expect( precedes(
			wrapper.get( '.ext-neowiki-property-editor__required' ).element,
			wrapper.get( '.number-attributes' ).element,
		) ).toBe( true );
	} );

	describe( 'Display section', () => {
		function displayAttributesSection( wrapper: VueWrapper ): Omit<DOMWrapper<Element>, 'exists'> {
			return wrapper.get( '.ext-neowiki-property-editor__display-attributes' );
		}

		it( 'sets the precision typed into it', async () => {
			const wrapper = newWrapper( newNumberProperty() );

			await displayAttributesSection( wrapper ).find( 'input' ).setValue( '2' );

			expect( ( lastEmittedProperty( wrapper ) as NumberProperty ).precision ).toBe( 2 );
		} );

		it( 'shows the precision the property has', () => {
			const wrapper = newWrapper( newNumberProperty( { precision: 2 } ) );

			expect( ( displayAttributesSection( wrapper ).find( 'input' ).element as HTMLInputElement ).value ).toBe( '2' );
		} );

		it( 'says an empty field shows numbers as entered, since the Schema\'s own precision has nothing beneath it', () => {
			const wrapper = newWrapper( newNumberProperty( { precision: 2 } ) );

			expect( displayAttributesSection( wrapper ).text() ).toContain( 'neowiki-display-attribute-precision-as-entered' );
		} );

		it( 'appears once the type changes to one with Display Attributes', async () => {
			const wrapper = newWrapper( newTextProperty() );

			await changeTypeTo( wrapper, 'number' );

			expect( displayAttributesSection( wrapper ).isVisible() ).toBe( true );
		} );

		it( 'offers no reset, since the Schema\'s own precision has nothing to fall back to', () => {
			const wrapper = newWrapper( newNumberProperty( { precision: 2 } ) );

			expect( displayAttributesSection( wrapper ).findComponent( CdxButton ).exists() ).toBe( false );
		} );

		it( 'comes after the value fields', () => {
			const wrapper = newWrapper( newNumberProperty() );

			expect( precedes( wrapper.getComponent( NumberInput ).element, displayAttributesSection( wrapper ).element ) ).toBe( true );
		} );

		it( 'is left out for a type without Display Attributes', () => {
			const wrapper = newWrapper( newTextProperty() );

			expect( wrapper.find( '.ext-neowiki-property-editor__display-attributes' ).exists() ).toBe( false );
		} );

		it( 'previews the type\'s example value as the precision typed shows it', async () => {
			const wrapper = newWrapper( newNumberProperty() );

			await displayAttributesSection( wrapper ).find( 'input' ).setValue( '1' );

			expect( wrapper.get( '[role="group"][aria-label="neowiki-property-editor-preview"]' ).text() ).toBe( '1234.6' );
		} );

		it( 'holds the save while its field holds text it cannot read', async () => {
			const wrapper = newWrapper( newNumberProperty() );

			await reportUnparseableNumber( displayAttributesSection( wrapper ).find( 'input' ) );

			expect( unparseableInputMessage( wrapper ) ).toBe( 'neowiki-field-invalid-number' );
		} );

		it( 'holds the save while its field holds a precision it refuses', async () => {
			const wrapper = newWrapper( newNumberProperty( { precision: 2 } ) );

			await displayAttributesSection( wrapper ).find( 'input' ).setValue( '101' );

			expect( unparseableInputMessage( wrapper ) ).toBe( 'neowiki-property-editor-precision-whole-number' );
		} );
	} );

	it( 'takes the initial value typed into its field', async () => {
		const wrapper = newWrapper( newNumberProperty( { name: 'Score' } ) );

		await wrapper.findComponent( NumberInput ).find( 'input' ).setValue( '7' );

		expect( lastEmittedProperty( wrapper ).default ).toEqual( newNumberValue( 7 ) );
	} );

	it( 'keeps Constraint severities when an attribute is edited', async () => {
		const wrapper = newWrapper( {
			...newTextProperty( { name: 'Status', minLength: 2 } ),
			constraintSeverities: { minLength: 'error' },
		} );

		await wrapper.findComponent( TextAttributesEditor ).vm.$emit( 'update:property', { minLength: 5 } );

		const property = lastEmittedProperty( wrapper ) as TextProperty;
		expect( property.minLength ).toBe( 5 );
		expect( property.constraintSeverities ).toEqual( { minLength: 'error' } );
	} );

	it( 'drops Constraint severities when the type changes, like the other Constraint fields', async () => {
		const wrapper = newWrapper( {
			...newTextProperty( { name: 'Status' } ),
			constraintSeverities: { minLength: 'error', multiple: 'error' },
		} );

		await changeTypeTo( wrapper, 'select' );

		expect( lastEmittedProperty( wrapper ).constraintSeverities ).toBeUndefined();
	} );

	it( 'keeps the severity of required when the type changes, since required is kept too', async () => {
		const wrapper = newWrapper( {
			...newTextProperty( { name: 'Status', required: true, minLength: 2 } ),
			constraintSeverities: { minLength: 'error', required: 'error' },
		} );

		await changeTypeTo( wrapper, 'select' );

		expect( lastEmittedProperty( wrapper ).constraintSeverities ).toEqual( { required: 'error' } );
	} );

	describe( 'on a wiki that gives new Constraints an error', () => {
		beforeEach( () => {
			setupMwMock( { config: { wgUserLanguage: 'en', wgNeoWikiInitialConstraintSeverity: 'error' } } );
		} );

		it( 'gives a Constraint the author sets that severity', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status' } ) );

			await setRequired( wrapper, true );

			expect( lastEmittedProperty( wrapper ).constraintSeverities ).toEqual( { required: 'error' } );
		} );

		it( 'gives the Constraints a property starts with when its type changes that severity', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status' } ) );

			await changeTypeTo( wrapper, 'select' );

			expect( lastEmittedProperty( wrapper ).constraintSeverities ).toEqual( { multiple: 'error' } );
		} );

		it( 'keeps a required value at warning when the type changes', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status', required: true } ) );

			await changeTypeTo( wrapper, 'select' );

			expect( lastEmittedProperty( wrapper ).constraintSeverities ).toEqual( { multiple: 'error' } );
		} );
	} );

	describe( 'unsetting a Constraint', () => {
		it( 'keeps the severity of a bound that is cleared, since a bound being typed reads as cleared', async () => {
			const wrapper = newWrapper( {
				...newTextProperty( { name: 'Status', minLength: 2, maxLength: 40 } ),
				constraintSeverities: { minLength: 'error', maxLength: 'error' },
			} );

			await wrapper.findComponent( TextAttributesEditor ).vm.$emit( 'update:property', { minLength: undefined } );

			expect( lastEmittedProperty( wrapper ).constraintSeverities ).toEqual( { minLength: 'error', maxLength: 'error' } );
		} );

		it( 'drops the severity of unique values when they are no longer required', async () => {
			const wrapper = newWrapper( {
				...newTextProperty( { name: 'Status', multiple: true, uniqueItems: true } ),
				constraintSeverities: { uniqueItems: 'error' },
			} );

			await wrapper.findComponent( TextAttributesEditor ).vm.$emit( 'update:property', { uniqueItems: false } );

			expect( lastEmittedProperty( wrapper ).constraintSeverities ).toBeUndefined();
		} );

		it( 'drops the severity of the options when the last one is removed', async () => {
			const wrapper = newWrapper( {
				...newSelectProperty( { name: 'Status', options: [ { id: 'open', label: 'Open' } ] } ),
				constraintSeverities: { options: 'error' },
			} );

			await wrapper.findComponent( SelectAttributesEditor ).vm.$emit( 'update:property', { options: [] } );

			expect( lastEmittedProperty( wrapper ).constraintSeverities ).toBeUndefined();
		} );

		it( 'keeps the severity of the single-value rule while multiple values are toggled on and off', async () => {
			const wrapper = newWrapper( {
				...newSelectProperty( { name: 'Status', multiple: false } ),
				constraintSeverities: { multiple: 'error' },
			} );
			const attributesEditor = wrapper.findComponent( SelectAttributesEditor );

			await attributesEditor.vm.$emit( 'update:property', { multiple: true } );
			await attributesEditor.vm.$emit( 'update:property', { multiple: false } );

			expect( lastEmittedProperty( wrapper ).constraintSeverities ).toEqual( { multiple: 'error' } );
		} );

		it( 'drops the severity of required when a value is no longer required', async () => {
			const wrapper = newWrapper( {
				...newTextProperty( { name: 'Status', required: true } ),
				constraintSeverities: { required: 'error' },
			} );

			await setRequired( wrapper, false );

			const property = lastEmittedProperty( wrapper );
			expect( property.required ).toBe( false );
			expect( property.constraintSeverities ).toBeUndefined();
		} );
	} );

	describe( 'a Constraint of an extension type', () => {
		const PaletteAttributesEditor = markRaw( defineComponent( {
			components: { ConstraintField },
			template: '<ConstraintField constraint="colors" label="Colors"><span /></ConstraintField>',
		} ) );

		const paletteRegistration: PropertyTypeRegistration = {
			typeName: 'palette',
			valueType: ValueType.String,
			displayAttributeNames: [],
			createPropertyDefinitionFromJson: ( base ) => ( { ...base, colors: [] } ),
			getExampleValue: () => newStringValue( '#ff5733' ),
			activeConstraints: ( property ) => ( property as PropertyDefinition & { colors: string[] } ).colors.length > 0 ? [ 'colors' ] : [],
			displayComponent: markRaw( { render: () => null } ),
			inputComponent: markRaw( { render: () => null } ),
			attributesEditor: PaletteAttributesEditor,
			label: 'palette',
			icon: 'palette' as never,
		};

		function newPaletteWrapper( colors: string[] ): VueWrapper {
			const componentRegistry = new NeoWikiExtension().getTypeSpecificComponentRegistry();
			const propertyTypeRegistry = new PropertyTypeRegistry();
			newFrontendRegistrar( { components: componentRegistry, propertyTypes: propertyTypeRegistry } ).registerPropertyType( paletteRegistration );

			const property = { name: new PropertyName( 'Colour' ), type: 'palette', description: '', required: false, colors };

			return createTestWrapper(
				PropertyDefinitionEditor,
				{ property, otherPropertyNames: [], savedName: null },
				{ [ Service.ComponentRegistry ]: componentRegistry, [ Service.PropertyTypeRegistry ]: propertyTypeRegistry },
			);
		}

		it( 'offers the severity of a Constraint that the definition sets', () => {
			const wrapper = newPaletteWrapper( [ '#ff5733' ] );

			expect( shownSeverity( wrapper, 'Colors' ) ).toBe( 'Warning' );
		} );

		it( 'applies the changed severity of the Constraint', async () => {
			const wrapper = newPaletteWrapper( [ '#ff5733' ] );

			await pickSeverity( wrapper, 'Colors', 'Error' );

			expect( lastEmittedProperty( wrapper ).constraintSeverities ).toEqual( { colors: 'error' } );
		} );
	} );

	describe( 'required Constraint severity', () => {
		const REQUIRED = 'neowiki-property-editor-required';

		it( 'shows a required value ticked', () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status', required: true } ) );

			expect( wrapper.findComponent( '.ext-neowiki-property-editor__required' ).findComponent( CdxCheckbox ).props( 'modelValue' ) ).toBe( true );
		} );

		it( 'shows the current severity of required', () => {
			const wrapper = newWrapper( { ...newTextProperty( { name: 'Status', required: true } ), constraintSeverities: { required: 'error' } } );

			expect( shownSeverity( wrapper, REQUIRED ) ).toBe( 'Error' );
		} );

		it( 'offers no severity while a value is not required', () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status', required: false } ) );

			expect( shownSeverity( wrapper, REQUIRED ) ).toBeUndefined();
		} );

		it( 'offers a severity once a value is required', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status', required: false } ) );

			await setRequired( wrapper, true );

			expect( shownSeverity( wrapper, REQUIRED ) ).toBe( 'Warning' );
		} );

		it( 'shows the severity picked for required', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status', required: true } ) );

			await pickSeverity( wrapper, REQUIRED, 'Error' );

			expect( shownSeverity( wrapper, REQUIRED ) ).toBe( 'Error' );
		} );

		it( 'applies the changed severity of required, keeping the other annotations', async () => {
			const wrapper = newWrapper( {
				...newTextProperty( { name: 'Status', required: true, minLength: 2 } ),
				constraintSeverities: { minLength: 'error' },
			} );

			await pickSeverity( wrapper, REQUIRED, 'Error' );

			expect( lastEmittedProperty( wrapper ).constraintSeverities ).toEqual( { minLength: 'error', required: 'error' } );
		} );

		it( 'drops the annotation when required goes back to warning', async () => {
			const wrapper = newWrapper( {
				...newTextProperty( { name: 'Status', required: true } ),
				constraintSeverities: { required: 'error' },
			} );

			await pickSeverity( wrapper, REQUIRED, 'Warning' );

			expect( lastEmittedProperty( wrapper ).constraintSeverities ).toBeUndefined();
		} );
	} );

	describe( 'Unparseable text', () => {
		it( 'reports nothing while the initial value can be read', () => {
			const wrapper = newWrapper( newNumberProperty( { name: 'Score', default: newNumberValue( 5 ) } ) );

			expect( unparseableInputMessage( wrapper ) ).toBeNull();
		} );

		it( 'reports the field message when the initial-value field holds text it cannot turn into a value', async () => {
			const wrapper = newWrapper( newNumberProperty( { name: 'Score' } ) );

			await reportUnparseableNumber( wrapper.findComponent( NumberInput ).find( 'input' ) );

			expect( unparseableInputMessage( wrapper ) ).toBe( 'neowiki-field-invalid-number' );
		} );

		it( 'reports the field message when an attribute field holds text it cannot turn into a value', async () => {
			const wrapper = newWrapper( newNumberProperty( { name: 'Score' } ) );

			await reportUnparseableNumber( wrapper.findComponent( NumberAttributesEditor ).find( 'input' ) );

			expect( unparseableInputMessage( wrapper ) ).toBe( 'neowiki-field-invalid-number' );
		} );

		it( 'reports the field message when a date initial value does not read as a date', async () => {
			const wrapper = newWrapper( newDateProperty( { name: 'Founded' } ) );

			await wrapper.findComponent( DateInput ).find( 'input' ).setValue( '198x' );

			expect( unparseableInputMessage( wrapper ) ).toBe( 'neowiki-field-unreadable-date198x' );
		} );

		it( 'reports the field message when a date and time initial value is partly cleared', async () => {
			const wrapper = newWrapper( newDateTimeProperty( { name: 'Opened' } ) );

			await reportPartlyClearedDate( wrapper.findComponent( DateTimeInput ).find( 'input' ) );

			expect( unparseableInputMessage( wrapper ) ).toBe( 'neowiki-field-invalid-datetime' );
		} );

		it( 'reports the message of an attribute the definition cannot take', async () => {
			const wrapper = newWrapper( newDateProperty( { name: 'Born', minimum: '1990' } ) );

			await wrapper.find( '.date-attributes__minimum .ext-neowiki-text-input-with-footer__text input' ).setValue( '198x' );

			expect( unparseableInputMessage( wrapper ) ).toBe( 'neowiki-field-unreadable-date198x' );
		} );

		it( 'reports nothing while no field holds text it cannot read', () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status' } ) );

			expect( unparseableInputMessage( wrapper ) ).toBeNull();
		} );
	} );

	describe( 'initial value of a relation property', () => {
		beforeEach( () => {
			useSchemaStore().fetchAllSchemaSummaries = vi.fn().mockResolvedValue( [
				{ name: 'Birth', description: '', propertyCount: 1, subjectsAreDependent: true },
				{ name: 'City', description: '', propertyCount: 1, subjectsAreDependent: false },
			] );
		} );

		function offersInitialValue( wrapper: VueWrapper ): boolean {
			return wrapper.text().includes( 'neowiki-property-editor-initial-value' );
		}

		it( 'is not offered where the target Schemas have Dependent Subjects', async () => {
			const wrapper = newWrapper( newRelationProperty( { name: 'Birth', targetSchemas: [ 'Birth' ] } ) );
			await flushPromises();

			expect( offersInitialValue( wrapper ) ).toBe( false );
		} );

		it( 'is offered where the target Schemas have standalone Subjects', async () => {
			const wrapper = newWrapper( newRelationProperty( { name: 'Place', targetSchemas: [ 'City' ] } ) );
			await flushPromises();

			expect( offersInitialValue( wrapper ) ).toBe( true );
		} );

		it( 'offers only saved Subjects where the editor around it can create Subjects and holds unsaved ones', async () => {
			const wrapper = createTestWrapper(
				PropertyDefinitionEditor,
				{ property: newRelationProperty( { name: 'Place', targetSchemas: [ 'City' ] } ), otherPropertyNames: [], savedName: null },
				{
					[ Service.SubjectLabelSearch ]: {
						searchSubjectLabels: async () => [ { id: 's1vienna1111111', label: 'Vienna', pageTitle: 'Vienna' } ],
					},
					[ SubjectCreationKey as symbol ]: {
						create: async () => null,
						drafts: () => [ newSubject( { label: 'Vienna, unsaved', schemaName: 'City' } ) ],
					},
				},
			);
			await flushPromises();

			const lookup = wrapper.findComponent( SubjectPicker ).findComponent( CdxLookup );
			await lookup.find( 'input' ).setValue( 'Vienna' );
			await flushPromises();

			expect( ( lookup.props( 'menuItems' ) as MenuItemData[] ).map( ( item ) => item.label ) ).toEqual( [ 'Vienna' ] );
		} );

		it( 'is no longer offered once a target Schema with Dependent Subjects is added', async () => {
			const wrapper = newWrapper( newRelationProperty( { name: 'Event', targetSchemas: [] } ) );
			await flushPromises();

			await wrapper.findComponent( RelationAttributesEditor ).vm.$emit( 'update:property', { targetSchemas: [ 'Birth' ] } );
			await flushPromises();

			expect( offersInitialValue( wrapper ) ).toBe( false );
		} );
	} );

	describe( 'name input', () => {
		function focusFirstField( wrapper: VueWrapper, nameSelected: boolean ): void {
			( wrapper.vm as unknown as PropertyDefinitionEditorExposes ).focusFirstField( nameSelected );
		}

		it( 'selects the whole name it focuses when asked, so typing replaces it', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'New Property 1' } ) );
			await flushPromises();

			focusFirstField( wrapper, true );

			expect( selectedText( findPropertyNameInput( wrapper ).element ) ).toBe( 'New Property 1' );
		} );

		it( 'leaves the name it focuses unselected otherwise', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status' } ) );
			await flushPromises();

			focusFirstField( wrapper, false );

			expect( selectedText( findPropertyNameInput( wrapper ).element ) ).toBe( '' );
		} );

		async function typeName( wrapper: VueWrapper, name: string ): Promise<void> {
			await findPropertyNameInput( wrapper ).setValue( name );
			await flushPromises();
		}

		function nameFieldProps( wrapper: VueWrapper ): FieldProps {
			return ( wrapper.findComponent( '.ext-neowiki-property-editor__name' ) as VueWrapper ).props() as FieldProps;
		}

		it( 'renames the property to the name typed', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status' } ), { otherPropertyNames: [ 'Title' ] } );

			await typeName( wrapper, 'State' );

			expect( lastEmittedProperty( wrapper ).name.toString() ).toBe( 'State' );
		} );

		it( 'says the name is taken when another property has it, even with spaces around it', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status' } ), { otherPropertyNames: [ 'Title' ] } );

			await typeName( wrapper, ' Title ' );

			expect( nameFieldProps( wrapper ).status ).toBe( 'error' );
			expect( nameFieldProps( wrapper ).messages ).toEqual( { error: 'neowiki-property-editor-name-takenTitle' } );
		} );

		it( 'keeps the last name it could take while the name typed is taken', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status' } ), { otherPropertyNames: [ 'Title' ] } );

			await typeName( wrapper, 'Titl' );
			await typeName( wrapper, 'Title' );

			expect( lastEmittedProperty( wrapper ).name.toString() ).toBe( 'Titl' );
		} );

		it( 'takes the name typed once no other property has it', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status' } ), { otherPropertyNames: [ 'Title' ] } );
			await typeName( wrapper, 'Title' );

			await wrapper.setProps( { otherPropertyNames: [] } );
			await flushPromises();

			expect( lastEmittedProperty( wrapper ).name.toString() ).toBe( 'Title' );
			expect( nameFieldProps( wrapper ).status ).toBe( 'default' );
		} );

		it( 'asks for a name when the name is cleared', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status' } ) );

			await typeName( wrapper, '  ' );

			expect( nameFieldProps( wrapper ).status ).toBe( 'error' );
			expect( nameFieldProps( wrapper ).messages ).toEqual( { error: 'neowiki-property-editor-name-required' } );
		} );

		it( 'renames the property to the canonical form of the name typed', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status' } ) );

			await typeName( wrapper, 'Birth\u{00A0}date\u{200B}' );

			expect( lastEmittedProperty( wrapper ).name.toString() ).toBe( 'Birth date' );
		} );

		it( 'says which rule the name typed breaks', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status' } ) );

			await typeName( wrapper, 'id' );

			expect( nameFieldProps( wrapper ).messages ).toEqual( { error: 'neowiki-property-name-reservedid' } );
		} );

		it( 'says which characters the name typed cannot contain', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status' } ) );

			await typeName( wrapper, 'Phone #|' );

			expect( nameFieldProps( wrapper ).messages ).toEqual( {
				error: 'neowiki-property-name-charactersPhone #|# and |',
			} );
		} );

		it( 'says the name typed is too similar to the name of another property', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status' } ), { otherPropertyNames: [ 'Birth date' ] } );

			await typeName( wrapper, 'birth_date' );

			expect( nameFieldProps( wrapper ).messages ).toEqual( {
				error: 'neowiki-property-name-near-duplicatebirth_dateBirth date',
			} );
		} );

		it( 'renames the property to its own name in another case', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Birth date' } ), { otherPropertyNames: [ 'Title' ] } );

			await typeName( wrapper, 'birth_date' );

			expect( lastEmittedProperty( wrapper ).name.toString() ).toBe( 'birth_date' );
		} );

		it( 'says how to write a name it opens with in another spelling', () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Birth  date' } ) );

			expect( nameFieldProps( wrapper ).messages ).toEqual( {
				error: 'neowiki-property-name-not-canonicalBirth  dateBirth date',
			} );
		} );

		it( 'names the invisible characters of a name it opens with in another spelling', () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Birth\u{200B}date\u{00AD}' } ) );

			expect( nameFieldProps( wrapper ).messages ).toEqual( {
				error: 'neowiki-property-name-not-canonical-invisibleBirth\u{200B}date\u{00AD}BirthdateU+200B and U+00AD',
			} );
		} );

		it( 'renames a property it opens with in another spelling once that spelling is typed', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Birth\u{200B}date' } ) );

			await typeName( wrapper, 'Birthdate' );

			expect( lastEmittedProperty( wrapper ).name.toString() ).toBe( 'Birthdate' );
		} );

		it( 'renames the property back to the name it opens with once that name is typed again', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'id' } ), { otherPropertyNames: [ 'Title' ] } );

			await typeName( wrapper, 'idx' );
			await typeName( wrapper, 'id' );

			expect( lastEmittedProperty( wrapper ).name.toString() ).toBe( 'id' );
		} );

		it( 'reports the name field message as input the save has to wait for', async () => {
			const wrapper = newWrapper( newTextProperty( { name: 'Status' } ), { otherPropertyNames: [ 'Title' ] } );

			await typeName( wrapper, 'Title' );

			expect( unparseableInputMessage( wrapper ) ).toBe( 'neowiki-property-editor-name-takenTitle' );
		} );
	} );

	describe( 'saved name', () => {
		function renamingConfirmed( confirmed: boolean, offered = true ): PropertyRenaming {
			return { offered: ref( offered ), needsConfirmation: () => true, confirm: vi.fn().mockResolvedValue( confirmed ) };
		}

		function editorOnSavedName( renaming: PropertyRenaming, name = 'Founded' ): VueWrapper {
			return createTestWrapper(
				PropertyDefinitionEditor,
				{ property: newTextProperty( { name } ), otherPropertyNames: [ 'Website' ], savedName: 'Founded' },
				{ [ PropertyRenamingKey as symbol ]: renaming },
			);
		}

		function renameButton( wrapper: VueWrapper ): DOMWrapper<Element> | undefined {
			return wrapper.findAll( 'button' )
				.find( ( button ) => accessibleName( button.element ) === 'neowiki-property-editor-rename-label' );
		}

		async function rename( wrapper: VueWrapper, name: string ): Promise<void> {
			await pressOn( await typeNewPropertyName( wrapper, name ), 'Enter' );
			await flushPromises();
		}

		it( 'heads the pane with the name rather than offering a field for it', () => {
			const wrapper = editorOnSavedName( renamingConfirmed( true ) );

			expect( wrapper.find( 'h3' ).text() ).toBe( 'Founded' );
			expect( findPropertyNameInput( wrapper ).exists() ).toBe( false );
		} );

		it( 'offers renaming in place while renaming is offered', () => {
			expect( renameButton( editorOnSavedName( renamingConfirmed( true ) ) ) ).toBeDefined();
		} );

		it( 'shows the name alone while renaming is not offered', () => {
			const wrapper = editorOnSavedName( renamingConfirmed( true, false ) );

			expect( renameButton( wrapper ) ).toBeUndefined();
			expect( wrapper.find( 'h3' ).text() ).toBe( 'Founded' );
		} );

		it( 'renames the property to the name typed without asking when the rename needs no confirmation', async () => {
			const wrapper = editorOnSavedName( renamingWithoutConfirmation() );

			await rename( wrapper, 'Date founded' );

			expect( lastEmittedProperty( wrapper ).name.toString() ).toBe( 'Date founded' );
		} );

		it( 'renames the property to the name typed once the rename is confirmed', async () => {
			const wrapper = editorOnSavedName( renamingConfirmed( true ) );

			await rename( wrapper, 'Date founded' );

			expect( lastEmittedProperty( wrapper ).name.toString() ).toBe( 'Date founded' );
			expect( wrapper.find( 'h3' ).text() ).toBe( 'Date founded' );
		} );

		it( 'asks to confirm the rename from the saved name to the name typed', async () => {
			const renaming = renamingConfirmed( true );

			await rename( editorOnSavedName( renaming, 'Date founded' ), 'Founding date' );

			expect( renaming.confirm ).toHaveBeenCalledWith( expect.objectContaining( { savedName: 'Founded', newName: 'Founding date' } ) );
		} );

		it( 'keeps the name when the rename is not confirmed', async () => {
			const wrapper = editorOnSavedName( renamingConfirmed( false ) );

			await rename( wrapper, 'Date founded' );

			expect( wrapper.emitted( 'update:property-definition' ) ).toBeUndefined();
			expect( wrapper.find( 'h3' ).text() ).toBe( 'Founded' );
		} );

		// A Tab or a click commits the name as the focus leaves it, so the dialog took the focus from nothing.
		it( 'gives the focus back to the rename button once the confirmation is answered', async () => {
			const wrapper = createTestWrapper(
				PropertyDefinitionEditor,
				{ property: newTextProperty( { name: 'Founded' } ), otherPropertyNames: [], savedName: 'Founded' },
				{ [ PropertyRenamingKey as symbol ]: renamingConfirmed( false ) },
				document.body,
			);
			onTestFinished( () => wrapper.unmount() );
			const input = await typeNewPropertyName( wrapper, 'Date founded' );

			await input.trigger( 'blur' );
			await flushPromises();

			expect( document.activeElement ).toBe( renameButton( wrapper )!.element );
		} );

		it( 'renames the property to the canonical form of the name typed', async () => {
			const wrapper = editorOnSavedName( renamingWithoutConfirmation() );

			await rename( wrapper, ' Date\u{00A0}founded' );

			expect( lastEmittedProperty( wrapper ).name.toString() ).toBe( 'Date founded' );
		} );

		it( 'renames the property back to the name it was saved with', async () => {
			const wrapper = editorOnSavedName( renamingWithoutConfirmation(), 'Date founded' );

			await rename( wrapper, 'Founded' );

			expect( lastEmittedProperty( wrapper ).name.toString() ).toBe( 'Founded' );
		} );

		it( 'renames nothing when the name typed is the name it has, written otherwise', async () => {
			const wrapper = editorOnSavedName( renamingConfirmed( true ), 'Date founded' );

			await rename( wrapper, ' Date founded ' );

			expect( wrapper.emitted( 'update:property-definition' ) ).toBeUndefined();
		} );

		it( 'says why the property cannot take the name typed', async () => {
			const wrapper = editorOnSavedName( renamingConfirmed( true ) );

			await typeNewPropertyName( wrapper, 'Website' );

			expect( wrapper.find( 'h3' ).text() ).toContain( 'neowiki-property-editor-name-takenWebsite' );
		} );

		// A Schema saved before the rules can hold both; renaming one of them is what fixes it.
		it( 'lets the property keep a name too similar to another one\'s', async () => {
			const wrapper = createTestWrapper(
				PropertyDefinitionEditor,
				{ property: newTextProperty( { name: 'Birth date' } ), otherPropertyNames: [ 'birth date' ], savedName: 'Birth date' },
				{ [ PropertyRenamingKey as symbol ]: renamingConfirmed( true ) },
			);

			await rename( wrapper, 'Birth date' );

			expect( wrapper.find( 'h3 input' ).exists() ).toBe( false );
		} );

		it( 'reports the name typed that the property cannot take as input the save has to wait for', async () => {
			const wrapper = editorOnSavedName( renamingConfirmed( true ) );

			await typeNewPropertyName( wrapper, 'Website' );

			expect( unparseableInputMessage( wrapper ) ).toBe( 'neowiki-property-editor-name-takenWebsite' );
		} );
	} );

	describe( 'problems with the initial value', () => {
		const ABOVE_MAXIMUM: SubjectViolation =
			{ propertyName: 'Height', code: 'max-value', args: [ 5 ], severity: 'warning', valuePartIndex: null };
		const PROBLEM = 'neowiki-field-max-value5';

		function editorOn( property: PropertyDefinition, validateInitialValues: Mock ): VueWrapper {
			return createTestWrapper(
				PropertyDefinitionEditor,
				{ property, otherPropertyNames: [], savedName: null },
				{ [ Service.SchemaRepository ]: Object.assign( new InMemorySchemaRepository( [] ), { validateInitialValues } ) },
			);
		}

		function heightWithInitialValue( initialValue: number | undefined ): NumberProperty {
			return newNumberProperty( {
				name: 'Height',
				maximum: 5,
				default: initialValue === undefined ? undefined : newNumberValue( initialValue ),
			} );
		}

		function useFakeTimers(): void {
			vi.useFakeTimers();
			onTestFinished( () => {
				vi.useRealTimers();
			} );
		}

		function changeMaximumTo( wrapper: VueWrapper, maximum: number ): void {
			wrapper.findComponent( NumberAttributesEditor ).vm.$emit( 'update:property', { maximum } );
		}

		it( 'shows on opening the property', async () => {
			const wrapper = editorOn( heightWithInitialValue( 9 ), vi.fn().mockResolvedValue( [ ABOVE_MAXIMUM ] ) );
			await flushPromises();

			expect( wrapper.find( INITIAL_VALUE_FIELD ).text() ).toContain( PROBLEM );
		} );

		it( 'leaves the initial value as it is and the save possible, an error included', async () => {
			const wrapper = editorOn(
				heightWithInitialValue( 9 ),
				vi.fn().mockResolvedValue( [ { ...ABOVE_MAXIMUM, severity: 'error' } ] ),
			);
			await flushPromises();

			expect( wrapper.find( INITIAL_VALUE_FIELD ).text() ).toContain( PROBLEM );
			expect( unparseableInputMessage( wrapper ) ).toBeNull();
			expect( wrapper.emitted( 'update:property-definition' ) ).toBeUndefined();
		} );

		it( 'does not ask the wiki about a property without an initial value', async () => {
			const validateInitialValues = vi.fn().mockResolvedValue( [] );

			editorOn( heightWithInitialValue( undefined ), validateInitialValues );
			await flushPromises();

			expect( validateInitialValues ).not.toHaveBeenCalled();
		} );

		it( 'follows a change to a Constraint', async () => {
			useFakeTimers();
			const validateInitialValues = vi.fn( async ( schema: Schema ) =>
				( schema.getPropertyDefinition( 'Height' ) as NumberProperty ).maximum === 5 ? [ ABOVE_MAXIMUM ] : [] );
			const wrapper = editorOn( heightWithInitialValue( 9 ), validateInitialValues );
			await flushPromises();

			changeMaximumTo( wrapper, 10 );
			await vi.runAllTimersAsync();
			expect( wrapper.find( INITIAL_VALUE_FIELD ).text() ).not.toContain( PROBLEM );

			changeMaximumTo( wrapper, 5 );
			await vi.runAllTimersAsync();
			expect( wrapper.find( INITIAL_VALUE_FIELD ).text() ).toContain( PROBLEM );
		} );

		it( 'follows a change once its field is left, on a wiki that validates only then', async () => {
			useFakeTimers();
			setupMwMock( { config: { wgUserLanguage: 'en', wgNeoWikiValidationDebounceMs: 0 } } );
			const validateInitialValues = vi.fn().mockResolvedValueOnce( [] ).mockResolvedValue( [ ABOVE_MAXIMUM ] );
			const wrapper = editorOn( heightWithInitialValue( 5 ), validateInitialValues );
			await flushPromises();
			changeMaximumTo( wrapper, 4 );
			await vi.runAllTimersAsync();
			expect( wrapper.find( INITIAL_VALUE_FIELD ).text() ).not.toContain( PROBLEM );

			await wrapper.findComponent( NumberAttributesEditor ).trigger( 'focusout' );
			await flushPromises();

			expect( wrapper.find( INITIAL_VALUE_FIELD ).text() ).toContain( PROBLEM );
		} );

		it( 'is looked for once per change, not again when the field is left', async () => {
			useFakeTimers();
			const validateInitialValues = vi.fn().mockResolvedValue( [] );
			const wrapper = editorOn( heightWithInitialValue( 5 ), validateInitialValues );
			await flushPromises();
			changeMaximumTo( wrapper, 4 );
			await vi.runAllTimersAsync();
			validateInitialValues.mockClear();

			await wrapper.findComponent( NumberAttributesEditor ).trigger( 'focusout' );
			await flushPromises();

			expect( validateInitialValues ).not.toHaveBeenCalled();
		} );

		it( 'goes as soon as the initial value is edited', async () => {
			const wrapper = editorOn( heightWithInitialValue( 9 ), vi.fn().mockResolvedValue( [ ABOVE_MAXIMUM ] ) );
			await flushPromises();
			expect( wrapper.find( INITIAL_VALUE_FIELD ).text() ).toContain( PROBLEM );

			await wrapper.find( `${ INITIAL_VALUE_FIELD } input` ).setValue( '4' );

			expect( wrapper.find( INITIAL_VALUE_FIELD ).text() ).not.toContain( PROBLEM );
		} );

		it( 'shows once the initial value is edited into one', async () => {
			useFakeTimers();
			const validateInitialValues = vi.fn().mockResolvedValueOnce( [] ).mockResolvedValue( [ ABOVE_MAXIMUM ] );
			const wrapper = editorOn( heightWithInitialValue( 4 ), validateInitialValues );
			await flushPromises();

			await wrapper.find( `${ INITIAL_VALUE_FIELD } input` ).setValue( '9' );
			await vi.runAllTimersAsync();

			expect( wrapper.find( INITIAL_VALUE_FIELD ).text() ).toContain( PROBLEM );
		} );

		it( 'comes back when an edit leaves the initial value as it was', async () => {
			useFakeTimers();
			const wrapper = editorOn( heightWithInitialValue( 9 ), vi.fn().mockResolvedValue( [ ABOVE_MAXIMUM ] ) );
			await flushPromises();

			wrapper.findComponent( NumberInput ).vm.$emit( 'clear-server-violation', { propertyName: 'Height', valuePartIndex: null } );
			await flushPromises();
			expect( wrapper.find( INITIAL_VALUE_FIELD ).text() ).not.toContain( PROBLEM );
			await vi.runAllTimersAsync();

			expect( wrapper.find( INITIAL_VALUE_FIELD ).text() ).toContain( PROBLEM );
		} );

		it( 'stays on the other values when one of several is edited', async () => {
			const tooLong = ( valuePartIndex: number ): SubjectViolation =>
				( { propertyName: 'Title', code: 'max-length', args: [ 3 ], severity: 'error', valuePartIndex } );
			const wrapper = editorOn(
				newTextProperty( { name: 'Title', multiple: true, maxLength: 3, default: newStringValue( 'First', 'Second' ) } ),
				vi.fn().mockResolvedValue( [ tooLong( 0 ), tooLong( 1 ) ] ),
			);
			await flushPromises();
			const marked = (): number => wrapper.findAll( `${ INITIAL_VALUE_FIELD } .cdx-text-input--status-error` ).length;
			expect( marked() ).toBe( 2 );

			await wrapper.find( `${ INITIAL_VALUE_FIELD } input` ).setValue( 'One' );

			expect( marked() ).toBe( 1 );
		} );

		it( 'is looked for only in the value a new Subject gets', async () => {
			const validateInitialValues = vi.fn().mockResolvedValue( [] );

			editorOn(
				newUrlProperty( { name: 'Site', multiple: false, default: newStringValue( 'https://example.org', 'not a url' ) } ),
				validateInitialValues,
			);
			await flushPromises();

			const [ schema ] = validateInitialValues.mock.calls[ 0 ] as [ Schema ];
			expect( ( [ ...schema.getPropertyDefinitions() ][ 0 ].default as StringValue ).parts ).toEqual( [ 'https://example.org' ] );
		} );

		it( 'goes with the initial value when the property gets another type', async () => {
			const wrapper = editorOn( heightWithInitialValue( 9 ), vi.fn().mockResolvedValue( [ ABOVE_MAXIMUM ] ) );
			await flushPromises();
			expect( wrapper.find( INITIAL_VALUE_FIELD ).text() ).toContain( PROBLEM );

			await changeTypeTo( wrapper, 'text' );

			expect( wrapper.find( INITIAL_VALUE_FIELD ).text() ).not.toContain( PROBLEM );
		} );

		it( 'shows on a relation property once its target Schemas are known', async () => {
			useSchemaStore().fetchAllSchemaSummaries = vi.fn().mockResolvedValue( [
				{ name: 'City', description: '', propertyCount: 1, subjectsAreDependent: false },
			] );
			const wrapper = editorOn(
				newRelationProperty( {
					name: 'Birthplace',
					targetSchemas: [ 'City' ],
					default: new RelationValue( [ newRelation( undefined, 's11111111111111' ) ] ),
				} ),
				vi.fn().mockResolvedValue( [ {
					propertyName: 'Birthplace', code: 'relation-target-schema-mismatch', args: [ 'Country' ], severity: 'error', valuePartIndex: 0,
				} ] ),
			);
			await flushPromises();

			expect( wrapper.find( INITIAL_VALUE_FIELD ).text() ).toContain( 'neowiki-field-relation-target-schema-mismatchCountry' );
		} );
	} );
} );
