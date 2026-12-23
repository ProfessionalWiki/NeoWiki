// The build's entry for ext.neowiki.editing: the Subject editor and creator. It runs before either renders; its exports
// are no API for other extensions.
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { registerBuiltInInputs } from '@/presentation/builtInInputs.ts';

export { default as SubjectEditorDialog } from '@/components/SubjectEditor/SubjectEditorDialog.vue';
export { default as SubjectEditor } from '@/components/SubjectEditor/SubjectEditor.vue';
export { default as SubjectCreatorDialog } from '@/components/SubjectCreator/SubjectCreatorDialog.vue';

registerBuiltInInputs( NeoWikiExtension.getInstance().getTypeSpecificComponentRegistry() );
