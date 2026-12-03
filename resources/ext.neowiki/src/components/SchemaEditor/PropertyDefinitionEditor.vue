<template>
	<div
		ref="root"
		class="ext-neowiki-property-editor"
	>
		<div
			v-if="savedName !== null"
			class="ext-neowiki-property-editor__header"
		>
			<h3 class="ext-neowiki-property-editor__name-heading">
				{{ localProperty.name.toString() }}
			</h3>
			<!-- Holds its room while not offered, so that the fields below stay put when the offer comes. -->
			<CdxButton
				class="ext-neowiki-property-editor__rename"
				weight="quiet"
				:style="renaming?.offered.value ? undefined : { visibility: 'hidden' }"
				:aria-label="$i18n( 'neowiki-property-editor-rename-label' ).text()"
				@click="rename( savedName )"
			>
				{{ $i18n( 'neowiki-property-editor-rename' ).text() }}
			</CdxButton>
		</div>
		<CdxField
			v-else
			class="ext-neowiki-property-editor__name"
			:status="nameError === null ? 'default' : 'error'"
			:messages="nameError === null ? {} : { error: nameError }"
		>
			<template #label>
				{{ $i18n( 'neowiki-property-editor-name' ).text() }}
			</template>
			<CdxTextInput
				ref="nameInput"
				v-model="nameText"
				input-type="text"
			/>
		</CdxField>

		<LabelsInput
			ref="labelsInput"
			v-model:labels="localProperty.labels"
			:label="$i18n( 'neowiki-property-editor-labels' ).text()"
			:description="$i18n( 'neowiki-property-editor-labels-description' ).text()"
		/>

		<CdxField :optional="true">
			<template #label>
				{{ $i18n( 'neowiki-property-editor-description' ).text() }}
				<InfoButtonSpace />
			</template>
			<template #description>
				<InfoButtonText :text="$i18n( 'neowiki-property-editor-description-info' ).text()" />
			</template>
			<InfoButton
				:field-label="$i18n( 'neowiki-property-editor-description' ).text()"
				:text="$i18n( 'neowiki-property-editor-description-info' ).text()"
			/>
			<CdxTextArea
				v-model="localProperty.description"
				rows="3"
			/>
		</CdxField>

		<CdxField>
			<template #label>
				{{ $i18n( 'neowiki-property-editor-type' ).text() }}
			</template>
			<CdxSelect
				:selected="localProperty.type"
				:menu-items="typeOptions"
				@update:selected="changePropertyType"
			/>
		</CdxField>

		<h3 class="ext-neowiki-property-editor__heading">
			{{ $i18n( 'neowiki-property-editor-values-heading' ).text() }}
		</h3>

		<CdxField
			class="ext-neowiki-property-editor__required ext-neowiki-severity-row"
			:hide-label="true"
		>
			<CdxCheckbox
				:model-value="localProperty.required"
				@update:model-value="updateRequired"
			>
				{{ $i18n( 'neowiki-property-editor-required' ).text() }}
			</CdxCheckbox>
			<SeverityInput
				v-if="localProperty.required"
				:constraint="$i18n( 'neowiki-property-editor-required' ).text()"
				:model-value="localProperty.constraintSeverities?.required"
				@update:model-value="updateRequiredSeverity"
			/>
		</CdxField>

		<component
			:is="componentRegistry.getAttributesEditor( localProperty.type )"
			ref="attributesEditor"
			:property="localProperty"
			@update:property="updatePropertyAttributes"
		/>

		<component
			:is="componentRegistry.getValueEditingComponent( localProperty.type )"
			v-if="takesInitialValue"
			ref="defaultValueInput"
			v-model="localProperty.default"
			class="property-definition-editor__default"
			:label="$i18n( 'neowiki-property-editor-initial-value' ).text()"
			:property="{ ...localProperty, description: '', required: false }"
		/>

		<template v-if="displayAttributesEditorComponent !== undefined">
			<h3 class="ext-neowiki-property-editor__heading">
				{{ $i18n( 'neowiki-property-editor-display-heading' ).text() }}
			</h3>
			<ValuePreview
				class="ext-neowiki-property-editor__preview"
				:property="localProperty"
			/>
			<div class="ext-neowiki-property-editor__display-attributes">
				<component
					:is="displayAttributesEditorComponent"
					ref="displayAttributesEditor"
					:property="displayAttributesFallback"
					:display-attributes="ownDisplayAttributes"
					:for-schema="true"
					@update:display-attributes="updatePropertyAttributes"
				/>
			</div>
		</template>
	</div>
