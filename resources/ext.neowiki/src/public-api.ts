// The API require( 'ext.neowiki' ) offers other extensions. Export a name only when a task documented in
// docs/extending needs it. The module also returns names the build adds for its own lazy imports, which are not API.

import { defineAsyncComponent } from 'vue';
import { editorOpening } from './presentation/EditorOpening';

// Mounting a Vue app of your own on NeoWiki's services and Pinia stores.
export { NeoWikiServices } from './NeoWikiServices';
export { onUiStart } from './neowiki';

// Registering Property Types and View Types through the neowiki.registration hook.
export type { FrontendRegistrar } from './presentation/FrontendRegistrar';
export type { PropertyTypeRegistration } from './domain/PropertyTypeRegistration';
export type { ViewTypeRegistration } from './domain/ViewTypeRegistration';
export type { ValueDisplayProps } from './components/Value/ValueDisplayContract';
export type {
	ValueInputProps,
	ValueInputEmits,
	ValueInputExposes,
} from './components/Value/ValueInputContract';
export type {
	AttributesEditorProps,
	AttributesEditorEmits,
	AttributesEditorExposes,
} from './components/SchemaEditor/Property/AttributesEditorContract';
export type {
	DisplayAttributesEditorProps,
	DisplayAttributesEditorEmits,
	DisplayAttributesEditorExposes,
} from './components/DisplayAttributes/DisplayAttributesEditorContract';
export type { ViewProps } from './components/Views/ViewContract';

// Building a Property Type's components.
export { default as InfoButton } from './components/common/InfoButton.vue';
export { default as InfoButtonSpace } from './components/common/InfoButtonSpace.vue';
export { default as InfoButtonText } from './components/common/InfoButtonText.vue';
export { default as I18nSlot } from './components/common/I18nSlot.vue';
export { default as ConstraintField } from './components/SchemaEditor/Property/ConstraintField.vue';
export { useStringValueInput } from './composables/useStringValueInput';
export { useSortable } from './composables/useSortable';

// Displaying Subjects and their values.
export { useSubjectStore } from './stores/SubjectStore';
export { useSchemaStore } from './stores/SchemaStore';
export { useLayoutStore } from './stores/LayoutStore';
export { resolveDisplayProperties, type ResolvedProperty } from './domain/resolveDisplayProperties';
export { subjectDisplayName } from './presentation/subjectDisplayName';
export { schemaDisplayName } from './presentation/schemaDisplayName';
export { propertyDisplayName } from './presentation/propertyDisplayName';
export { default as Infobox } from './components/Views/Infobox.vue';

// Editing and picking Subjects. The editors load lazily, which keeps their code out of ext.neowiki.
export const SubjectEditorDialog = defineAsyncComponent(
	editorOpening.codeLoader( () => import( './components/SubjectEditor/SubjectEditorDialog.vue' ) ),
);
export const SubjectEditor = defineAsyncComponent(
	editorOpening.codeLoader( () => import( './components/SubjectEditor/SubjectEditor.vue' ) ),
);
export { default as SubjectPicker } from './components/common/SubjectPicker.vue';
export { useSubjectEditor } from './composables/useSubjectEditor';
export type { SubjectEdit, NewSubject, DependentSubjects } from './domain/SubjectEdit';
export { enteredSubjectLabel } from './domain/enteredSubjectLabel';

// Used across the tasks above.
export { ValueType, newStringValue, newNumberValue, type Value } from './domain/Value';
export { SubjectId } from './domain/SubjectId';
export type { Subject } from './domain/Subject';
export type { Schema } from './domain/Schema';
export type { PropertyDefinition } from './domain/PropertyDefinition';
export type { Layout } from './domain/Layout';
export type { SubjectViolation } from './domain/SubjectViolation';
