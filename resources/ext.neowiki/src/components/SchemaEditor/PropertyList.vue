<template>
	<div class="ext-neowiki-schema-editor__property-list">
		<ul
			ref="listRef"
			role="listbox"
			class="ext-neowiki-property-list"
			@keydown="listKeys.onKeydown"
			@keyup="listKeys.onKeyup"
		>
			<EditorListItem
				class="ext-neowiki-property-list__item ext-neowiki-property-list__item--schema"
				v-bind="rowState( SCHEMA_POSITION )"
				@click="open( SCHEMA_POSITION )"
			>
				<template #icon>
					<CdxIcon
						class="ext-neowiki-property-list__item__icon"
						:icon="iconSettings"
					/>
				</template>
				{{ $i18n( 'neowiki-schema-editor-schema' ).text() }}
			</EditorListItem>
			<EditorListItem
				v-if="props.showsLabelRow"
				class="ext-neowiki-property-list__item"
				v-bind="rowState( LABEL_POSITION )"
				@click="open( LABEL_POSITION )"
			>
				<template #icon>
					<CdxIcon
						class="ext-neowiki-property-list__item__icon"
						:icon="iconSell"
					/>
				</template>
				{{ $i18n( 'neowiki-schema-editor-subject-label' ).text() }}
				<template #description>
					<span class="ext-neowiki-property-list__item__description">
						{{ describeType( TextType.typeName, false ) }}
					</span>
				</template>
			</EditorListItem>
			<EditorListItem
				v-for="( row, index ) in shownRows"
				:key="row.definition.name.toString()"
				class="ext-neowiki-property-list__item"
				:class="{ 'ext-neowiki-property-list__item--property': row.removal === null }"
				:removed="row.removal !== null"
				v-bind="rowState( propertyPosition( index ) )"
				@click="open( propertyPosition( index ) )"
			>
				<template
					v-if="getPropertyIcon( row.definition )"
					#icon
				>
					<CdxIcon
						class="ext-neowiki-property-list__item__icon"
						:icon="getPropertyIcon( row.definition )!"
					/>
				</template>
				{{ row.definition.name.toString() }}
				<template
					v-if="describeRow( row )"
					#description
				>
					<span class="ext-neowiki-property-list__item__description">
						{{ describeRow( row ) }}
					</span>
				</template>
				<template #actions>
					<CdxButton
						v-if="row.removal !== null"
						:aria-label="$i18n( 'neowiki-schema-editor-undo-removal-label', row.definition.name.toString() ).text()"
						weight="quiet"
						@click.stop="emit( 'propertyRestored', row.removal )"
					>
						{{ $i18n( 'neowiki-schema-editor-undo-removal' ).text() }}
					</CdxButton>
					<template v-else>
						<CdxButton
							:aria-label="$i18n( 'neowiki-schema-editor-remove-property' ).text()"
							weight="quiet"
							action="destructive"
							@click.stop="removeProperty( row.definition.name )"
						>
							<CdxIcon :icon="cdxIconTrash" />
						</CdxButton>
						<ReorderHandle
							:position="schemaIndexOf( row )"
							:count="propertyArray.length"
							:label="reorderHandleLabel( row.definition.name.toString() )"
							@move="moveProperty( schemaIndexOf( row ), $event )"
						/>
					</template>
				</template>
			</EditorListItem>
		</ul>
		<button
			class="ext-neowiki-property-list__add-item"
			type="button"
			:title="$i18n( 'neowiki-schema-editor-new-property-shortcut' ).text()"
			aria-keyshortcuts="Control+Enter Meta+Enter"
			@click="emit( 'addProperty' )"
			@keydown="addPress.onKeydown"
			@keyup="addPress.onKeyup"
		>
			<CdxIcon
				class="ext-neowiki-property-list__item__icon"
				:icon="cdxIconAdd"
			/>
			<span class="ext-neowiki-property-list__add-item__label">
				{{ $i18n( 'neowiki-schema-editor-new-property' ).text() }}
			</span>
		</button>
		<LiveAnnouncement ref="announcementRef" />
	</div>
</template>

