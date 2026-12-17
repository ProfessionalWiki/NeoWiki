<!-- eslint-disable vue/multi-word-component-names -->
<template>
	<div v-if="subject !== null" class="ext-neowiki-infobox">
		<div class="ext-neowiki-infobox__header">
			<div class="ext-neowiki-infobox__header__text">
				<div
					class="ext-neowiki-infobox__title"
					role="heading"
					aria-level="2"
				>
					{{ subjectDisplayName( subject ) }}
				</div>
				<!-- Conditional on the badge, not the reverse: a wrapper left behind when the
					badge withholds itself announces as an unnamed level-3 heading. -->
				<div
					v-if="schemaNameBadge !== null"
					class="ext-neowiki-infobox__schema"
					role="heading"
					aria-level="3"
				>
					<SchemaNameDisplay
						:schema-name="schemaNameBadge"
						:display-name="subjectSchemaDisplayName( subject )"
					/>
				</div>
			</div>
			<CdxButton
				v-if="canEditSubject"
				weight="quiet"
				:aria-label="$i18n( 'neowiki-infobox-edit-link' ).text()"
				data-mw-neowiki-editing-control
				@click="edit"
			>
				<CdxIcon :icon="cdxIconEdit" />
			</CdxButton>
			<LazySubjectEditorDialog
				v-if="editingSubject !== null && editingSchema !== null"
				v-model:open="editorOpen"
				:subject="editingSubject as Subject"
				:schema="editingSchema as Schema"
				:on-save="handleSaveSubject"
				:on-create="handleCreateSubject"
				:on-save-schema="handleSaveSchema"
			/>
		</div>
		<div class="ext-neowiki-infobox__content">
			<div
				v-for="resolved in resolvedProperties"
				:key="resolved.propertyDefinition.name.toString()"
				class="ext-neowiki-infobox__item"
				:data-mw-neowiki-property="resolved.propertyDefinition.name.toString()"
			>
				<div class="ext-neowiki-infobox__property">
					{{ propertyDisplayName( resolved.propertyDefinition ) }}
				</div>
				<div class="ext-neowiki-infobox__value">
					<component
						:is="getComponent( resolved.propertyDefinition.type )"
						:key="`${resolved.propertyDefinition.name}${resolved.value}-ext-neowiki-infobox`"
						:value="resolved.value"
						:property="resolved.propertyDefinition"
					/>
				</div>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
import { Component, computed, defineAsyncComponent, provide } from 'vue';
import { Subject } from '@/domain/Subject.ts';
import { Schema } from '@/domain/Schema.ts';
import { useSchemaStore } from '@/stores/SchemaStore.ts';
import { useLayoutStore } from '@/stores/LayoutStore.ts';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { useSubjectEditor } from '@/composables/useSubjectEditor.ts';
import SchemaNameDisplay from '@/components/common/SchemaNameDisplay.vue';
import { schemaNameToShow, subjectSchemaDisplayName } from '@/presentation/schemaNameToShow.ts';
import { subjectDisplayName } from '@/presentation/subjectDisplayName.ts';
import { propertyDisplayName } from '@/presentation/propertyDisplayName.ts';
import { useSubjectStore } from '@/stores/SubjectStore.ts';
import type { DependentSubjects, NewSubject, SubjectEdit } from '@/domain/SubjectEdit.ts';
import { CdxButton, CdxIcon } from '@wikimedia/codex';
import { cdxIconEdit } from '@wikimedia/codex-icons';
import { resolveDisplayProperties, type ResolvedProperty } from '@/domain/resolveDisplayProperties.ts';
import type { ViewProps } from '@/components/Views/ViewContract.ts';
import { EnclosingSubjectIdsKey } from '@/components/Value/ValueDisplayContract.ts';
import { editorOpening } from '@/presentation/EditorOpening.ts';

const LazySubjectEditorDialog = defineAsyncComponent(
	editorOpening.codeLoader( () => import( '@/components/SubjectEditor/SubjectEditorDialog.vue' ) )
);

const props = defineProps<ViewProps>();

provide( EnclosingSubjectIdsKey, computed( () => [ props.subjectId.text ] ) );

const subjectStore = useSubjectStore();
const schemaStore = useSchemaStore();
const layoutStore = useLayoutStore();
const subjectRepo = NeoWikiServices.getSubjectRepository();
const schemaRepo = NeoWikiServices.getSchemaRepository();

const { editingSubject, editingSchema, editorOpen, openEditor } = useSubjectEditor( subjectRepo, schemaRepo );

function edit(): void {
	editorOpening.open( () => openEditor( props.subjectId ) );
}

