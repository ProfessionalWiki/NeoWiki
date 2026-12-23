<template>
	<CdxProgressBar
		v-if="opening"
		class="ext-neowiki-editor-opening-bar"
		inline
		:aria-label="$i18n( 'neowiki-editor-opening' ).text()"
	/>
</template>

<script setup lang="ts">
import { CdxProgressBar } from '@wikimedia/codex';
import { editorOpening } from '@/presentation/EditorOpening.ts';

const opening = editorOpening.inProgress;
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
