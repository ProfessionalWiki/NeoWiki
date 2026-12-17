<template>
	<div class="ext-neowiki-subjects-manager">
		<div class="ext-neowiki-subjects-manager__controls">
			<span
				v-if="!loading && subjects.length > 0"
				class="ext-neowiki-subjects-manager__count"
			>
				{{ $i18n( 'neowiki-managesubjects-count', subjects.length ).text() }}
			</span>
			<span v-else class="ext-neowiki-subjects-manager__count" />
			<div class="ext-neowiki-subjects-manager__controls-actions">
				<DataExportButtons
					v-if="!loading && subjects.length > 0"
					:json-label="$i18n( 'neowiki-managesubjects-export-all-json' ).text()"
					:rdf-label="$i18n( 'neowiki-managesubjects-export-all-rdf' ).text()"
					:projections="rdfProjections"
					v-bind="exportUrls"
				/>
				<CdxButton
					v-if="canCreate && !isCompletelyEmpty"
					weight="primary"
					action="progressive"
					@click="onAddClicked"
				>
					<CdxIcon :icon="cdxIconAdd" />
					{{ $i18n( 'neowiki-managesubjects-add-button' ).text() }}
				</CdxButton>
			</div>
		</div>

		<p
			v-if="loading"
			class="ext-neowiki-subjects-manager__loading"
		>
			…
		</p>

		<div
			v-else-if="isCompletelyEmpty"
			class="ext-neowiki-subjects-manager__empty-state"
		>
			<div class="ext-neowiki-subjects-manager__empty-state-text">
				<div class="ext-neowiki-subjects-manager__empty-state-title">
					{{ $i18n( 'neowiki-managesubjects-empty-title' ).text() }}
				</div>
				<div class="ext-neowiki-subjects-manager__empty-state-description">
					{{ $i18n( 'neowiki-managesubjects-empty-description' ).text() }}
				</div>
			</div>
			<CdxButton
				v-if="canCreate"
				weight="primary"
				action="progressive"
				@click="onAddClicked"
			>
				<CdxIcon :icon="cdxIconAdd" />
				{{ $i18n( 'neowiki-managesubjects-add-button' ).text() }}
			</CdxButton>
		</div>

		<template v-else>
			<ul
				ref="mainSlotRef"
				class="ext-neowiki-subjects-manager__main-slot"
			>
				<SubjectRow
					v-if="mainSubject !== null"
					:subject="mainSubject as Subject"
					emphasized
					main-subject-control="demote"
					:expanded="expandedIds.has( mainSubject.getId().text )"
					:highlighted="highlightedId === mainSubject.getId().text"
					:focused="focusedId === mainSubject.getId().text"
					:can-edit="canEdit"
					:can-delete="canDelete"
					:can-move="canMove"
					:show-drag-handle="canEdit"
					:subject-page-url="subjectPageUrl( mainSubject.getId().text )"
					@toggle="toggleExpanded"
					@edit="editSubject"
					@demote="demoteFromMain"
					@move="openMoveDialog"
					@delete="confirmDelete"
					@copy-link="copySubjectLink"
				/>

				<li
					v-else
					class="ext-neowiki-subjects-manager__empty-state"
				>
					<div class="ext-neowiki-subjects-manager__empty-state-text">
						<CdxIcon
							class="ext-neowiki-subjects-manager__empty-state-icon"
							:icon="cdxIconPushPin"
						/>
						<div class="ext-neowiki-subjects-manager__empty-state-title">
							{{ $i18n( 'neowiki-managesubjects-no-main-title' ).text() }}
						</div>
						<div class="ext-neowiki-subjects-manager__empty-state-description">
							{{ $i18n( 'neowiki-managesubjects-no-main-description' ).text() }}
						</div>
					</div>
				</li>
			</ul>

			<h2
				v-if="hasOtherSubjects || canEdit"
				class="ext-neowiki-subjects-manager__section-heading"
			>
				{{ $i18n( 'neowiki-managesubjects-other-subjects-heading' ).text() }}
			</h2>

			<ul
				ref="otherListRef"
				class="ext-neowiki-subjects-manager__list"
				:class="{ 'ext-neowiki-subjects-manager__list--empty': !hasOtherSubjects && canEdit }"
			>
				<SubjectRow
					v-for="( subject, index ) in otherSubjects"
					:key="subject.getId().text"
					:subject="subject"
					:main-subject-control="isDependent( subject ) ? 'none' : 'promote'"
					:expanded="expandedIds.has( subject.getId().text )"
					:highlighted="highlightedId === subject.getId().text"
					:focused="focusedId === subject.getId().text"
					:can-edit="canEdit"
					:can-delete="canDelete"
					:can-move="canMove && !isDependent( subject )"
					:reorder-place="reorderPlaces[ index ]"
					:show-drag-handle="canEdit && !isDependent( subject )"
					:subject-page-url="subjectPageUrl( subject.getId().text )"
					@toggle="toggleExpanded"
					@edit="editSubject"
					@promote="promoteToMain"
					@reorder="( _subject: Subject, to: number ) => reorderOthers( index, to )"
					@move="openMoveDialog"
					@delete="confirmDelete"
					@copy-link="copySubjectLink"
				/>
			</ul>

			<CdxButton
				v-if="canCreate"
				class="ext-neowiki-subjects-manager__add-more"
				weight="quiet"
				size="large"
				@click="onAddClicked"
			>
				<CdxIcon :icon="cdxIconAdd" />
				{{ $i18n( 'neowiki-managesubjects-add-button' ).text() }}
			</CdxButton>
		</template>

		<SubjectCreatorDialog
			v-if="canCreate"
			v-model:open="subjectStore.subjectCreatorOpen"
			:host-page="{ hasMainSubject }"
			:relation-target="subjectStore.subjectCreatorTarget"
		/>

		<SubjectEditorDialog
			v-if="editingSubject !== null && editingSchema !== null"
			v-model:open="editorOpen"
			:subject="editingSubject as Subject"
			:schema="editingSchema as Schema"
			:on-save="handleEditSave"
			:on-create="handleEditCreate"
			:on-save-schema="handleSchemaSave"
		/>

		<MoveSubjectDialog
			v-if="movingSubject !== null"
			v-model:open="moveDialogOpen"
			:subject-id="movingSubject.getId().text"
			:subject-name="movingSubjectName"
			:current-page-id="pageId"
			:current-page-title="currentPageTitle"
			:subject-is-main-subject="isMainSubject( movingSubject as Subject )"
			@moved="onSubjectMoved"
		/>

		<SubjectDeleteDialog
			v-model:open="deleteConfirmOpen"
			:subject="deletingSubject"
			@confirm="executeDelete"
		/>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, ref, shallowRef, nextTick } from 'vue';
