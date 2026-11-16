<template>
	<div
		class="ext-neowiki-violations-table"
		:class="{ 'ext-neowiki-violations-table--hidden-caption': !showCaption }"
	>
		<CdxTable
			ref="table"
			:columns="columns"
			:data="rows"
			:caption="$i18n( 'neowiki-violations-subjects' ).text()"
			:hide-caption="!showCaption"
			:pending="loading"
			:paginate="true"
			:server-pagination="true"
			:total-rows="totalRows"
			:pagination-size-default="PAGE_SIZES[ 0 ].value"
			:pagination-size-options="PAGE_SIZES"
			@load-more="fetchPage"
		>
			<template #header>
				<div class="ext-neowiki-violations-table__controls">
					<CdxSelect
						v-model:selected="schemaChoice"
						:menu-items="schemaMenuItems"
						:aria-label="$i18n( 'neowiki-subjects-schema-label' ).text()"
					/>
					<CdxSelect
						v-model:selected="severityChoice"
						:menu-items="SEVERITY_MENU_ITEMS"
						:aria-label="$i18n( 'neowiki-violations-severity-label' ).text()"
					/>
					<CdxSearchInput
						v-model="searchText"
						class="ext-neowiki-violations-table__search"
						:placeholder="$i18n( 'neowiki-subjects-search-placeholder' ).text()"
						:aria-label="$i18n( 'neowiki-subjects-search-placeholder' ).text()"
					/>
				</div>
			</template>

			<template #item-subject="{ row }">
				<SubjectSummaryCell
					column="name"
					:summary="row.subject"
				/>
			</template>

			<template #item-schema="{ row }">
				<SubjectSummaryCell
					column="schema"
					:summary="row.subject"
				/>
			</template>

			<template #item-property="{ row }">
				{{ violationPropertyName( row ) }}
			</template>

			<template #item-problem="{ row }">
				<ViolationProblem
					:severity="row.severity"
					:text="violationProblem( row )"
				/>
			</template>

			<!-- Kept while rows load, with only its text withheld: without it the loading bar has no row to show in. -->
			<template #empty-state>
				<template v-if="!loading">
					{{ emptyText }}
				</template>
			</template>
		</CdxTable>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue';
import { CdxSearchInput, CdxSelect, CdxTable } from '@wikimedia/codex';
import type { MenuItemData } from '@wikimedia/codex';
import SubjectSummaryCell from '@/components/SubjectsTable/SubjectSummaryCell.vue';
import ViolationProblem from './ViolationProblem.vue';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { useCursorPagination } from '@/composables/useCursorPagination.ts';
import { useSchemaStore } from '@/stores/SchemaStore.ts';
import { schemaNamerFor } from '@/presentation/schemaDisplayName.ts';
import { schemaMenuNames } from '@/presentation/subjectSummaryTable.ts';
import type { ListedViolation } from '@/application/ViolationLookup.ts';
import type { SchemaSummary } from '@/application/SchemaLookup.ts';
import type { Severity } from '@/domain/Severity.ts';
import {
	BOTH_SEVERITIES,
	severityMenuItems,
	severityOfChoice,
	violationColumns,
	violationProblem,
	violationPropertyName,
	violationsEmptyMessage,
	violationsFailureMessage
} from '@/presentation/violationTable.ts';

const props = withDefaults( defineProps<{
	/** The Schema the menu starts on; null starts on every Schema. */
	initialSchema?: string | null;
	/** Shown when the page lists more than this table, as it does when Schemas have Violations too. */
	showCaption?: boolean;
}>(), {
	initialSchema: null,
	showCaption: false
} );

const emit = defineEmits<{
	'update:schema': [ schema: string | null ];
}>();

const SEARCH_DELAY_MS = 300;
const PAGE_SIZES = [ { value: 10 }, { value: 20 }, { value: 50 } ];
const SEVERITY_MENU_ITEMS = severityMenuItems();
// CdxSelect needs a value for the "every Schema" item; no Schema has an empty name.
const ALL_SCHEMAS = '';

const lookup = NeoWikiServices.getViolationLookup();
const schemaStore = useSchemaStore();
const pagination = useCursorPagination();

