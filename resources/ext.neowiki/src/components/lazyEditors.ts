import { editorOpening } from '@/presentation/EditorOpening.ts';
import { loadSchemaEditor } from '@/components/SubjectEditor/loadSchemaEditor.ts';

// Defined here rather than in the components that host them: each definition keeps the code it loaded to itself.
export const LazySubjectEditorDialog = editorOpening.lazyComponent(
	() => import( '@/components/SubjectEditor/SubjectEditorDialog.vue' ),
);

export const LazySubjectEditor = editorOpening.lazyComponent(
	() => import( '@/components/SubjectEditor/SubjectEditor.vue' ),
);

export const LazySubjectCreatorDialog = editorOpening.lazyComponent(
	() => import( '@/components/SubjectCreator/SubjectCreatorDialog.vue' ),
);

export const LazySchemaEditorDialog = editorOpening.lazyComponent( loadSchemaEditor );

export const LazySchemaCreatorDialog = editorOpening.lazyComponent(
	() => import( '@/components/SchemaCreator/SchemaCreatorDialog.vue' ),
);