<script setup lang="ts">
import { ref, computed, nextTick } from 'vue';
import { CdxButton, CdxIcon } from '@wikimedia/codex';
import { cdxIconAdd, cdxIconTrash } from '@wikimedia/codex-icons';
import { iconSell, iconSettings } from '@/assets/MaterialSymbols.ts';
import { PropertyDefinitionList } from '@/domain/PropertyDefinitionList.ts';
import { PropertyDefinition, PropertyName } from '@/domain/PropertyDefinition.ts';
import { TextType } from '@/domain/propertyTypes/Text.ts';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { useSortable } from '@/composables/useSortable.ts';
import { useListKeys } from '@/composables/useListKeys.ts';
import { useKeyPress } from '@/composables/useKeyPress.ts';
import ReorderHandle from '@/components/common/ReorderHandle.vue';
import LiveAnnouncement, { type LiveAnnouncementExposes } from '@/components/common/LiveAnnouncement.vue';
import { movedAnnouncement, reorderHandleLabel, withItemMoved } from '@/components/common/reordering.ts';
import EditorListItem from '@/components/common/EditorListItem.vue';
import type { ItemStatus } from '@/components/common/ItemStatus.ts';
import type { Icon } from '@wikimedia/codex-icons';
import { LABEL_ROW, propertyRow, SCHEMA_ROW, type PropertyListRow } from '@/components/SchemaEditor/PropertyListRow.ts';
import { shownPropertyRows, type ListedProperty, type RemovedProperty } from '@/components/SchemaEditor/RemovedProperty.ts';

type RowStatus = ( row: PropertyListRow ) => ItemStatus | null;

const props = withDefaults( defineProps<{
	properties: PropertyDefinitionList;
	selection: PropertyListRow;
	showsLabelRow: boolean;
	/** The mark on each row: a problem the row's pane shows, for one. */
	statusOf?: RowStatus;
	/** Shown in their places, until the Schema is saved, each with an Undo that restores it. */
	removedProperties?: readonly RemovedProperty[];
}>(), {
	statusOf: () => null,
	removedProperties: () => []
} );

const emit = defineEmits<{
	/** Selects the row, with the focus staying on it. */
	select: [ row: PropertyListRow ];
	/** Selects the row and takes the focus into what it shows, as a click or Enter on it asks. */
	open: [ row: PropertyListRow ];
	addProperty: [];
	propertyRemoved: [ name: PropertyName ];
	propertyReordered: [ names: PropertyName[] ];
	propertyRestored: [ removal: RemovedProperty ];
}>();

const componentRegistry = NeoWikiServices.getComponentRegistry();

const listRef = ref<HTMLElement | null>( null );
const announcementRef = ref<LiveAnnouncementExposes | null>( null );

const propertyArray = computed( (): PropertyDefinition[] => [ ...props.properties ] );

const shownRows = computed( (): ListedProperty[] => shownPropertyRows( props.properties, props.removedProperties ) );

// Positions count the rows as the list shows them: the Schema's first, then the Subject label row where it is shown,
// then the properties.
const SCHEMA_POSITION = 0;
const LABEL_POSITION = 1;

const firstPropertyPosition = computed( (): number => props.showsLabelRow ? 2 : 1 );

const lastPosition = computed( (): number => firstPropertyPosition.value + shownRows.value.length - 1 );

function propertyPosition( index: number ): number {
	return firstPropertyPosition.value + index;
}

function propertyIndex( position: number ): number {
	return position - firstPropertyPosition.value;
}

function isPropertyPosition( position: number ): boolean {
	return position >= firstPropertyPosition.value && position <= lastPosition.value;
}

function shownRowAt( position: number ): ListedProperty | undefined {
	return isPropertyPosition( position ) ? shownRows.value[ propertyIndex( position ) ] : undefined;
}

function removalAt( position: number ): RemovedProperty | null {
	return shownRowAt( position )?.removal ?? null;
}

const selectedPosition = computed( (): number => {
	const selection = props.selection;

	if ( selection.kind === 'schema' ) {
		return SCHEMA_POSITION;
	}

	if ( selection.kind === 'subjectLabel' ) {
		return props.showsLabelRow ? LABEL_POSITION : -1;
	}

	const index = shownRows.value.findIndex( ( row ) => row.definition.name.toString() === selection.name );
	return index === -1 ? -1 : propertyPosition( index );
} );

