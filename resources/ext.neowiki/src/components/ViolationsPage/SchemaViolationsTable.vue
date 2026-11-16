<template>
	<CdxTable
		class="ext-neowiki-schema-violations-table"
		:columns="columns"
		:data="violations"
		:caption="$i18n( 'neowiki-violations-schemas' ).text()"
	>
		<template #item-schema="{ row }">
			<SchemaNameDisplay
				:schema-name="row.schema"
				:display-name="schemaDisplayNameOf( row.schema, row.schemaLabels )"
			/>
		</template>

		<template #item-property="{ row }">
			{{ row.propertyName }}
		</template>

		<template #item-problem="{ row }">
			<ViolationProblem
				severity="error"
				:text="schemaViolationProblem( row )"
			/>
		</template>
	</CdxTable>
</template>

<script setup lang="ts">
import { CdxTable } from '@wikimedia/codex';
import SchemaNameDisplay from '@/components/common/SchemaNameDisplay.vue';
import ViolationProblem from './ViolationProblem.vue';
import type { ListedSchemaViolation } from '@/application/ViolationLookup.ts';
import { schemaDisplayNameOf } from '@/presentation/schemaDisplayName.ts';
import { schemaViolationColumns, schemaViolationProblem } from '@/presentation/violationTable.ts';

defineProps<{
	violations: ListedSchemaViolation[];
}>();

const columns = schemaViolationColumns();
</script>
