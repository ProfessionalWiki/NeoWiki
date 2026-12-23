<template>
	<div class="ext-neowiki-layouts-page">
		<CdxTable
			:columns="columns"
			:data="rows"
			:caption="$i18n( 'neowiki-special-layouts' ).text()"
			:pending="listState === 'loading'"
			:paginate="listState !== 'failed' || lastOffset > 0"
			:server-pagination="true"
			:total-rows="totalRows"
			:pagination-size-default="paginationSizeOptions[ 0 ].value"
			:pagination-size-options="paginationSizeOptions"
			@load-more="onLoadMore"
		>
			<template #header>
				<CdxButton
					v-if="canCreateLayouts"
					@click="isCreatorOpen = true"
				>
					<CdxIcon :icon="cdxIconAdd" />
					{{ $i18n( 'neowiki-layout-creator-button' ).text() }}
				</CdxButton>
			</template>

			<template #item-name="{ item }">
				<a :href="layoutUrl( item )">{{ item }}</a>
			</template>

			<template #item-description="{ item }">
				<span
					v-if="!item"
					class="ext-neowiki-layouts-page__empty-value"
				>-</span>
				<template v-else>
					{{ item }}
				</template>
			</template>

			<template #item-schema="{ item }">
				<a :href="schemaUrl( item )">{{ item }}</a>
			</template>

			<template #item-actions="{ row }">
				<span
					v-if="canEditLayouts"
					class="ext-neowiki-layouts-page__actions"
				>
					<CdxButton
						weight="quiet"
						:aria-label="$i18n( 'neowiki-edit-layout' ).text()"
						:title="$i18n( 'neowiki-edit-layout' ).text()"
						@click="openEditor( row.name )"
					>
						<CdxIcon :icon="cdxIconEdit" />
					</CdxButton>
					<CdxButton
						weight="quiet"
						action="destructive"
						:aria-label="$i18n( 'neowiki-layout-delete' ).text()"
						:title="$i18n( 'neowiki-layout-delete' ).text()"
						@click="confirmDelete( row.name )"
					>
						<CdxIcon :icon="cdxIconTrash" />
					</CdxButton>
				</span>
			</template>

			<template #empty-state>
				<!-- Codex also shows the empty state while the first rows load, and clips the loading bar without it. -->
				<template v-if="listState !== 'loading'">
					{{ $i18n( 'neowiki-layouts-empty' ).text() }}
				</template>
			</template>

			<template
				v-if="listState === 'failed'"
				#tbody
			>
				<tbody>
					<tr>
						<td :colspan="columns.length">
							<CdxMessage
								type="error"
								:inline="true"
							>
								{{ $i18n( 'neowiki-layouts-load-error' ).text() }}
							</CdxMessage>
						</td>
					</tr>
				</tbody>
			</template>
		</CdxTable>

		<LayoutCreatorDialog
			v-if="canCreateLayouts"
			:open="isCreatorOpen"
			:on-save="handleCreateLayout"
			@update:open="isCreatorOpen = $event"
			@created="fetchLayouts( 0, pageSize )"
		/>

		<LayoutEditorDialog
			v-if="canEditLayouts && editingLayout !== null"
			:open="isEditorOpen"
			:initial-layout="editingLayout"
			:on-save="handleSaveLayout"
			@saved="onLayoutSaved"
			@update:open="onEditorOpenChange"
		/>

		<DeletePageDialog
			:open="isDeleteConfirmOpen"
			:page-title="`Layout:${ deletingLayoutName }`"
			:display-name="deletingLayoutName"
			:type-label="$i18n( 'neowiki-layout-noun' ).text()"
			@update:open="isDeleteConfirmOpen = $event"
			@deleted="onLayoutDeleted"
		/>
	</div>
</template>

<script setup lang="ts">
import { ref, shallowRef, onMounted, nextTick } from 'vue';
import { CdxButton, CdxIcon, CdxMessage, CdxTable } from '@wikimedia/codex';
import type { TableColumn } from '@wikimedia/codex';
import { cdxIconAdd, cdxIconEdit, cdxIconTrash } from '@wikimedia/codex-icons';
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { useCursorPagination } from '@/composables/useCursorPagination.ts';
import { useLayoutPermissions } from '@/composables/useLayoutPermissions.ts';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { useLayoutStore } from '@/stores/LayoutStore.ts';
import { Layout } from '@/domain/Layout.ts';
import LayoutCreatorDialog from './LayoutCreatorDialog.vue';
import LayoutEditorDialog from '@/components/LayoutEditor/LayoutEditorDialog.vue';
import DeletePageDialog from '@/components/common/DeletePageDialog.vue';

const paginationSizeOptions: { value: number }[] = [
	{ value: 10 },
	{ value: 20 },
	{ value: 50 }
];