</template>

<script setup lang="ts">
import { PropertyDefinition, PropertyName, withConstraintSeverity, withoutSeveritiesOfClearedConstraints } from '@/domain/PropertyDefinition.ts';
import { activeConstraints, withInitialSeverities } from '@/domain/initialConstraintSeverity.ts';
import type { Severity } from '@/domain/Severity.ts';
import SeverityInput from '@/components/SchemaEditor/Property/SeverityInput.vue';
import LabelsInput, { type LabelsInputExposes } from '@/components/SchemaEditor/LabelsInput.vue';
import ValuePreview from '@/components/SchemaEditor/ValuePreview.vue';
import { displayAttributesOf, withoutDisplayAttributes } from '@/components/SchemaEditor/displayAttributeEditing.ts';
import type { DisplayAttributesEditorExposes } from '@/components/DisplayAttributes/DisplayAttributesEditorContract.ts';
import { CdxButton, CdxCheckbox, CdxField, CdxSelect, CdxTextArea, CdxTextInput, type MenuItemData } from '@wikimedia/codex';
import InfoButton from '@/components/common/InfoButton.vue';
import InfoButtonSpace from '@/components/common/InfoButtonSpace.vue';
import InfoButtonText from '@/components/common/InfoButtonText.vue';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { ValueInputExposes } from '@/components/Value/ValueInputContract.ts';
import type { AttributesEditorExposes } from '@/components/SchemaEditor/Property/AttributesEditorContract.ts';
import { computed, inject, type Ref, ref, shallowRef, watch } from 'vue';
import { localTargetSchemaNames, type RelationProperty, RelationType, targetsDependentSubjects } from '@/domain/propertyTypes/Relation.ts';
import { type SchemaSummary, subjectsAreDependentIn } from '@/application/SchemaLookup.ts';
import { useSchemaStore } from '@/stores/SchemaStore.ts';
import { canonicalPropertyName } from '@/domain/propertyNameRules.ts';
import { typedPropertyNameError } from '@/components/SchemaEditor/typedPropertyNameError.ts';
import { PropertyRenamingKey } from '@/components/SchemaEditor/PropertyRenaming.ts';
import { inTypeSelectorOrder } from '@/components/SchemaEditor/typeSelectorOrder.ts';
import { focusFirstValueControl } from '@/components/common/valueControlFocus.ts';

const props = defineProps<{
	property: PropertyDefinition;
	/** The names of the Schema's other properties, which this one cannot take. */
	otherPropertyNames: string[];
	/**
	 * The name the Schema was saved with, for a property it was saved with under a name the wiki accepts: such a name
	 * is shown rather than typed, and changes only by renaming. Null for a property added since, or one whose name the
	 * wiki refuses.
	 */
	savedName: string | null;
}>();

const emit = defineEmits<{
	'update:property-definition': [ PropertyDefinition ];
}>();

const localProperty = ref( { ...props.property } ) as Ref<PropertyDefinition>;

watch(
	localProperty,
	( newValue ) => {
		emit( 'update:property-definition', newValue );
	},
	{ deep: true }
);

const root = ref<HTMLElement | null>( null );
const nameInput = ref<InstanceType<typeof CdxTextInput> | null>( null );

// The name while it is a field, selected on request so that typing replaces it; else the first field after it.
function focusFirstField( nameSelected: boolean ): void {
	focusFirstValueControl( root.value! );

	if ( nameSelected ) {
		( nameInput.value?.$el as HTMLElement | undefined )?.querySelector( 'input' )?.select();
	}
}