import { CdxButton, CdxIcon } from '@wikimedia/codex';
import {
	cdxIconAdd,
	cdxIconPushPin
} from '@wikimedia/codex-icons';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { useSubjectStore } from '@/stores/SubjectStore.ts';
import type { DependentSubjects, NewSubject, SubjectEdit } from '@/domain/SubjectEdit.ts';
import { useSchemaStore } from '@/stores/SchemaStore.ts';
import { useSubjectPermissions } from '@/composables/useSubjectPermissions.ts';
import { useSubjectDrag } from '@/composables/useSubjectDrag.ts';
import { withItemMoved } from '@/components/common/reordering.ts';
import { subjectRowDomId, subjectIdFromHash } from '@/presentation/subjectRowAnchor.ts';
import { subjectDisplayName } from '@/presentation/subjectDisplayName.ts';
import { subjectPageUrl } from '@/presentation/subjectPageUrl.ts';
import { isSubjectFirst } from '@/wikiMode.ts';
import { subjectRowUrl } from '@/presentation/subjectRowUrl.ts';
import { pageDeleteFormUrl } from '@/presentation/subjectDeletion.ts';
import { copyToClipboard } from '@/presentation/copyToClipboard.ts';
import { PageIdentifiers } from '@/domain/PageIdentifiers.ts';
import { Subject } from '@/domain/Subject';
import { Schema } from '@/domain/Schema';
import { SubjectId } from '@/domain/SubjectId';
import SubjectCreatorDialog from '@/components/SubjectCreator/SubjectCreatorDialog.vue';
import SubjectEditorDialog from '@/components/SubjectEditor/SubjectEditorDialog.vue';
import { useSubjectEditor } from '@/composables/useSubjectEditor.ts';
import { RelationTargetCreationKey } from '@/components/Value/ValueDisplayContract.ts';
import { isDependentSubject } from '@/domain/dependentSubjects.ts';
import MoveSubjectDialog from '@/components/SubjectsManager/MoveSubjectDialog.vue';
import SubjectDeleteDialog from '@/components/SubjectsManager/SubjectDeleteDialog.vue';
import SubjectRow from '@/components/SubjectsManager/SubjectRow.vue';
import DataExportButtons from '@/components/SubjectsManager/DataExportButtons.vue';
import { pageExportUrls, rdfProjectionsFor } from '@/presentation/DataExportMenu.ts';
import { editorOpening } from '@/presentation/EditorOpening.ts';

