<template>
	<section class="ext-neowiki-staying-items">
		<component
			:is="`h${ headingLevel }`"
			class="ext-neowiki-staying-items__heading"
		>
			{{ heading }}
		</component>
		<CdxTable
			:columns="columns"
			:data="rows"
			:caption="heading"
			:hide-caption="true"
		>
			<template #item-name="{ row }">
				<a
					v-if="row.linked"
					class="ext-neowiki-staying-items__name"
					:href="itemPageUrl( row )"
				>{{ itemName( row ) }}</a>
				<span
					v-else
					class="ext-neowiki-staying-items__name"
				>{{ itemName( row ) }}</span>
			</template>
			<template #item-kind="{ row }">
				<span class="ext-neowiki-staying-items__kind">{{ itemKind( row ) }}</span>
			</template>
			<template #item-why="{ row }">
				<span class="ext-neowiki-staying-items__why">{{ row.why }}</span>
			</template>
		</CdxTable>
	</section>
</template>

<script setup lang="ts">
import { CdxTable, type TableColumn } from '@wikimedia/codex';
import { itemKind, itemName } from '../presentation/bundleItems.ts';
import { itemPageUrl, type StayingRow } from '../presentation/itemRows.ts';

defineProps<{
	rows: StayingRow[];
	heading: string;
	/** Of the heading: one below the heading the table sits under. */
	headingLevel: 3 | 4;
}>();

// The Kind column's id is no key of the rows: CdxTable shows a cell's value where its slot renders nothing.
const columns: TableColumn[] = [
	{ id: 'name', label: mw.msg( 'neowiki-bundle-column-name' ) },
	{ id: 'kind', label: mw.msg( 'neowiki-bundle-column-kind' ), width: '25%' },
	{ id: 'why', label: mw.msg( 'neowiki-bundle-column-why' ), width: '40%' }
];
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-staying-items {
	* + & {
		margin-top: @spacing-150;
	}

	& &__heading {
		.ext-neowiki-interface-heading( inherit );
		margin-bottom: @spacing-50;
	}

	&__kind,
	&__why {
		color: @color-subtle;
	}
}
</style>
