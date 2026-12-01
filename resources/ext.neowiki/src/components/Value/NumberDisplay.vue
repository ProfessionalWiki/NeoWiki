<template>
	<div>
		{{ value }}
	</div>
</template>

<script setup lang="ts">
import { ValueType } from '@/domain/Value.ts';
import { computed } from 'vue';
import { formatNumberForDisplay, NumberProperty } from '@/domain/propertyTypes/Number.ts';
import { ValueDisplayProps } from '@/components/Value/ValueDisplayContract.ts';

const props = defineProps<ValueDisplayProps<NumberProperty>>();

const value = computed( (): string => {
	if ( props.value.type !== ValueType.Number ) {
		return '';
	}

	return formatNumberForDisplay( props.value.number, props.property.precision );
} );
</script>