// The selected row is the list's Tab stop, except alone: it has no other row to move to, so Tab passes the list.
function rowState( position: number ): { selected: boolean; status: ItemStatus | null; tabindex: number } {
	const selected = position === selectedPosition.value;

	return {
		selected,
		status: props.statusOf( rowAt( position ) ),
		tabindex: selected && lastPosition.value > SCHEMA_POSITION ? 0 : -1
	};
}

function getPropertyIcon( property: PropertyDefinition ): Icon | undefined {
	return componentRegistry.getIcon( property.type );
}

function describeRow( row: ListedProperty ): string {
	return row.removal === null ?
		describeType( row.definition.type, row.definition.required ) :
		mw.msg( 'neowiki-schema-editor-removed-property-description' );
}

function describeType( type: string, required: boolean ): string {
	const typeLabel = mw.msg( componentRegistry.getLabel( type ) );
	return required ? typeLabel : mw.msg( 'neowiki-schema-editor-optional-property-type', typeLabel );
}

// The focus follows the selection the parent makes of it, which the parent may refuse. A removed row has no pane to
// select, so it takes the focus alone, which puts its Undo a Tab away.
async function selectAndFocus( position: number ): Promise<void> {
	if ( removalAt( position ) !== null ) {
		focusRowAt( position );
		return;
	}

	emit( 'select', rowAt( position ) );
	await focusSelectedRow();
}

function rowAt( position: number ): PropertyListRow {
	if ( position === SCHEMA_POSITION ) {
		return SCHEMA_ROW;
	}

	const row = shownRowAt( position );

	return row === undefined ? LABEL_ROW : propertyRow( row.definition.name.toString() );
}

async function focusSelectedRow(): Promise<void> {
	await nextTick();
	focusRowAt( selectedPosition.value );
}

function focusRowAt( position: number ): void {
	listRef.value?.querySelectorAll<HTMLElement>( ':scope > [role="option"]' )[ position ]?.focus();
}

function moveProperty( fromIndex: number, toIndex: number ): void {
	const names = withItemMoved( propertyArray.value.map( ( p ) => p.name ), fromIndex, toIndex );

	emit( 'propertyReordered', names );
	announcementRef.value?.announce( movedAnnouncement( names[ toIndex ].toString(), toIndex, names.length ) );
}

// Among the Schema's properties only: the rows above them stay where they are, and removed rows keep their places.
function movePropertyAt( position: number, by: 1 | -1 ): void {
	const row = shownRowAt( position );

	if ( row === undefined || row.removal !== null ) {
		return;
	}

	const index = schemaIndexOf( row );

	if ( index + by >= 0 && index + by < propertyArray.value.length ) {
		moveProperty( index, index + by );
		focusSelectedRow();
	}
}

function schemaIndexOf( row: ListedProperty ): number {
	return propertyArray.value.indexOf( row.definition );
}

// Where the focus goes is the parent's: into the row's fields, or back to the selected row if it refuses the row.
function open( position: number ): void {
	if ( removalAt( position ) === null ) {
		emit( 'open', rowAt( position ) );
	}
}

function removePropertyAt( position: number ): void {
	const row = shownRowAt( position );

	if ( row?.removal === null ) {
		removeProperty( row.definition.name );
	}
}

function removeProperty( name: PropertyName ): void {
	announcementRef.value?.announce( mw.msg( 'neowiki-schema-editor-property-removed', name.toString() ) );
	emit( 'propertyRemoved', name );
}

function rowText( position: number ): string {
	const row = rowAt( position );

	if ( row.kind === 'property' ) {
		return row.name;
	}

	return mw.message( row.kind === 'schema' ? 'neowiki-schema-editor-schema' : 'neowiki-schema-editor-subject-label' ).text();
}

const listKeys = useListKeys( {
	goTo: selectAndFocus,
	textOf: rowText,
	activate: open,
	remove: removePropertyAt,
	moveRow: movePropertyAt
} );

const addPress = useKeyPress( [ 'Enter', ' ' ], () => emit( 'addProperty' ) );

