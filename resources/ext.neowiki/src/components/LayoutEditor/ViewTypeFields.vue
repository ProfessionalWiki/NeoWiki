<template>
	<div class="ext-neowiki-view-type-fields">
		<CdxField>
			<CdxSelect
				:selected="viewType"
				:menu-items="menuItems"
				@update:selected="emit( 'update:viewType', String( $event ) )"
			/>
			<template #label>
				{{ $i18n( 'neowiki-layout-editor-view-type' ).text() }}
			</template>
		</CdxField>

		<CdxField
			v-if="viewType === LUA_VIEW_TYPE"
			:status="moduleError ? 'error' : 'default'"
			:messages="moduleError ? { error: moduleError } : {}"
		>
			<LuaModulePicker
				:model-value="module"
				@update:model-value="emit( 'update:module', $event )"
				@update:module-found="emit( 'update:moduleFound', $event )"
			/>
			<template #label>
				{{ $i18n( 'neowiki-layout-lua-module-field' ).text() }}
			</template>
		</CdxField>
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { CdxField, CdxSelect } from '@wikimedia/codex';
import type { MenuItemData } from '@wikimedia/codex';
import { LUA_VIEW_TYPE } from '@/presentation/viewTypeChoices.ts';
import LuaModulePicker from './LuaModulePicker.vue';

const props = defineProps<{
	viewType: string;
	viewTypes: string[];
	module: string;
	moduleError: string;
}>();

const emit = defineEmits<{
	'update:viewType': [ viewType: string ];
	'update:module': [ module: string ];
	'update:moduleFound': [ found: boolean ];
}>();

const menuItems = computed( (): MenuItemData[] =>
	props.viewTypes.map( ( viewType ) => ( { label: viewType, value: viewType } ) ) );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

// Spaced from the field before it as Codex spaces fields, which also spaces the two inside.
.ext-neowiki-view-type-fields:not( :first-child ) {
	margin-block-start: @spacing-100;
}
</style>