const pageId = Number( mw.config.get( 'wgNeoWikiManageSubjectsPageId' ) );
const exportUrls = pageExportUrls( pageId );

const subjectStore = useSubjectStore();
const schemaStore = useSchemaStore();
const subjectRepo = NeoWikiServices.getSubjectRepository();
const schemaRepo = NeoWikiServices.getSchemaRepository();
const {
	canCreateMainSubject,
	canCreateOtherSubject,
	canEditSubject,
	canDeleteSubject,
	checkPermissions
} = useSubjectPermissions();

const loading = ref( true );
const expandedIds = ref<Set<string>>( new Set() );
const highlightedId = ref<string | null>( null );
const focusedId = ref<string | null>( null );
const mainSlotRef = ref<HTMLElement | null>( null );
const otherListRef = ref<HTMLElement | null>( null );
let focusTimeoutId: ReturnType<typeof setTimeout> | null = null;

function focusSubject( id: string ): void {
	focusedId.value = id;
	if ( focusTimeoutId !== null ) {
		clearTimeout( focusTimeoutId );
	}
	focusTimeoutId = setTimeout( () => {
		focusedId.value = null;
		focusTimeoutId = null;
	}, 2000 );

	nextTick().then( () => {
		document.getElementById( subjectRowDomId( id ) )
			?.scrollIntoView( { behavior: scrollBehavior(), block: 'nearest' } );
	} ).catch( ( err ) => {
		console.error( 'Failed to scroll to subject row:', err );
	} );
}

function scrollBehavior(): 'auto' | 'smooth' {
	return window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches ? 'auto' : 'smooth';
}

const { editingSubject, editingSchema, editorOpen, openEditor } = useSubjectEditor( subjectRepo, schemaRepo );

// The rows emit the Subject they render; the opener reads its own copy and needs only the id.
function editSubject( edited: Subject ): void {
	openEditor( edited.getId() );
}

const deleteConfirmOpen = ref( false );
const deletingSubject = shallowRef<Subject | null>( null );

const moveDialogOpen = ref( false );
const movingSubject = shallowRef<Subject | null>( null );

// The page the Data tab is showing, named for the warning a move of the Main Subject carries.
const currentPageTitle = String( mw.config.get( 'wgPageName' ) ?? '' ).replace( /_/g, ' ' );

