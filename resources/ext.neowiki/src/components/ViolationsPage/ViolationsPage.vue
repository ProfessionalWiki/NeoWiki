<template>
	<div class="ext-neowiki-violations-page">
		<SchemaViolationsTable
			v-if="schemaViolations.length > 0"
			:violations="schemaViolations"
		/>
		<ViolationsTable
			:initial-schema="initialSchema"
			:show-caption="schemaViolations.length > 0"
			@update:schema="showSchemaInUrl"
		/>
	</div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import SchemaViolationsTable from './SchemaViolationsTable.vue';
import ViolationsTable from './ViolationsTable.vue';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import type { ListedSchemaViolation } from '@/application/ViolationLookup.ts';

defineProps<{
	initialSchema: string | null;
}>();

const lookup = NeoWikiServices.getViolationLookup();
const schemaViolations = ref<ListedSchemaViolation[]>( [] );

// Replaced rather than pushed: the menu is a filter, not a step the Back button should undo.
function showSchemaInUrl( schema: string | null ): void {
	window.history.replaceState(
		window.history.state,
		'',
		mw.util.getUrl( schema === null ? 'Special:Violations' : `Special:Violations/${ schema }` )
	);
}

onMounted( async () => {
	try {
		schemaViolations.value = await lookup.getSchemaViolations();
	} catch ( error ) {
		mw.notify( error instanceof Error ? error.message : String( error ), { type: 'error' } );
	}
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-violations-page {
	display: flex;
	flex-direction: column;
	gap: @spacing-150;
}
</style>
