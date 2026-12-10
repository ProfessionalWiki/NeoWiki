<template>
	<div>
		<CdxDialog
			:open="props.open"
			class="ext-neowiki-ui ext-neowiki-layout-editor-dialog"
			:title="$i18n( 'neowiki-editing-layout', props.initialLayout.getName() ).text()"
			@update:open="onDialogUpdateOpen"
		>
			<template #header>
				<DialogHeader
					:title="$i18n( 'neowiki-editing-layout', props.initialLayout.getName() ).text()"
					:use-close-button="true"
					@close="onDialogUpdateOpen( false )"
				>
					<!-- A new tab: nothing guards a navigation away from the unsaved Layout. -->
					<template #metadata>
						<SchemaNameDisplay
							:schema-name="props.initialLayout.getSchema()"
							:display-name="shownSchemaName"
							link="new-tab"
						/>
					</template>
				</DialogHeader>
			</template>

			<LayoutEditor
				ref="layoutEditor"
				:initial-layout="initialLayout"
				@change="markChanged"
			/>

			<template #footer>
				<SummaryAction
					:help-text="$i18n( 'neowiki-edit-summary-help-text-layout' ).text()"
					:save-button-label="$i18n( 'neowiki-save-layout' ).text()"
					:save-disabled="!hasChanged || saving || saveBlocked"
					@save="handleSave"
				/>
			</template>
		</CdxDialog>

		<CloseConfirmationDialog
			:open="confirmationOpen"
			@discard="confirmClose"
			@keep-editing="cancelClose"
		/>
	</div>
</template>

<script setup lang="ts">
import LayoutEditor from '@/components/LayoutEditor/LayoutEditor.vue';
import type { LayoutEditorExposes } from '@/components/LayoutEditor/LayoutEditor.vue';
import SummaryAction from '@/components/common/SummaryAction.vue';
import CloseConfirmationDialog from '@/components/common/CloseConfirmationDialog.vue';
import { CdxDialog } from '@wikimedia/codex';
import DialogHeader from '@/components/common/DialogHeader.vue';
import SchemaNameDisplay from '@/components/common/SchemaNameDisplay.vue';
import { Layout } from '@/domain/Layout.ts';
import { computed, ref, shallowRef, watch } from 'vue';
import { useChangeDetection } from '@/composables/useChangeDetection.ts';
import { useCloseConfirmation } from '@/composables/useCloseConfirmation.ts';
import { useSaveGuard } from '@/composables/useSaveGuard.ts';
import { useSchemaStore } from '@/stores/SchemaStore.ts';
import type { SchemaSummary } from '@/application/SchemaLookup.ts';
import { schemaNamerFor } from '@/presentation/schemaDisplayName.ts';

export type LayoutSaveHandler = ( layout: Layout, comment: string ) => Promise<void>;

const props = defineProps<{
	initialLayout: Layout;
	open: boolean;
	onSave: LayoutSaveHandler;
}>();

const emit = defineEmits<{
	'update:open': [ value: boolean ];
	'saved': [ layout: Layout ];
}>();

const layoutEditor = ref<LayoutEditorExposes | null>( null );
const saveBlocked = computed( (): boolean => ( layoutEditor.value?.saveBlocker() ?? null ) !== null );
const { hasChanged, markChanged, resetChanged } = useChangeDetection();

function close(): void {
	emit( 'update:open', false );
}

const { confirmationOpen, requestClose, confirmClose, cancelClose } = useCloseConfirmation( hasChanged, close );

function onDialogUpdateOpen( value: boolean ): void {
	if ( !value ) {
		requestClose();
	}
}

watch( () => props.open, ( isOpen ) => {
	if ( isOpen ) {
		resetChanged();
	}
} );

const schemaStore = useSchemaStore();
const schemaSummaries = shallowRef<SchemaSummary[]>( [] );

const shownSchemaName = computed( (): string =>
	schemaNamerFor( schemaSummaries.value )( props.initialLayout.getSchema() ) );

// Read as the dialog opens, alongside the Layout editor inside it, so the two share one request. Until it
// answers, the badge shows the Schema's name.
watch( () => props.open, async ( isOpen ) => {
	if ( !isOpen ) {
		return;
	}

	try {
		schemaSummaries.value = await schemaStore.fetchAllSchemaSummaries();
	} catch {
		// Shown under its name.
	}
}, { immediate: true } );

const { saving, save: handleSave } = useSaveGuard( writeLayout );

async function writeLayout( summary: string ): Promise<void> {
	if ( !layoutEditor.value ) {
		return;
	}

	const layout = layoutEditor.value.getLayout();
	const layoutName = layout.getName();
	const editSummary = summary || mw.msg( 'neowiki-layout-editor-summary-default' );

	try {
		await props.onSave( layout, editSummary );
		mw.notify( mw.msg( 'neowiki-layout-editor-success', layoutName ), { type: 'success' } );
		emit( 'saved', layout );
		close();
	} catch ( error ) {
		mw.notify(
			error instanceof Error ? error.message : String( error ),
			{
				title: mw.msg( 'neowiki-layout-editor-error', layoutName ),
				type: 'error'
			}
		);
	}
}

defineExpose( { hasChanged } );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

/* A literal width, Codex's size scale stopping at 56rem: room for the settings and a View of any View Type beside them. */
.ext-neowiki-layout-editor-dialog {
	&.cdx-dialog {
		.ext-neowiki-dialog-grid-body();
		.ext-neowiki-editor-dialog-height();
		max-width: 75rem;
	}
}
</style>
