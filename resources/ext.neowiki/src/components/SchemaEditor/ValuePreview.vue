<template>
	<div
		class="ext-neowiki-value-preview"
		role="group"
		:aria-label="$i18n( 'neowiki-property-editor-preview' ).text()"
	>
		<StatementDisplay
			:value="exampleValue"
			:property="property"
		/>
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { PropertyDefinition } from '@/domain/PropertyDefinition';
import type { Value } from '@/domain/Value';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import StatementDisplay from '@/components/Value/StatementDisplay.vue';

const props = defineProps<{
	property: PropertyDefinition;
}>();

const propertyTypeRegistry = NeoWikiServices.getPropertyTypeRegistry();

const exampleValue = computed( (): Value => propertyTypeRegistry.getType( props.property.type ).getExampleValue( props.property ) );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

/* On the page's own background, as pages show the value. Its height comes from the value, which can run to several
	lines. */
.ext-neowiki-value-preview {
	padding: @spacing-150 @spacing-75;
	border: @border-width-base @border-style-base @border-color-muted;
	border-radius: @border-radius-base;
	background-color: @background-color-base;
	text-align: center;
	overflow-wrap: anywhere;
}
</style>
