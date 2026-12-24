// Relative imports, as in public-api.ts, which exports from here: a TypeScript extension that maps only 'ext.neowiki'
// to that file does not resolve '@/', and the editors would lose their types there.
import { editorOpening } from '../presentation/EditorOpening';
import { loadSchemaEditor } from './SubjectEditor/loadSchemaEditor';

export const LazySubjectEditorDialog = editorOpening.lazyComponent(
	() => import( './SubjectEditor/SubjectEditorDialog.vue' ),
);

export const LazySubjectEditor = editorOpening.lazyComponent(
	() => import( './SubjectEditor/SubjectEditor.vue' ),
);

export const LazySubjectCreatorDialog = editorOpening.lazyComponent(
	() => import( './SubjectCreator/SubjectCreatorDialog.vue' ),
);

export const LazySchemaEditorDialog = editorOpening.lazyComponent( loadSchemaEditor );

export const LazySchemaCreatorDialog = editorOpening.lazyComponent(
	() => import( './SchemaCreator/SchemaCreatorDialog.vue' ),
);