const openedName = props.property.name.toString();

const nameText = ref( openedName );

const canonicalName = computed( (): string => canonicalPropertyName( nameText.value ) );

const nameError = computed( (): string | null =>
	typedPropertyNameError( nameText.value, openedName, props.otherPropertyNames ) );

// Typing the opened name back restores it as it is, even a name the wiki refuses: the save then says why, rather than
// storing a name typed on the way.
const typedName = computed( (): string | null => {
	if ( nameText.value === openedName ) {
		return openedName;
	}

	return nameError.value === null ? canonicalName.value : null;
} );

// Renames on a change of typedName rather than on input, so that a name typed while another
// property had it is taken once that property is deleted.
watch( typedName, ( name ) => {
	if ( name !== null ) {
		renameTo( name );
	}
} );

function renameTo( name: string ): void {
	localProperty.value = {
		...localProperty.value,
		name: new PropertyName( name )
	};
}

const renaming = inject( PropertyRenamingKey, undefined );

async function rename( savedName: string ): Promise<void> {
	const name = await renaming?.rename( {
		savedName,
		currentName: localProperty.value.name.toString(),
		otherPropertyNames: props.otherPropertyNames
	} ) ?? null;

	if ( name !== null ) {
		renameTo( name );
	}
}

function updateRequired( required: boolean ): void {
	updatePropertyAttributes( { required } );
}

function updateRequiredSeverity( severity: Severity ): void {
	updatePropertyAttributes( withConstraintSeverity( localProperty.value, 'required', severity ) );
}

const initialSeverity = NeoWikiExtension.getInstance().getInitialConstraintSeverity();

// Every Constraint change from this editor and the type-specific attributes editors funnels
// through here, so this is where a cleared Constraint loses its severity and a Constraint the
// change sets gets the wiki's initial one.
function updatePropertyAttributes<T extends PropertyDefinition>( attributes: Partial<T> ): void {
	const updated = {
		...localProperty.value,
		...attributes
	} as PropertyDefinition;

	localProperty.value = withInitialSeverities(
		{ ...updated, ...withoutSeveritiesOfClearedConstraints( updated, attributes ) },
		activeConstraints( localProperty.value ),
		initialSeverity
	);
}

const propertyTypeRegistry = NeoWikiServices.getPropertyTypeRegistry();

// Rebuild the property when the type changes so its type-specific fields are
// initialized (e.g. a Select gets an empty options list). Otherwise the editors
// for the new type would receive a property missing the fields they expect.
// The type-specific Constraints go, and their severities with them; required is
// shared by every type, so it keeps its severity along with its value. The
// Constraints active as the new type starts are new to the property.
function changePropertyType( type: string ): void {
	if ( type === localProperty.value.type ) {
		return;
	}

	const requiredSeverity = localProperty.value.constraintSeverities?.required;

	localProperty.value = withInitialSeverities(
		propertyTypeRegistry.getType( type ).createPropertyDefinition(
			{
				name: localProperty.value.name,
				type: type,
				description: localProperty.value.description,
				labels: localProperty.value.labels,
				required: localProperty.value.required,
				default: undefined,
				...( requiredSeverity === undefined ? {} : { constraintSeverities: { required: requiredSeverity } } )
			} as PropertyDefinition
		),
		localProperty.value.required ? [ 'required' ] : [],
		initialSeverity
	);
}

const componentRegistry = NeoWikiServices.getComponentRegistry();

const displayAttributesEditorComponent = computed( () => componentRegistry.getDisplayAttributesEditor( localProperty.value.type ) );

const displayAttributeNames = computed( (): string[] => propertyTypeRegistry.getType( localProperty.value.type ).getDisplayAttributeNames() );

const displayAttributesFallback = computed( (): PropertyDefinition => withoutDisplayAttributes( localProperty.value, displayAttributeNames.value ) );

const ownDisplayAttributes = computed( () => displayAttributesOf( localProperty.value, displayAttributeNames.value ) );

