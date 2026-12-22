<template>
	<div v-if="permissionKnown">
		<CdxButton
			action="progressive"
			weight="primary"
			:data-mw-neowiki-editing-control="mayCreate ? '' : undefined"
			@click="openDialog"
		>
			<CdxIcon :icon="cdxIconAdd" />
			{{ buttonLabel }}
		</CdxButton>

		<template v-if="mayCreate">
			<LazySubjectCreatorDialog
				v-if="creatorOpenedOnce"
				v-model:open="creatorOpen"
				:host-page="hostPage"
				:initial-schema-name="schemaName"
				:initial-page="initialPage"
			/>
		</template>

		<CdxDialog
			v-else
			v-model:open="denialOpen"
			class="ext-neowiki-ui"
			:title="$i18n( 'permissionserrors' ).text()"
			:default-action="closeAction"
			@default="denialOpen = false"
		>
			<template #header>
				<DialogHeader
					:title="$i18n( 'permissionserrors' ).text()"
					@close="denialOpen = false"
				/>
			</template>

			{{ denialReason }}
		</CdxDialog>
	</div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref } from 'vue';
import { CdxButton, CdxDialog, CdxIcon } from '@wikimedia/codex';
import DialogHeader from '@/components/common/DialogHeader.vue';
import type { DialogAction } from '@wikimedia/codex';
import { cdxIconAdd } from '@wikimedia/codex-icons';
import type { InitialPage } from '@/components/SubjectCreator/InitialPage.ts';
import type { SubjectCreatorButtonProps } from '@/components/SubjectCreator/subjectCreatorButtonProps.ts';
import { useSubjectPermissions } from '@/composables/useSubjectPermissions.ts';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { schemaDisplayName } from '@/presentation/schemaDisplayName.ts';
import { editorOpening } from '@/presentation/EditorOpening.ts';
import { useOpenedOnce } from '@/composables/useOpenedOnce.ts';

const props = defineProps<SubjectCreatorButtonProps>();

const LazySubjectCreatorDialog = defineAsyncComponent(
	editorOpening.codeLoader( () => import( '@/components/SubjectCreator/SubjectCreatorDialog.vue' ) )
);

const creatorOpen = ref( false );
const creatorOpenedOnce = useOpenedOnce( () => creatorOpen.value );
const denialOpen = ref( false );
const permissionKnown = ref( false );

// Storing on a page that exists needs the right to edit it; a new page also needs the right to create
// it. That decides which dialog the button opens; the button itself shows either way.
const {
	canCreateMainSubject,
	canCreateSubjectPage,
	checkPermissions,
	checkCreateSubjectPagePermission
} = useSubjectPermissions();

const existingPageId = computed( (): number | null => existingPageIdOf( props.initialPage ) );

const mayCreate = computed( (): boolean =>
	existingPageId.value === null ? canCreateSubjectPage.value : canCreateMainSubject.value
);

/**
 * The page a fixed target stores the Subject on, when that page exists. Null where the Subject may go on a new page.
 */
function existingPageIdOf( initialPage: InitialPage ): number | null {
	if ( !initialPage.fixed ) {
		return null;
	}

	if ( initialPage.choice === 'thisPage' ) {
		return Number( mw.config.get( 'wgArticleId' ) );
	}

	return initialPage.page?.pageId ?? null;
}

const shownSchemaName = ref( props.schemaName );
const schemaRepository = NeoWikiServices.getSchemaRepository();

async function readSchema( schemaName: string ): Promise<void> {
	try {
		shownSchemaName.value = schemaDisplayName( await schemaRepository.getSchema( schemaName ) );
	} catch {
		// Shown under its name.
	}
}

onMounted( async (): Promise<void> => {
	// Not awaited: the button shows under the name and changes to the label once the Schema arrives,
	// so that wikis without Schema labels do not wait for the read.
	if ( props.schemaName !== undefined && props.text === undefined ) {
		readSchema( props.schemaName );
	}

	if ( existingPageId.value === null ) {
		await checkCreateSubjectPagePermission();
	} else {
		await checkPermissions( existingPageId.value );
	}

	permissionKnown.value = true;
} );

const closeAction: DialogAction = { label: mw.msg( 'cdx-dialog-close-button-label' ) };

const denialReason = computed( (): string => {
	const reason = mw.config.get( 'wgNeoWikiCreateSubjectPageDeniedReason' );

	return typeof reason === 'string' ? reason : mw.msg( 'neowiki-create-subject-denied' );
} );

function openDialog(): void {
	if ( mayCreate.value ) {
		editorOpening.open( () => {
			creatorOpen.value = true;
		} );
	} else {
		denialOpen.value = true;
	}
}

const buttonLabel = computed( (): string => {
	if ( props.text !== undefined ) {
		return props.text;
	}

	if ( props.schemaName === undefined ) {
		return mw.msg( 'neowiki-create-subject-default-label' );
	}

	return mw.msg( 'neowiki-schema-create-subject', shownSchemaName.value );
} );
</script>
