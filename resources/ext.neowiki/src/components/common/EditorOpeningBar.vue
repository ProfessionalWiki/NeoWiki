<template>
	<CdxProgressBar
		v-if="shown"
		class="ext-neowiki-editor-opening-bar"
		inline
		:aria-label="$i18n( 'neowiki-editor-opening' ).text()"
	/>
</template>

<script setup lang="ts">
import { onScopeDispose, ref, watch } from 'vue';
import { CdxProgressBar } from '@wikimedia/codex';
import { editorOpening } from '@/presentation/EditorOpening.ts';

// An editor that opens sooner would only flash the bar before its dialog covers it.
const DELAY_MS = 300;

const shown = ref( false );
let showTimer: ReturnType<typeof setTimeout> | undefined;
let endTimer: ReturnType<typeof setTimeout> | undefined;

function end(): void {
	clearTimeout( showTimer );
	showTimer = undefined;
	shown.value = false;
}

watch( editorOpening.inProgress, ( opening ) => {
	clearTimeout( endTimer );

	if ( opening && showTimer === undefined ) {
		showTimer = setTimeout( () => {
			shown.value = true;
		}, DELAY_MS );
	} else if ( !opening ) {
		// Over only if nothing holds it by the next task: an editor whose code has just loaded holds the opening only
		// once it renders.
		endTimer = setTimeout( end );
	}
}, { immediate: true } );

onScopeDispose( () => {
	clearTimeout( endTimer );
	end();
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

// Across the top of the window, which the viewer sees wherever they have scrolled to, and above the dialogs, as an
// editor opened from one loads in front of it.
.ext-neowiki-editor-opening-bar {
	position: fixed;
	inset-block-start: 0;
	inset-inline-start: 0;
	z-index: @z-index-top;
}
</style>