const table = ref<InstanceType<typeof CdxTable> | null>( null );
const rows = ref<ListedViolation[]>( [] );
const loading = ref( true );
const failureText = ref<string | null>( null );
// Undefined while the end of the listing is unknown, which keeps the pager at "of many".
const totalRows = ref<number | undefined>( undefined );
const selectedSchema = ref<string | null>( props.initialSchema );
const selectedSeverity = ref<Severity | null>( null );
const searchText = ref( '' );
const appliedSearch = ref( '' );
const schemaSummaries = ref<SchemaSummary[]>( [] );
const schemaNamer = computed( () => schemaNamerFor( schemaSummaries.value ) );
let searchTimer: ReturnType<typeof setTimeout> | null = null;
let requestSequence = 0;

const columns = computed( () => violationColumns( { showSchema: selectedSchema.value === null } ) );

const schemaChoice = computed( {
	get: (): string => selectedSchema.value ?? ALL_SCHEMAS,
	set: ( value: string ): void => {
		selectedSchema.value = value === ALL_SCHEMAS ? null : value;
	}
} );

const severityChoice = computed( {
	get: (): string => selectedSeverity.value ?? BOTH_SEVERITIES,
	set: ( value: string ): void => {
		selectedSeverity.value = severityOfChoice( value );
	}
} );

const schemaMenuItems = computed( (): MenuItemData[] => [
	{ value: ALL_SCHEMAS, label: mw.msg( 'neowiki-subjects-all-schemas' ) },
	...schemaMenuNames( schemaSummaries.value.map( ( summary ) => summary.name ), selectedSchema.value, schemaNamer.value )
		.map( ( name ) => ( { value: name, label: schemaNamer.value( name ) } ) )
] );

const emptyText = computed( () => failureText.value ?? violationsEmptyMessage( appliedSearch.value ) );

async function fetchPage( offset: number, limit: number ): Promise<void> {
	// Rows no response led to, as Previous asks for after a page-size change: nothing resumes the listing there.
	if ( !pagination.hasCursorFor( offset ) ) {
		restart();
		return;
	}

	const sequence = ++requestSequence;
	loading.value = true;

	try {
		const result = await lookup.getViolations( {
			schema: selectedSchema.value,
			severity: selectedSeverity.value,
			search: appliedSearch.value,
			cursor: pagination.cursorFor( offset ),
			limit
		} );

		if ( sequence !== requestSequence ) {
			return;
		}

		rows.value = result.violations;
		failureText.value = null;
		pagination.recordNextCursor( offset, limit, result.nextCursor );
		totalRows.value = result.nextCursor === null ? offset + result.violations.length : undefined;
	} catch ( error ) {
		if ( sequence !== requestSequence ) {
			return;
		}

		rows.value = [];
		totalRows.value = 0;
		failureText.value = violationsFailureMessage( error, selectedSchema.value );
	}

	loading.value = false;
}

/**
 * Lists from the first page again. CdxTable keeps its page offset to itself, so the table is sent to its first page
 * by its own handler, which asks for that page through load-more.
 */
function restart(): void {
	pagination.reset();
	totalRows.value = undefined;
	table.value?.onFirst();
}

function clearSearchTimer(): void {
	if ( searchTimer !== null ) {
		clearTimeout( searchTimer );
		searchTimer = null;
	}
}

watch( searchText, ( text ) => {
	clearSearchTimer();
	searchTimer = setTimeout( () => {
		appliedSearch.value = text.trim();
	}, SEARCH_DELAY_MS );
} );

watch( selectedSchema, ( schema ) => emit( 'update:schema', schema ) );
watch( [ selectedSchema, selectedSeverity, appliedSearch ], restart );

onScopeDispose( clearSearchTimer );

onMounted( async () => {
	fetchPage( 0, PAGE_SIZES[ 0 ].value );

	try {
		schemaSummaries.value = await schemaStore.fetchAllSchemaSummaries();
	} catch ( error ) {
		mw.notify( error instanceof Error ? error.message : String( error ), { type: 'error' } );
	}
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-violations-table {
	// Starts the controls at the inline-start of the table header, as on Special:Subjects.
	&--hidden-caption {
		.cdx-table__header__caption {
			display: none;
		}

		.cdx-table__header__content {
			flex-grow: 1;
		}
	}

	&__controls {
		display: flex;
		flex-wrap: wrap;
		gap: @spacing-50;
		align-items: center;
	}

	&__search {
		min-width: 16rem;
	}
}
</style>