// An unregistered type (e.g. owned by a disabled or failed extension) is never
// offered for selection, but when it is the property's current type it is shown
// as a disabled entry so the select does not render empty.
const typeOptions = computed( (): MenuItemData[] => {
	const options: MenuItemData[] = inTypeSelectorOrder( componentRegistry.getLabelsAndIcons() ).map( ( { value, label, icon } ) => ( {
		value: value,
		label: mw.message( label ).text(),
		icon: icon
	} ) );

	const currentType = localProperty.value.type;
	if ( !options.some( ( option ) => option.value === currentType ) ) {
		options.unshift( {
			value: currentType,
			label: mw.message( componentRegistry.getLabel( currentType ) ).text(),
			icon: componentRegistry.getIcon( currentType ),
			disabled: true
		} );
	}

	return options;
} );

const schemaStore = useSchemaStore();
const schemaSummaries = shallowRef<readonly SchemaSummary[] | null>( null );

const targetSchemaNames = computed( (): string[] => localProperty.value.type === RelationType.typeName ?
	localTargetSchemaNames( localProperty.value as RelationProperty ) :
	[] );

// Read again for a target the summaries do not know, such as a Schema created from the target field.
watch( () => targetSchemaNames.value.join( '|' ), async () => {
	const knownNames = schemaSummaries.value?.map( ( summary ) => summary.name ) ?? [];

	if ( targetSchemaNames.value.every( ( name ) => knownNames.includes( name ) ) ) {
		return;
	}

	try {
		schemaSummaries.value = await schemaStore.fetchAllSchemaSummaries();
	} catch ( error ) {
		console.error( 'Failed to load the schemas the property targets:', error );
		schemaSummaries.value = [];
	}
}, { immediate: true } );

// A Relation to a Dependent Subject can only come from its Host Subject, so no initial value can point at one. Until
// the target Schemas are known, a relation property offers none either, rather than offering one it then withdraws.
const takesInitialValue = computed( (): boolean => targetSchemaNames.value.length === 0 || (
	schemaSummaries.value !== null &&
	targetsDependentSubjects( targetSchemaNames.value, subjectsAreDependentIn( schemaSummaries.value ) ) !== true
) );

const labelsInput = ref<LabelsInputExposes | null>( null );
const attributesEditor = ref<AttributesEditorExposes | null>( null );
const displayAttributesEditor = ref<DisplayAttributesEditorExposes | null>( null );
const defaultValueInput = ref<ValueInputExposes | null>( null );

export interface PropertyDefinitionEditorExposes {
	unparseableInputMessage(): string | null;
	focusFirstField( nameSelected: boolean ): void;
}

/**
 * The message a field is showing because the definition cannot take its text, or
 * null. Callers hold the save, and stay on the property, rather than persist what
 * the user cannot see.
 */
function unparseableInputMessage(): string | null {
	// Not for the name the editor opened with, even one the wiki refuses: the save refuses that.
	return ( nameText.value === openedName ? null : nameError.value ) ??
		labelsInput.value?.unparseableInputMessage() ??
		attributesEditor.value?.unparseableInputMessage?.() ??
		defaultValueInput.value?.unparseableInputMessage?.() ??
		displayAttributesEditor.value?.unparseableInputMessage?.() ??
		null;
}

defineExpose<PropertyDefinitionEditorExposes>( { unparseableInputMessage, focusFirstField } );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-property-editor {
	/* The button comes right after the name, which wraps beside it when long. */
	&__header {
		display: flex;
		align-items: baseline;
		gap: @spacing-50;
	}

	/* As the heading of the Subject label row's pane. */
	&__name-heading {
		min-width: 0;
		margin: 0;
		padding-block: 0;
		font-size: @font-size-medium;
		overflow-wrap: anywhere;
	}

	&__rename {
		flex: none;
	}

	&__heading {
		margin: @spacing-250 0 0;
		padding: 0;
		font-size: @font-size-medium;
		font-weight: @font-weight-bold;
		line-height: @line-height-xx-small;
	}

	&__preview,
	&__display-attributes {
		margin-top: @spacing-100;
	}
}
</style>