// Numbers the listings asked for, so one answered after a later one cannot replace its newer list.
let listingSequence = 0;
const listState = ref<'loading' | 'loaded' | 'failed'>( 'loading' );
const isCreatorOpen = ref( false );
const pageSize = ref( paginationSizeOptions[ 0 ].value );
const lastOffset = ref( 0 );
// Undefined while the end of the listing is unknown, which keeps CdxTable in its indeterminate
// pagination. Once a response carries a null cursor the exact count is known, and the table needs
// it: its indeterminate next-button heuristic (a short page) misses a listing that ends exactly on
// a page boundary. The count covers only rows this client has itself paged through, so it reveals
// nothing the row listing did not already.
const totalRows = ref<number | undefined>( undefined );
const { cursorFor, recordNextCursor } = useCursorPagination();
const { canCreateLayouts, canEditLayout: canEditLayouts, checkCreatePermission, checkEditPermission } = useLayoutPermissions();
const layoutStore = useLayoutStore();
const layoutRepo = NeoWikiServices.getLayoutRepository();

const isEditorOpen = ref( false );
const editingLayout = shallowRef<Layout | null>( null );

const isDeleteConfirmOpen = ref( false );
const deletingLayoutName = ref( '' );

interface LayoutRow {
	name: string;
	schema: string;
	type: string;
	description: string;
}

const rows = ref<LayoutRow[]>( [] );

const columns: TableColumn[] = [
	{
		id: 'name',
		label: mw.msg( 'neowiki-layouts-column-name' )
	},
	{
		id: 'schema',
		label: mw.msg( 'neowiki-layouts-column-schema' )
	},
	{
		id: 'type',
		label: mw.msg( 'neowiki-layouts-column-type' )
	},
	{
		id: 'description',
		label: mw.msg( 'neowiki-layouts-column-description' )
	},
	{
		id: 'actions',
		label: ''
	}
];

function layoutUrl( name: string ): string {
	return mw.util.getUrl( `Layout:${ name }` );
}

function schemaUrl( name: string ): string {
	return mw.util.getUrl( `Schema:${ name }` );
}

interface LayoutSummary {
	name: string;
	schema: string;
	type: string;
	description: string;
	ruleCount: number;
}

async function fetchLayouts( offset: number, limit: number ): Promise<void> {
	const sequence = ++listingSequence;
	listState.value = 'loading';
	pageSize.value = limit;
	lastOffset.value = offset;

	const cursor = cursorFor( offset );
	const cursorParam = cursor === null ? '' : `&cursor=${ encodeURIComponent( cursor ) }`;
	const restApiUrl = NeoWikiExtension.getInstance().getMediaWiki().util.wikiScript( 'rest' );
	const httpClient = NeoWikiExtension.getInstance().newHttpClient();

	try {
		const response = await httpClient.get(
			`${ restApiUrl }/neowiki/v0/layouts?limit=${ limit }${ cursorParam }`
		);

		if ( !response.ok ) {
			throw new Error( `Error fetching layouts: HTTP ${ response.status }` );
		}

		const result: { layouts: LayoutSummary[]; nextCursor: string | null } = await response.json();

		if ( sequence !== listingSequence ) {
			return;
		}

		rows.value = result.layouts.map( ( summary ) => ( {
			name: summary.name,
			schema: summary.schema,
			type: summary.type,
			description: summary.description
		} ) );

		recordNextCursor( offset, limit, result.nextCursor );
		totalRows.value = result.nextCursor === null ? offset + result.layouts.length : undefined;
		listState.value = 'loaded';
	} catch ( error ) {
		if ( sequence !== listingSequence ) {
			return;
		}

		console.error( 'Failed to load layouts:', error );
		rows.value = [];
		totalRows.value = undefined;
		listState.value = 'failed';
	}
}

function onLoadMore( offset: number, limit: number ): void {
	fetchLayouts( offset, limit );
}

async function openEditor( layoutName: string ): Promise<void> {
	try {
		editingLayout.value = null;
		await nextTick();

		const [ layout ] = await Promise.all( [
			layoutRepo.getLayout( layoutName ),
			fetchLayouts( lastOffset.value, pageSize.value )
		] );

		editingLayout.value = layout;
		isEditorOpen.value = true;
	} catch ( error ) {
		mw.notify(
			error instanceof Error ? error.message : String( error ),
			{ type: 'error' }
		);
	}
}

const handleSaveLayout = async ( updatedLayout: Layout, comment: string ): Promise<void> => {
	await layoutStore.saveLayout( updatedLayout, comment );
};

const handleCreateLayout = async ( layout: Layout, comment: string ): Promise<void> => {
	await layoutStore.saveLayout( layout, comment );
};

function onLayoutSaved(): void {
	fetchLayouts( lastOffset.value, pageSize.value );
}

function onEditorOpenChange( value: boolean ): void {
	isEditorOpen.value = value;
	if ( !value ) {
		editingLayout.value = null;
	}
}

function confirmDelete( layoutName: string ): void {
	deletingLayoutName.value = layoutName;
	isDeleteConfirmOpen.value = true;
}

function onLayoutDeleted(): void {
	layoutStore.removeLayout( deletingLayoutName.value );
	fetchLayouts( lastOffset.value, pageSize.value );
}

onMounted( async () => {
	await checkCreatePermission();
	await checkEditPermission( '' );
	await fetchLayouts( 0, paginationSizeOptions[ 0 ].value );
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-layouts-page {
	max-width: 64rem;

	&__empty-value {
		color: @color-subtle;
		user-select: none;
	}

	&__actions {
		display: inline-flex;
		gap: @spacing-25;
	}
}
</style>
