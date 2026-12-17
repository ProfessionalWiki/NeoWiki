<template>
	<teleport v-if="opening" to="body">
		<CdxProgressBar
			class="ext-neowiki-editor-opening-bar"
			inline
			:aria-label="$i18n( 'neowiki-editor-opening' ).text()"
		/>
	</teleport>
</template>

<script setup lang="ts">
import { CdxProgressBar } from '@wikimedia/codex';
import { editorOpening } from '@/presentation/EditorOpening.ts';

const opening = editorOpening.inProgress;
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

// Across the top of the window, which the viewer sees wherever they have scrolled to.
.ext-neowiki-editor-opening-bar {
	position: fixed;
	inset-block-start: 0;
	inset-inline-start: 0;
	z-index: @z-index-fixed;
}
</style>
