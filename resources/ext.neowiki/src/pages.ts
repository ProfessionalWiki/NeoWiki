// The build's entry for ext.neowiki.pages: NeoWiki's own pages, such as its special pages, Schema and Layout pages and
// the Data tab, and the Schema and Layout editors they open. It exports what ext.neowiki and ext.neowiki.editing import
// from it lazily, which is no API for other extensions, and runs before any of them renders.
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { registerBuiltInAttributesEditors } from '@/presentation/builtInAttributesEditors.ts';

export { default as SchemaDisplay } from '@/components/SchemaDisplay/SchemaDisplay.vue';
export { default as LayoutDisplay } from '@/components/LayoutDisplay/LayoutDisplay.vue';
export { default as SchemasPage } from '@/components/SchemasPage/SchemasPage.vue';
export { default as SubjectsPage } from '@/components/SubjectsPage/SubjectsPage.vue';
export { default as LayoutsPage } from '@/components/LayoutsPage/LayoutsPage.vue';
export { default as MappingsPage } from '@/components/MappingsPage/MappingsPage.vue';
export { default as SubjectsManagerPage } from '@/components/SubjectsManager/SubjectsManagerPage.vue';
export { default as CreateSubjectPage } from '@/components/CreateSubjectPage/CreateSubjectPage.vue';
export { default as OverviewPage } from '@/components/OverviewPage/OverviewPage.vue';
export { default as ConfigEditor } from '@/components/ConfigEditor/ConfigEditor.vue';
export { default as SchemaEditorDialog } from '@/components/SchemaEditor/SchemaEditorDialog.vue';
export { default as SchemaCreatorDialog } from '@/components/SchemaCreator/SchemaCreatorDialog.vue';
// useSortable loads it for the lists these pages and editors sort.
export { default as Sortable } from 'sortablejs';

registerBuiltInAttributesEditors( NeoWikiExtension.getInstance().getTypeSpecificComponentRegistry() );
