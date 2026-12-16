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
			<CdxTable
				:columns="columnsOf( section.type )"
				:data="sectionItems( section )"
				:caption="$i18n( TYPE_HEADINGS[ section.type ] ).text()"
				:hide-caption="true"
			>
				<!-- A column of names alone needs no header. -->
				<template
					v-if="!showsSchema( section.type ) && !showsState"
					#thead
				>
					<thead />
				</template>
				<template #item-name="{ row }">
					<span v-if="row.status === 'deleted-here'">{{ itemName( row ) }}</span>
					<a
						v-else
						:href="urlOf( row )"
					>{{ itemName( row ) }}</a>
				</template>
				<template #item-schema="{ item }">
					<span class="ext-neowiki-item-list__schema">{{ item }}</span>
				</template>
				<template #item-state="{ row }">
					<CdxInfoChip
						v-if="changedSinceInstall( row )"
						:status="STATES[ row.status ].status"
						:icon="STATES[ row.status ].icon"
					>
						{{ $i18n( STATES[ row.status ].message ).text() }}
					</CdxInfoChip>
				</template>
			</CdxTable>
		</section>
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { CdxInfoChip, CdxTable, type TableColumn } from '@wikimedia/codex';
import { cdxIconTrash } from '@wikimedia/codex-icons';
import type { ItemType } from '../application/ModelBundle.ts';
import { changedSinceInstall, type DataModelItem } from '../application/bundleStatus.ts';
import { itemName, itemSections, sectionItems, TYPE_HEADINGS } from '../presentation/bundleItems.ts';
import { subjectPageUrl } from '@/presentation/subjectPageUrl';

const props = defineProps<{
	items: readonly DataModelItem[];
	/** Of the sections' headings: one below the heading the list sits under. */
	headingLevel: 3 | 4;
}>();

const STATES = {
	'changed-here': { message: 'neowiki-bundle-state-changed', status: 'warning', icon: undefined },
	'deleted-here': { message: 'neowiki-bundle-state-deleted', status: 'notice', icon: cdxIconTrash },
	unreadable: { message: 'neowiki-bundle-status-unreadable', status: 'error', icon: undefined }
} as const;

const PAGE_PREFIXES: Record<Exclude<ItemType, 'subject'>, string> = {
	schema: 'Schema:',
	layout: 'Layout:',
	mapping: 'Mapping:'
};

const sections = computed( () => itemSections( props.items ) );

// The items of no bundle have no state.
const showsState = computed( () => props.items.some( ( item ) => item.status !== undefined ) );

// Fixed widths, so that the State column lines up across the sections on a wide screen. Its id is no key of the items:
// CdxTable shows a cell's value where its slot renders nothing.
function columnsOf( type: ItemType ): TableColumn[] {
	return [
		{ id: 'name', label: mw.msg( 'neowiki-bundle-column-name' ) },
		...( showsSchema( type ) ? [ { id: 'schema', label: mw.msg( 'neowiki-bundle-column-schema' ), width: '25%' } ] : [] ),
		...( showsState.value ? [ { id: 'state', label: mw.msg( 'neowiki-bundle-column-state' ), width: '20%' } ] : [] )
	];
}

function showsSchema( type: ItemType ): boolean {
	return type === 'subject';
}

function urlOf( item: DataModelItem ): string {
	return item.type === 'subject' ? subjectPageUrl( item.key ) : mw.util.getUrl( PAGE_PREFIXES[ item.type ] + item.key );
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

	&__schema {
		color: @color-subtle;
	}
}
</style>
