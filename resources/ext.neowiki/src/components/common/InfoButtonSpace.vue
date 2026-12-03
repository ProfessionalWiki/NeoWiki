<template>
	<span class="ext-neowiki-info-button-space" />
</template>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

/* The room of Codex's small icon in the line, aligned as Codex aligns one. The InfoButton is centred on it and reaches
	into the spaces either side. */
.ext-neowiki-info-button-space {
	display: inline-block;
	width: @size-icon-small;
	height: @size-icon-small;
	vertical-align: text-bottom;
}
</style>