// Read subjects through the reactive store so the session's own writes flow into the list.
const subjects = computed<Subject[]>( () =>
	subjectStore.pageSubjects?.getSubjects()
		.map( ( s ) => subjectStore.getSubject( s.getId() ) ) ?? []
);

const rdfProjections = computed( () => rdfProjectionsFor(
	subjects.value.map( ( subject ) => subject.getSchemaName() )
) );

const canCreate = computed( () => canCreateMainSubject.value || canCreateOtherSubject.value );
const canEdit = computed( () => canEditSubject.value );

provide( RelationTargetCreationKey, canCreate );

// A subject-first wiki gives every Subject a page of its own, so moving one between pages would
// advertise a page model the wiki denies (ADR 33).
const canMove = computed( () => canEdit.value && !isSubjectFirst() );
const canDelete = computed( () => canDeleteSubject.value );

const mainSubject = computed<Subject | null>( () => {
	const mainId = subjectStore.pageSubjects?.getMainSubjectId();
	if ( !mainId ) {
		return null;
	}
	return subjects.value.find( ( s ) => s.getId().text === mainId.text ) ?? null;
} );

const otherSubjects = computed<Subject[]>( () => {
	const mainId = subjectStore.pageSubjects?.getMainSubjectId();
	if ( !mainId ) {
		return subjects.value;
	}
	return subjects.value.filter( ( s ) => s.getId().text !== mainId.text );
} );

const hasMainSubject = computed( () => mainSubject.value !== null );
const hasOtherSubjects = computed( () => otherSubjects.value.length > 0 );

// Built once per change to the list, so that the page re-rendering hands each row the same object. The only
// other Subject has no place to move to, so its row keeps the handle that drags it to the Main Subject's.
const reorderPlaces = computed( () => otherSubjects.value.map(
	( subject, index ) => canEdit.value && !isDependent( subject ) && otherSubjects.value.length > 1 ?
		{ position: index, count: otherSubjects.value.length } :
		null
) );
const isCompletelyEmpty = computed( () => !hasMainSubject.value && !hasOtherSubjects.value );

const movingSubjectName = computed( () => movingSubject.value === null ? '' : subjectDisplayName( movingSubject.value ) );

function toggleExpanded( subject: Subject ): void {
	const id = subject.getId().text;
	// The arrival highlight is a one-time "you landed here" cue from a deep link. The first manual
	// expand/collapse is the user taking over, so dismiss it: otherwise it would linger on the
	// originally linked row while the address-bar fragment (rewritten below) moves to a different one,
	// leaving the visible highlight and a copied URL disagreeing. Mirrors focusedId, likewise transient.
	highlightedId.value = null;
	const next = new Set( expandedIds.value );
	if ( next.has( id ) ) {
		next.delete( id );
	} else {
		next.add( id );
		// Make the address bar a shareable deep link to the row the user just opened. The fragment is the
		// bare Subject id (like Wikibase's `#P123`); replaceState (not a location.hash assignment) adds no
		// history entry and fires no hashchange, so it does not re-trigger applyHash. Collapsing
		// deliberately leaves the fragment in place.
		history.replaceState( null, '', '#' + id );
	}
	expandedIds.value = next;
}

function onAddClicked(): void {
	editorOpening.open( () => subjectStore.openSubjectCreator() );
}

function copySubjectLink( subject: Subject ): Promise<void> {
	// Build the deep link from the live address bar rather than mw.util.getUrl, so it inherits the
	// wiki's URL style (short URLs, action paths, query strings) as-served. The fragment is the bare
	// Subject id — the same anchor the deep-link mount handler resolves to this row.
	const url = new URL( location.href );
	url.hash = subject.getId().text;

	return copyToClipboard(
		url.toString(),
		mw.msg( 'neowiki-managesubjects-link-copied' ),
		mw.msg( 'neowiki-managesubjects-link-copy-error' )
	);
}

