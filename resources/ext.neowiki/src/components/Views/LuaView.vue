<template>
	<div class="ext-neowiki-lua-view">
		<CdxMessage
			v-if="failed"
			type="error"
			:inline="true"
		>
			{{ $i18n( 'neowiki-lua-view-render-error' ).text() }}
		</CdxMessage>
		<!-- eslint-disable vue/no-v-html -- the wiki's parser rendered and sanitized it, as on a page -->
		<div
			v-else
			ref="content"
			v-html="html"
		/>
		<!-- eslint-enable vue/no-v-html -->
	</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { CdxMessage } from '@wikimedia/codex';
import type { ViewProps } from '@/components/Views/ViewContract.ts';
import type { RenderedLuaView } from '@/application/LuaViewPreviewer.ts';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import type { Layout } from '@/domain/Layout.ts';
import { useLayoutStore } from '@/stores/LayoutStore.ts';

// Edits come in bursts, as while a property is dragged along the list: the module runs once they pause.
const EDIT_PAUSE_MS = 300;

const props = defineProps<ViewProps>();

const previewer = NeoWikiServices.getLuaViewPreviewer();
const layoutStore = useLayoutStore();
const html = ref( '' );
const failed = ref( false );
const content = ref<HTMLElement | null>( null );

let pause: ReturnType<typeof setTimeout> | undefined;
let latestRequest = 0;

const layout = computed( (): Layout | undefined =>
	props.layout ?? ( props.layoutName ? layoutStore.getLayout( props.layoutName ) : undefined ) );

render();

watch( [ layout, () => props.subjectId ], () => {
	clearTimeout( pause );
	pause = setTimeout( render, EDIT_PAUSE_MS );
} );

onBeforeUnmount( () => clearTimeout( pause ) );

async function render(): Promise<void> {
	if ( layout.value === undefined ) {
		return;
	}

	const request = ++latestRequest;
	let view: RenderedLuaView;

	try {
		view = await previewer.preview( layout.value, props.subjectId );
	} catch ( error ) {
		if ( request === latestRequest ) {
			console.warn( 'NeoWiki: could not render a Lua View:', error );
			failed.value = true;
		}
		return;
	}

	if ( request !== latestRequest ) {
		return;
	}

	mw.loader.load( [ ...view.modules, ...view.moduleStyles ] );
	html.value = view.html;
	failed.value = false;
	await nextTick();
	announceContent();
}

// As on a page, where MediaWiki and gadgets set up such things as sortable tables and collapsible blocks.
function announceContent(): void {
	if ( content.value !== null ) {
		mw.hook( 'wikipage.content' ).fire( $( content.value ) );
	}
}

</script>