const subject = computed( () => subjectStore.getSubject( props.subjectId ) );
const schema = computed( () => schemaStore.getSchema( subject.value.getSchemaName() ) );

const handleSaveSubject = async (
	edit: SubjectEdit,
	dependentSubjects: DependentSubjects,
	comment: string
): Promise<boolean> => subjectStore.updateSubject( edit, dependentSubjects, comment );

const handleCreateSubject = async (
	subject: NewSubject,
	pageId: number,
	dependentSubjects: DependentSubjects,
	comment: string
): Promise<void> => {
	await subjectStore.createSubject( subject, pageId, dependentSubjects, comment );
};

const handleSaveSchema = async ( updatedSchema: Schema, comment: string ): Promise<void> => {
	await schemaStore.saveSchema( updatedSchema, comment );
};

function getComponent( propertyType: string ): Component {
	return NeoWikiServices.getComponentRegistry().getValueDisplayComponent( propertyType );
}

// Null when the Subject is already named after its Schema, so the heading above goes with the badge.
const schemaNameBadge = computed( (): string | null => schemaNameToShow( subject.value ) );

const layout = computed( () => {
	if ( props.layout !== undefined ) {
		return props.layout;
	}
	if ( !props.layoutName ) {
		return undefined;
	}
	return layoutStore.getLayout( props.layoutName );
} );

const resolvedProperties = computed( (): ResolvedProperty[] => {
	if ( !schema.value || !subject.value ) {
		return [];
	}
	return resolveDisplayProperties( schema.value, subject.value, layout.value, subjectStore.findSubject );
} );

</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-infobox {
	margin-inline: auto;
	margin-bottom: @spacing-100;
	max-width: 20rem;
	width: 100%;
	border: @border-base;
	border-radius: @border-radius-base;
	color: @color-base;
	background-color: @background-color-base;
	line-height: @line-height-small;

	/* On a page only: elsewhere, such as in the Layout editor's preview, the infobox is centred. */
	.ext-neowiki-view & {
		@media ( min-width: @min-width-breakpoint-tablet ) {
			clear: both;
			float: right;
			margin-inline: @spacing-100 @spacing-0;
		}
	}

	&__header {
		padding: @spacing-100 @spacing-75;
		display: flex;
		align-items: flex-start;

		/* A flex item's automatic minimum size is its max-content width, so without this the
			badge's un-wrappable name floors the column and the header grows past the infobox
			border. The badge ellipsises once allowed to be narrower than its text. */
		&__text {
			flex-grow: 1;
			min-width: 0;
		}
	}

	&__title {
		font-size: @font-size-x-large;
		font-weight: @font-weight-bold;
	}

	/* Each row holds its own spacing, so that its box covers the row whole, as the Layout editor's preview marks it. */
	&__item {
		display: flex;
		align-items: flex-start;
		padding: @spacing-75;
		border-bottom: @border-subtle;
		column-gap: @spacing-150;

		&:last-child {
			border-bottom: none;
		}
	}

	&__property {
		flex: 0 0 40%;
		font-weight: @font-weight-bold;
		color: @color-emphasized;
	}

	&__value {
		flex: 0 1 60%;
		overflow-wrap: anywhere;
	}

	&__item:has( .ext-neowiki-dependent-subject-display, .ext-neowiki-dependent-subject-table ) {
		flex-direction: column;
		align-items: stretch;
		row-gap: @spacing-50;
	}

	&__item:has( .ext-neowiki-dependent-subject-display, .ext-neowiki-dependent-subject-table ) > &__property,
	&__item:has( .ext-neowiki-dependent-subject-display, .ext-neowiki-dependent-subject-table ) > &__value {
		flex: none;
	}
}

// TODO: This is a temporary fix until we implement Views.
// Parsoid wraps each section in a <section>, so later headings need not be siblings of the View.
@media ( min-width: @min-width-breakpoint-tablet ) {
	.ext-neowiki-view ~ h2,
	.ext-neowiki-view ~ h3,
	.ext-neowiki-view ~ h4,
	.ext-neowiki-view ~ h5,
	.ext-neowiki-view ~ h6,
	.ext-neowiki-view ~ .mw-heading,
	.ext-neowiki-view ~ section > .mw-heading {
		clear: both;
	}

	// A rule of its own: a browser without :has() drops every selector in a list that holds one.
	// Like the rules above, it skips a View inside a wrapper.
	section:has( > .ext-neowiki-view, section > .ext-neowiki-view ) ~ section > .mw-heading {
		clear: both;
	}
}
</style>
