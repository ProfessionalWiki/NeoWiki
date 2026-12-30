<template>
	<div class="ext-neowiki-item-list">
		<section
			v-for="section in sections"
			:key="section.type"
			class="ext-neowiki-item-list__section"
		>
			<component
				:is="`h${ headingLevel }`"
				class="ext-neowiki-item-list__heading"
			>
				{{ $i18n( TYPE_HEADINGS[ section.type ] ).text() }}
			</component>
			<!-- Not Codex's row selection, which marks a partly ticked table so only once the viewer ticks a row. -->
			<CdxTable
				:columns="columnsOf( section.type )"
				:data="section.items"
				:caption="$i18n( TYPE_HEADINGS[ section.type ] ).text()"
				:hide-caption="true"
			>
				<template
					v-if="chosen !== null"
					#thead
				>
					<thead>
						<tr>
							<th class="ext-neowiki-item-list__tick">
								<CdxCheckbox
									:model-value="section.items.every( isTicked )"
									:indeterminate="isPartlyTicked( section.items )"
									:hide-label="true"
									@update:model-value="tick( section.items, $event )"
								>
									{{ $i18n( 'cdx-table-select-all-label' ).text() }}
								</CdxCheckbox>
							</th>
							<th
								v-for="column in columnsOf( section.type ).slice( 1 )"
								:key="column.id"
								scope="col"
								:style="{ width: column.width }"
							>
								{{ column.label }}
							</th>
						</tr>
					</thead>
				</template>
				<!-- A column of names alone needs no header. -->
				<template
					v-else-if="!showsSchema( section.type ) && !showsState"
					#thead
				>
					<thead />
				</template>
				<template #item-tick="{ row }">
					<CdxCheckbox
						:model-value="isTicked( row )"
						:hide-label="true"
						@update:model-value="tick( [ row ], $event )"
					>
						{{ itemName( row ) }}
					</CdxCheckbox>
				</template>
				<template #item-name="{ row }">
					<a
						v-if="row.linked"
						class="ext-neowiki-item-list__name"
						:href="itemPageUrl( row )"
					>{{ itemName( row ) }}</a>
					<span
						v-else
						class="ext-neowiki-item-list__name"
					>{{ itemName( row ) }}</span>
				</template>
				<template #item-schema="{ item }">
					<span class="ext-neowiki-item-list__schema">{{ item }}</span>
				</template>
				<template #item-state="{ row }">
					<div class="ext-neowiki-item-list__state">
						<CdxInfoChip
							v-if="row.chip !== null"
							:status="row.chip.status"
							:icon="row.chip.icon"
						>
							{{ row.chip.text }}
						</CdxInfoChip>
						<span
							v-for="note in row.notes"
							:key="note"
							class="ext-neowiki-item-list__note"
						>{{ note }}</span>
						<ItemChanges
							v-if="row.changes !== null"
							:title="itemName( row )"
							:changes="row.changes"
						/>
					</div>
				</template>
			</CdxTable>
		</section>
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { CdxCheckbox, CdxInfoChip, CdxTable, type TableColumn } from '@wikimedia/codex';
import { itemId, type ItemType } from '../application/ModelBundle.ts';
import { itemName, itemSections, TYPE_HEADINGS } from '../presentation/bundleItems.ts';
import { itemPageUrl, type ItemRow } from '../presentation/itemRows.ts';
import ItemChanges from './ItemChanges.vue';

const props = defineProps<{
	rows: readonly ItemRow[];
	/** Of the sections' headings: one below the heading the list sits under. */
	headingLevel: 3 | 4;
	/** What is ticked, which gives each table a checkbox column; null for none. */
	chosen: ReadonlySet<string> | null;
}>();

const emit = defineEmits<{
	'update:chosen': [ chosen: Set<string> ];
}>();

const sections = computed( () => itemSections( props.rows ) );

const showsState = computed( () => props.rows.some( ( row ) => row.chip !== null || row.notes.length > 0 || row.changes !== null ) );

// Fixed widths, so that the State column lines up across the sections on a wide screen. Its id is no key of the rows:
// CdxTable shows a cell's value where its slot renders nothing.
function columnsOf( type: ItemType ): TableColumn[] {
	return [
		...( props.chosen === null ? [] : [ { id: 'tick', label: '' } ] ),
		{ id: 'name', label: mw.msg( 'neowiki-bundle-column-name' ) },
		...( showsSchema( type ) ? [ { id: 'schema', label: mw.msg( 'neowiki-bundle-column-schema' ), width: '25%' } ] : [] ),
		...( showsState.value ? [ { id: 'state', label: mw.msg( 'neowiki-bundle-column-state' ), width: '30%' } ] : [] )
	];
}

function showsSchema( type: ItemType ): boolean {
	return type === 'subject';
}

function isTicked( row: ItemRow ): boolean {
	return props.chosen?.has( itemId( row.type, row.key ) ) === true;
}

function isPartlyTicked( rows: ItemRow[] ): boolean {
	return rows.some( isTicked ) && !rows.every( isTicked );
}

function tick( rows: ItemRow[], ticked: boolean ): void {
	const chosen = new Set( props.chosen );

	for ( const row of rows ) {
		if ( ticked ) {
			chosen.add( itemId( row.type, row.key ) );
		} else {
			chosen.delete( itemId( row.type, row.key ) );
		}
	}

	emit( 'update:chosen', chosen );
}
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-item-list {
	&__section + &__section {
		margin-top: @spacing-150;
	}

	& &__heading {
		.ext-neowiki-interface-heading( inherit );
		margin-bottom: @spacing-50;
	}

	// Middle-aligned, so a row's name lines up with its taller chip. Scoped under the list to outrank Codex's top
	// alignment, which MediaWiki loads after this.
	.cdx-table__table td {
		vertical-align: middle;
	}

	// As narrow as its checkbox.
	&__tick {
		width: @size-absolute-1;
	}

	&__schema {
		color: @color-subtle;
	}

	&__state {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: @spacing-25 @spacing-50;
	}

	&__note {
		color: @color-subtle;
	}
}
</style>