async function loadSubjects(): Promise<void> {
	loading.value = true;
	try {
		await subjectStore.loadPageSubjects( pageId );
	} catch ( error ) {
		console.error( 'Failed to load subjects:', error );
		mw.notify( mw.msg( 'neowiki-managesubjects-load-error' ), { type: 'error' } );
	} finally {
		loading.value = false;
	}
}

useSubjectDrag( mainSlotRef, otherListRef, {
	onPromote: ( id, oldOtherIndex ) => {
		dragPromote( id, oldOtherIndex );
	},
	onDemote: ( newOtherIndex ) => {
		dragDemote( newOtherIndex );
	},
	onReorderOthers: ( oldIndex, newIndex ) => {
		reorderOthers( oldIndex, newIndex );
	}
} );

async function dragPromote( newMainId: SubjectId, oldOtherIndex: number | undefined ): Promise<void> {
	// Swap-into-position: previous main lands in the dragged Subject's old slot.
	const otherIds = currentOtherIds();
	const draggedIndex = otherIds.findIndex( ( id ) => id.text === newMainId.text );
	if ( draggedIndex === -1 ) {
		return;
	}
	otherIds.splice( draggedIndex, 1 );
	const previousMainId = mainSubject.value?.getId() ?? null;
	if ( previousMainId !== null ) {
		const insertAt = oldOtherIndex !== undefined && oldOtherIndex >= 0 && oldOtherIndex <= otherIds.length ?
			oldOtherIndex :
			otherIds.length;
		otherIds.splice( insertAt, 0, previousMainId );
	}
	await applyOrdering( newMainId, otherIds, () => mainSubjectSetMessage( newMainId ), newMainId.text );
}

async function dragDemote( newOtherIndex: number | undefined ): Promise<void> {
	const previousMain = mainSubject.value;
	if ( previousMain === null ) {
		return;
	}
	const otherIds = currentOtherIds();
	const insertAt = newOtherIndex !== undefined && newOtherIndex >= 0 && newOtherIndex <= otherIds.length ?
		newOtherIndex :
		otherIds.length;
	otherIds.splice( insertAt, 0, previousMain.getId() );
	await applyOrdering( null, otherIds, () => mw.msg( 'neowiki-managesubjects-main-subject-cleared' ), previousMain.getId().text );
}

async function reorderOthers( oldIndex: number, newIndex: number ): Promise<void> {
	const currentIds = currentOtherIds();
	const moved = currentIds[ oldIndex ];
	if ( moved === undefined ) {
		return;
	}
	const mainId = mainSubject.value?.getId() ?? null;
	await applyOrdering( mainId, withItemMoved( currentIds, oldIndex, newIndex ), () => mw.msg( 'neowiki-managesubjects-reordered' ), moved.text );
}

// Read after the write: promotion moves a Subject to the page-name tier, so a name read before it
// is one the Subject no longer has.
function mainSubjectSetMessage( id: SubjectId ): string {
	return mw.msg( 'neowiki-managesubjects-main-subject-set', subjectDisplayName( subjectStore.getSubject( id ) ) );
}

let savingOrder = false;

// The rows keep their places until a save lands, so an order asked for before then would start from a stale one.
async function applyOrdering(
	mainId: SubjectId | null,
	otherIds: SubjectId[],
	successMessage: () => string,
	focusId: string | null
): Promise<void> {
	if ( savingOrder ) {
		return;
	}

	// Only the write is guarded: naming the Subject afterwards reads the store, and reporting a
	// committed write as failed because that read threw would be worse than the read's own error.
	savingOrder = true;
	try {
		await subjectStore.setPageSubjectsOrdering( pageId, mainId, otherIds );
	} catch ( error ) {
		console.error( 'Failed to update subjects ordering:', error );
		mw.notify( mw.msg( 'neowiki-managesubjects-ordering-error' ), { type: 'error' } );
		return;
	} finally {
		savingOrder = false;
	}

	mw.notify( successMessage(), { type: 'success' } );

	if ( focusId !== null ) {
		focusSubject( focusId );
	}
}

