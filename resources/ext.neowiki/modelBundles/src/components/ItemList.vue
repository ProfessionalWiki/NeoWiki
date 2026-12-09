<template>
	<table class="ext-neowiki-item-list">
		<thead>
			<tr>
				<th
					scope="col"
					class="ext-neowiki-item-list__name"
				>
					{{ $i18n( 'neowiki-bundle-column-name' ).text() }}
				</th>
				<th scope="col">
					{{ $i18n( 'neowiki-bundle-column-kind' ).text() }}
				</th>
				<th
					v-if="showsState"
					scope="col"
				>
					{{ $i18n( 'neowiki-bundle-column-state' ).text() }}
				</th>
			</tr>
		</thead>
		<tbody>
			<tr
				v-for="item in rows"
				:key="`${ item.type }:${ item.key }`"
			>
				<td class="ext-neowiki-item-list__name">
					<span v-if="item.status === 'deleted-here'">{{ itemName( item ) }}</span>
					<a
						v-else
						:href="urlOf( item )"
					>{{ itemName( item ) }}</a>
				</td>
				<td class="ext-neowiki-item-list__kind">
					{{ itemKind( item ) }}
				</td>
				<td v-if="showsState">
					<CdxInfoChip
						v-if="item.status !== undefined && item.status !== 'unchanged'"
						:status="STATES[ item.status ].status"
						:icon="STATES[ item.status ].icon"
					>
						{{ $i18n( STATES[ item.status ].message ).text() }}
					</CdxInfoChip>
				</td>
			</tr>
		</tbody>
	</table>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { CdxInfoChip } from '@wikimedia/codex';
import { cdxIconTrash } from '@wikimedia/codex-icons';
import type { ItemType } from '../application/ModelBundle.ts';
import type { DataModelItem } from '../application/bundleStatus.ts';
import { itemKind, itemName, inListOrder } from '../presentation/bundleItems.ts';
import { subjectPageUrl } from 'ext.neowiki';

const props = defineProps<{
	items: readonly DataModelItem[];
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

const rows = computed( () => inListOrder( props.items ) );

// The items of no bundle have no state.
const showsState = computed( () => props.items.some( ( item ) => item.status !== undefined ) );

function urlOf( item: DataModelItem ): string {
	return item.type === 'subject' ? subjectPageUrl( item.key ) : mw.util.getUrl( PAGE_PREFIXES[ item.type ] + item.key );
}
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-item-list {
	width: 100%;
	border-collapse: collapse;

	th,
	td {
		padding: @spacing-75 @spacing-150 @spacing-75 0;
		text-align: start;
		vertical-align: middle;
	}

	th {
		padding-block: @spacing-50;
		border-bottom: @border-base;
		font-size: @font-size-small;
	}

	td {
		border-bottom: @border-subtle;
	}

	&__name {
		width: 60%;
	}

	&__kind {
		color: @color-subtle;
	}
}
</style>
