// The build's entry for ext.neowiki.editing, which content pages load once a viewer reaches for an editor. It exports
// what ext.neowiki imports from it lazily, which is no API for other extensions, and runs before any editor renders.
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { registerBuiltInInputs } from '@/presentation/builtInInputs.ts';

export { default as SubjectEditorDialog } from '@/components/SubjectEditor/SubjectEditorDialog.vue';
export { default as SubjectEditor } from '@/components/SubjectEditor/SubjectEditor.vue';
export { default as SubjectCreatorDialog } from '@/components/SubjectCreator/SubjectCreatorDialog.vue';

registerBuiltInInputs( NeoWikiExtension.getInstance().getTypeSpecificComponentRegistry() );
