import type { AsyncComponentLoader } from 'vue';
import type SchemaEditorDialog from '@/components/SchemaEditor/SchemaEditorDialog.vue';

// A module of its own, so that specs can tell when the Schema editor's code loads.
export const loadSchemaEditor: AsyncComponentLoader<typeof SchemaEditorDialog> =
	() => import( '@/components/SchemaEditor/SchemaEditorDialog.vue' );
