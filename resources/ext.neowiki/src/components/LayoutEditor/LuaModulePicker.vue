<template>
	<CdxLookup
		v-if="ready"
		v-model:selected="selectedModule"
		:input-value="props.modelValue"
		:menu-items="menuItems"
		@update:input-value="emit( 'update:modelValue', String( $event ) )"
		@input="onInput"
	>
		<template #no-results>
			{{ $i18n( 'neowiki-layout-lua-module-no-results' ).text() }}
		</template>
	</CdxLookup>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { CdxLookup } from '@wikimedia/codex';
import type { MenuItemData } from '@wikimedia/codex';
import { NeoWikiServices } from '@/NeoWikiServices.ts';

const SUGGESTION_LIMIT = 10;
const SEARCH_DELAY_MS = 300;

// A name typed is taken as it stands, also one no module has yet.
const props = defineProps<{
	modelValue: string;
}>();

const emit = defineEmits<{
	'update:modelValue': [ module: string ];
}>();

const moduleSearch = NeoWikiServices.getLuaViewModuleSearch();

const ready = ref( false );
const selectedModule = ref<string | null>( null );
const modules = ref<string[]>( [] );
let latestSearch = 0;
let searchTimer: ReturnType<typeof setTimeout> | undefined;

const menuItems = computed( (): MenuItemData[] =>
	modules.value.map( ( module ) => ( { label: module, value: module } ) ) );

function onInput( text: string ): void {
	clearTimeout( searchTimer );
	searchTimer = setTimeout( () => search( text ), SEARCH_DELAY_MS );
}

onBeforeUnmount( () => clearTimeout( searchTimer ) );

async function search( text: string ): Promise<void> {
	const request = ++latestSearch;
	let found: string[] = [];

	try {
		found = await moduleSearch.searchLuaViewModules( text, SUGGESTION_LIMIT );
	} catch ( error ) {
		console.warn( 'NeoWiki: could not search the Lua modules:', error );
	}

	if ( request === latestSearch ) {
		modules.value = found;
	}
}

// Codex opens the menu of an empty field on focus only when it was created with items, so the field comes into
// being once the suggestions for what it holds have arrived.
search( props.modelValue ).then( () => {
	ready.value = true;
} );
</script>
