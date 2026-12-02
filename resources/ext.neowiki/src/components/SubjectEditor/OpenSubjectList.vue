<!-- The Subjects the editor is holding, in the order they were opened. -->
<template>
	<ul
		ref="list"
		class="ext-neowiki-open-subject-list"
		role="listbox"
		:aria-label="$i18n( 'neowiki-subject-editor-open-subjects' ).text()"
		@keydown="listKeys.onKeydown"
		@keyup="listKeys.onKeyup"
	>
		<EditorListItem
			v-for="subject in subjects"
			:key="idOf( subject )"
			:selected="isActive( subject )"
			:status="statusOf( subject )"
			:tabindex="isActive( subject ) ? 0 : -1"
			:data-mw-neowiki-subject-id="idOf( subject )"
			@click="open( subject )"
		>
			<span
				v-if="nameOf( subject ) !== null"
				class="ext-neowiki-open-subject-list__name"
			>{{ nameOf( subject ) }}</span>
			<span
				v-else
				class="ext-neowiki-open-subject-list__name ext-neowiki-open-subject-list__name--unlabeled"
			>{{ $i18n( 'neowiki-subject-no-label' ).text() }}</span>
			<template #description>
				<SchemaNameDisplay
					v-if="schemaNameToShow( subject ) !== null"
					class="ext-neowiki-open-subject-list__schema"
					:schema-name="subject.getSchemaName()"
					:display-name="subjectSchemaDisplayName( subject )"
					link="none"
				/>
			</template>
		</EditorListItem>
	</ul>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import EditorListItem from '@/components/common/EditorListItem.vue';
import { useListKeys } from '@/composables/useListKeys.ts';
import { errorStatus, UNSAVED, type ItemStatus } from '@/components/common/ItemStatus.ts';
import SchemaNameDisplay from '@/components/common/SchemaNameDisplay.vue';
import { subjectDisplayName } from '@/presentation/subjectDisplayName.ts';
import { schemaNameToShow, subjectSchemaDisplayName } from '@/presentation/schemaNameToShow.ts';
import { Subject } from '@/domain/Subject.ts';
import { SubjectId } from '@/domain/SubjectId.ts';

const props = defineProps<{
	subjects: readonly Subject[];
	activeId: string;
	unsavedIds: readonly string[];
	// Subjects whose forms show something the save cannot get past. Each is unsaved too, which its mark says as well.
	blockingIds: readonly string[];
}>();

const emit = defineEmits<{
	/** Shows the Subject, with the focus staying on its row. */
	select: [ SubjectId ];
	/** Shows the Subject and takes the focus into its fields, as a click or Enter on its row asks. */
	open: [ SubjectId ];
}>();

const list = ref<HTMLElement | null>( null );

function idOf( subject: Subject ): string {
	return subject.getId().text;
}

// Null for a Subject nobody named, which other surfaces show under its id. Here the row says so in
// words instead, as the label field beside it does.
function nameOf( subject: Subject ): string | null {
	return subject.hasGeneratedDisplayName() && subject.getHostSubject() === null ?
		null :
		subjectDisplayName( subject );
}

function isActive( subject: Subject ): boolean {
	return idOf( subject ) === props.activeId;
}

function statusOf( subject: Subject ): ItemStatus | null {
	if ( props.blockingIds.includes( idOf( subject ) ) ) {
		return errorStatus( mw.msg( 'neowiki-subject-editor-save-blocked' ) );
	}

	return props.unsavedIds.includes( idOf( subject ) ) ? UNSAVED : null;
}

function select( subject: Subject ): void {
	emit( 'select', subject.getId() );
}

function open( subject: Subject ): void {
	emit( 'open', subject.getId() );
}

// The selection is the tab stop, so the focus goes with it and Shift+Tab comes back to the row
// the reader arrived at.
function goTo( index: number ): void {
	select( props.subjects[ index ] );
	optionAt( index )?.focus();
}

function textOf( index: number ): string {
	return nameOf( props.subjects[ index ] ) ?? mw.message( 'neowiki-subject-no-label' ).text();
}

const listKeys = useListKeys( {
	goTo,
	textOf,
	activate: ( index ) => open( props.subjects[ index ] )
} );

function optionAt( index: number ): HTMLElement | undefined {
	return list.value?.querySelectorAll<HTMLElement>( '[role="option"]' )[ index ];
}

export interface OpenSubjectListExposes {
	focusSelectedRow: () => void;
}

defineExpose<OpenSubjectListExposes>( {
	focusSelectedRow: (): void => optionAt( props.subjects.findIndex( isActive ) )?.focus()
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-open-subject-list {
	box-sizing: @box-sizing-base;
	margin: 0;
	padding: 0;
	list-style: none;

	&__name--unlabeled {
		color: @color-subtle;
	}

	&__schema {
		margin-block-start: @spacing-12;
	}
}
</style>
