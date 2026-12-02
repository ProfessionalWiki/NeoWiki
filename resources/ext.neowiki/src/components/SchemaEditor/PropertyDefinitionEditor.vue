<template>
	<div class="ext-neowiki-property-editor">
		<CdxField
			class="ext-neowiki-property-editor__name"
			:status="nameError === null ? 'default' : 'error'"
			:messages="nameError === null ? {} : { error: nameError }"
		>
			<template #label>
				{{ $i18n( 'neowiki-property-editor-name' ).text() }}
				<CdxIcon
					v-if="nameLocked"
					v-tooltip="$i18n( 'neowiki-property-editor-name-locked' ).text()"
					:icon="cdxIconInfo"
					size="small"
				/>
			</template>
			<CdxTextInput
				ref="nameInput"
				v-model="nameText"
				input-type="text"
				:readonly="nameLocked"
			/>
			<template
				v-if="nameLocked"
				#description
			>
				<span class="ext-neowiki-property-editor__name-locked">
					{{ $i18n( 'neowiki-property-editor-name-locked' ).text() }}
				</span>
			</template>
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
				<CdxIcon
					v-tooltip="$i18n( 'neowiki-property-editor-description-info' ).text()"
					:icon="cdxIconInfo"
					size="small"
				/>
			</template>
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
import { CdxCheckbox, CdxField, CdxIcon, CdxSelect, CdxTextArea, CdxTextInput, type MenuItemData } from '@wikimedia/codex';
import { cdxIconInfo } from '@wikimedia/codex-icons';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { ValueInputExposes } from '@/components/Value/ValueInputContract.ts';
import type { AttributesEditorExposes } from '@/components/SchemaEditor/Property/AttributesEditorContract.ts';
import { computed, type Ref, ref, shallowRef, watch } from 'vue';
import { localTargetSchemaNames, type RelationProperty, RelationType, targetsDependentSubjects } from '@/domain/propertyTypes/Relation.ts';
import { type SchemaSummary, subjectsAreDependentIn } from '@/application/SchemaLookup.ts';
import { useSchemaStore } from '@/stores/SchemaStore.ts';
import { canonicalPropertyName, propertyNameProblemBeside } from '@/domain/propertyNameRules.ts';
import { propertyNameProblemMessage } from '@/components/SchemaEditor/propertyNameProblemMessage.ts';
import { inTypeSelectorOrder } from '@/components/SchemaEditor/typeSelectorOrder.ts';

const props = defineProps<{
	property: PropertyDefinition;
	/** The names of the Schema's other properties, which this one cannot take. */
	otherPropertyNames: string[];
	/** Keeps the name the property has. */
	nameLocked: boolean;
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

const nameInput = ref<InstanceType<typeof CdxTextInput> | null>( null );

// Selected, so that typing replaces it.
function focusName( selected: boolean ): void {
	nameInput.value?.focus();

	if ( selected ) {
		( nameInput.value?.$el as HTMLElement | undefined )?.querySelector( 'input' )?.select();
	}
}

const openedName = props.property.name.toString();

const nameText = ref( openedName );

const canonicalName = computed( (): string => canonicalPropertyName( nameText.value ) );

const nameError = computed( (): string | null => {
	// A locked name can only be a near-duplicate of another name, which the save names instead and which can change.
	if ( props.nameLocked ) {
		return null;
	}

	const name = canonicalName.value;

	if ( name === '' ) {
		return mw.message( 'neowiki-property-editor-name-required' ).text();
	}

	if ( props.otherPropertyNames.includes( name ) ) {
		return mw.message( 'neowiki-property-editor-name-taken', name ).text();
	}

	// What the user types is stored in its canonical form, so only the name the editor opened with can be spelled
	// otherwise.
	const problem = propertyNameProblemBeside( nameText.value === openedName ? openedName : name, props.otherPropertyNames );

	return problem === null ? null : propertyNameProblemMessage( problem );
} );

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
		localProperty.value = {
			...localProperty.value,
			name: new PropertyName( name )
		};
	}
} );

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
	focusName( selected: boolean ): void;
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

defineExpose<PropertyDefinitionEditorExposes>( { unparseableInputMessage, focusName } );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-property-editor {
	&__heading {
		margin: @spacing-150 0 0;
		padding: @spacing-100 0 0;
		border-top: @border-width-base @border-style-base @border-color-muted;
		font-size: @font-size-medium;
		font-weight: @font-weight-bold;
		line-height: @line-height-xx-small;
	}

	&__preview,
	&__display-attributes {
		margin-top: @spacing-100;
	}
}

/* Mouse users get it from the tooltip of the name's info icon, which screen readers cannot reach. */
.ext-neowiki-property-editor__name-locked {
	.ext-neowiki-visually-hidden();
}
</style>