function currentOtherIds(): SubjectId[] {
	return otherSubjects.value.map( ( s ) => s.getId() );
}

async function promoteToMain( subject: Subject ): Promise<void> {
	// As in applyOrdering, only the write is guarded: naming the Subject afterwards reads the store.
	try {
		await subjectStore.setPageMainSubject( pageId, subject.getId() );
	} catch ( error ) {
		console.error( 'Failed to set main subject:', error );
		mw.notify( mw.msg( 'neowiki-managesubjects-main-subject-error' ), { type: 'error' } );
		return;
	}

	mw.notify( mainSubjectSetMessage( subject.getId() ), { type: 'success' } );
	focusSubject( subject.getId().text );
}

// Takes the Subject the row reported, which is the Main Subject, and reads the store for the rest.
async function demoteFromMain(): Promise<void> {
	const demoted = mainSubject.value;
	try {
		await subjectStore.setPageMainSubject( pageId, null );
		mw.notify( mw.msg( 'neowiki-managesubjects-main-subject-cleared' ), { type: 'success' } );
		if ( demoted !== null ) {
			focusSubject( demoted.getId().text );
		}
	} catch ( error ) {
		console.error( 'Failed to clear main subject:', error );
		mw.notify( mw.msg( 'neowiki-managesubjects-main-subject-error' ), { type: 'error' } );
	}
}

// No listing refresh of their own: the store reads the page again after each write.
async function handleEditSave( edit: SubjectEdit, dependentSubjects: DependentSubjects, comment: string ): Promise<boolean> {
	return subjectStore.updateSubject( edit, dependentSubjects, comment );
}

async function handleEditCreate(
	subject: NewSubject,
	targetPageId: number,
	dependentSubjects: DependentSubjects,
	comment: string
): Promise<void> {
	await subjectStore.createSubject( subject, targetPageId, dependentSubjects, comment );
}

async function handleSchemaSave( updatedSchema: Schema, comment: string ): Promise<void> {
	await schemaStore.saveSchema( updatedSchema, comment );
}

function isDependent( subject: Subject ): boolean {
	return isDependentSubject( subject, schemaStore.schemas );
}

function isMainSubject( subject: Subject ): boolean {
	return mainSubject.value?.getId().text === subject.getId().text;
}

function openMoveDialog( subject: Subject ): void {
	movingSubject.value = subject;
	moveDialogOpen.value = true;
}

// The listing needs no refresh here: moveSubject re-syncs it as part of the move, because dropping
// the Subject from the registry before the listing stops naming it is what crashes the render.
function onSubjectMoved( targetTitle: string ): void {
	const subjectName = movingSubjectName.value;
	const subjectId = movingSubject.value?.getId().text ?? '';
	movingSubject.value = null;

	const link = document.createElement( 'a' );
	link.href = subjectRowUrl( targetTitle, subjectId );
	link.textContent = targetTitle;

	// The message rather than a string: it takes the link as a node, which leaves the subject name
	// beside it escaped.
	mw.notify(
		mw.message( 'neowiki-managesubjects-move-success', subjectName, link ),
		{ type: 'success' }
	);
}

async function confirmDelete( subject: Subject ): Promise<void> {
	const deleteForm = await pageDeleteFormUrl( subject.getId(), new PageIdentifiers( pageId, currentPageTitle ), subjectRepo );

	if ( deleteForm !== null ) {
		window.location.href = deleteForm;
		return;
	}

	deletingSubject.value = subject;
	deleteConfirmOpen.value = true;
}