export interface PropertyListExposes {
	focusSelectedRow: () => Promise<void>;
}

defineExpose<PropertyListExposes>( { focusSelectedRow } );

useSortable( listRef, {
	draggable: '.ext-neowiki-property-list__item--property',
	// SortableJS indexes count every row: those above the properties, which stay where they are, and the removed
	// ones, which keep their places among the properties.
	onReorder( oldIndex: number, newIndex: number ): void {
		const moved = shownRows.value[ propertyIndex( oldIndex ) ];
		const rows = withItemMoved( shownRows.value, propertyIndex( oldIndex ), propertyIndex( newIndex ) );
		const fromIndex = schemaIndexOf( moved );
		const toIndex = rows.filter( ( row ) => row.removal === null ).indexOf( moved );

		if ( fromIndex !== toIndex ) {
			moveProperty( fromIndex, toIndex );
		}
	}
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

/* useSortable's default ghost class, so for every list that keeps it, extensions' lists among them. */
.ext-neowiki-property-list__item--ghost {
	opacity: 0.5;
	background-color: @background-color-interactive-subtle;
}

.ext-neowiki-property-list {
	list-style: none;
	margin: 0;
	padding: 0;

	/* Compounded to outrank the shared row's own rules, whichever stylesheet loads first. */
	& > &__item {
		user-select: none;
	}

	& > &__item--property {
		cursor: grab;
	}

	/* Set apart from the rows of what the Schema's Subjects hold by a rule in the gap below it, inset as the rows'
		content is, and in a grey lighter than lines that divide the dialog. Drawn outside the row, which has no
		actions to clip. */
	& > &__item--schema {
		overflow: visible;
		margin-block-end: @spacing-50;

		&::after {
			content: '';
			position: absolute;
			inset-block-start: calc( 100% + @spacing-25 );
			inset-inline: @spacing-75;
			border-block-start: @border-width-base @border-style-base @border-color-muted;
		}
	}

	& > &__item--ghost {
		--ext-neowiki-editor-list-item-background: @background-color-interactive-subtle;
	}

	&__item__icon.cdx-icon {
		background-position: @background-position-base;
		background-repeat: no-repeat;
		background-size: @background-size-search-figure;
		background-color: @background-color-interactive-subtle;
		flex-shrink: 0;
		box-sizing: @box-sizing-base;
		min-width: @min-size-search-figure;
		min-height: @min-size-search-figure;
		width: @size-search-figure;
		height: @size-search-figure;
		border: @border-subtle;
		border-radius: @border-radius-base;
		color: @color-subtle;

		svg {
			min-width: @min-size-icon-medium;
			min-height: @min-size-icon-medium;
			width: @size-icon-medium;
			height: @size-icon-medium;
		}
	}

	/* Crossed out, as the name is struck through: dashed, as the Dependent Subject card is, and slashed from top right
		to bottom left, the other way from the slash of an icon that is off. The slash stops short of the corners, so
		the dashes show whole. */
	.ext-neowiki-editor-list-item--removed &__item__icon.cdx-icon {
		position: relative;
		border-style: @border-style-dashed;
		border-color: currentcolor;
		background-color: transparent;
		color: @color-disabled;

		&::after {
			content: '';
			position: absolute;
			inset: 0;
			width: 100%;
			height: @border-width-base;
			margin: auto;
			background-color: currentcolor;
			transform: rotate( -45deg );
		}
	}

	&__item__description {
		max-width: 100%;
		font-size: @font-size-small;
		color: @color-subtle;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	&__add-item {
		display: flex;
		align-items: center;
		gap: @spacing-50;
		padding: @spacing-50 @spacing-75;
		border: 0;
		border-radius: @border-radius-base;
		background: none;
		width: 100%;
		cursor: pointer;
		font: inherit;
		color: inherit;
		text-align: start;
		margin-block-start: @spacing-100;

		&:hover {
			background-color: @background-color-interactive-subtle;
		}

		&__label {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		/* Inside the row: the pane around the list clips at the dialog's edge. */
		&:focus-visible {
			outline: @border-width-thick solid @outline-color-progressive--focus;
			outline-offset: -@border-width-thick;
		}
	}
}
</style>