async function executeDelete( comment: string ): Promise<void> {
	const subject = deletingSubject.value;
	deleteConfirmOpen.value = false;

	if ( subject === null ) {
		return;
	}

	const name = subjectDisplayName( subject );
	const summary = comment || mw.msg( 'neowiki-managesubjects-delete-summary-default' );

	try {
		await subjectStore.deleteSubject( subject.getId(), summary );
		mw.notify( mw.msg( 'neowiki-managesubjects-delete-success' ), { type: 'success' } );
	} catch ( error ) {
		console.error( 'Failed to delete subject:', error );
		mw.notify( mw.msg( 'neowiki-managesubjects-delete-error', name ), { type: 'error' } );
	} finally {
		deletingSubject.value = null;
	}
}

// Arrival only: a promote or a re-read of the page must not open or close rows.
function expandMainSubject(): void {
	if ( mainSubject.value !== null ) {
		expandedIds.value = new Set( [ mainSubject.value.getId().text ] );
	}
}

function applyHash(): void {
	const id = subjectIdFromHash( window.location.hash.slice( 1 ) );
	if ( id === null ) {
		// The fragment no longer names a Subject (navigated to a foreign anchor, or cleared), so no row
		// is the deep-link target any more: drop any stale highlight rather than leave it on a row the
		// address bar no longer points at.
		highlightedId.value = null;
		return;
	}
	highlightedId.value = id;
	const next = new Set( expandedIds.value );
	next.add( id );
	expandedIds.value = next;
	nextTick().then( () => {
		document.getElementById( subjectRowDomId( id ) )
			?.scrollIntoView( { behavior: scrollBehavior(), block: 'center' } );
	} ).catch( ( err ) => {
		console.error( 'Failed to scroll to subject row:', err );
	} );
}

onMounted( async () => {
	await checkPermissions( pageId );
	await loadSubjects();
	expandMainSubject();
	applyHash();
	window.addEventListener( 'hashchange', applyHash );
} );

onUnmounted( () => {
	window.removeEventListener( 'hashchange', applyHash );
	if ( focusTimeoutId !== null ) {
		clearTimeout( focusTimeoutId );
	}
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

// Fixed row height. Rows are content-sized in practice but we pin a value here so the
// add-subject placeholder button matches the rows without fragile text-height math.
@row-height: 70px;

.ext-neowiki-subjects-manager {
	max-width: 64rem;

	&__controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: @spacing-100;
		margin-bottom: @spacing-150;
	}

	&__controls-actions {
		display: flex;
		align-items: center;
		gap: @spacing-75;
	}

	&__count {
		color: @color-subtle;
	}

	&__loading {
		color: @color-subtle;
		font-style: italic;
	}

	&__empty-state {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: @spacing-150;
		padding: @spacing-200;
		margin-top: @spacing-100;
		background-color: @background-color-neutral-subtle;
		border: @border-width-base dashed @border-color-subtle;
		border-radius: @border-radius-base;
		text-align: center;
	}

	&__empty-state-text {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: @spacing-50;
	}

	&__empty-state-title {
		font-size: @font-size-large;
		font-weight: @font-weight-bold;
	}

	&__empty-state-description {
		max-width: 36rem;
		color: @color-subtle;
	}

	&__empty-state-icon.cdx-icon {
		width: @size-150;
		height: @size-150;
		color: @color-subtle;
	}

	&__main-slot {
		list-style: none;
		padding: 0;
		margin: 0 0 @spacing-150;
	}

	&__list {
		list-style: none;
		padding: 0;
		margin: @spacing-100 0 0 0;
		display: flex;
		flex-direction: column;
		gap: @spacing-50;

		&--empty {
			// Give the empty list visual presence so it remains a viable drop
			// target for demote-via-drag when the page has no other subjects.
			min-height: @size-200;
		}
	}

	&__add-more.cdx-button {
		width: @size-full;
		min-height: @row-height;
		margin-top: @spacing-75;
		max-width: none;

		&:enabled.cdx-button--weight-quiet {
			border-style: dashed;
			border-color: @border-color-interactive;
		}
	}
}
</style>
