<template>
	<div class="ext-neowiki-bundle-summary">
		<div class="ext-neowiki-bundle-summary__title">
			<a
				v-if="href !== null"
				class="ext-neowiki-bundle-summary__name"
				:href="href"
			>{{ name }}</a>
			<span
				v-else
				class="ext-neowiki-bundle-summary__name"
			>{{ name }}</span>
			<span
				v-if="version !== ''"
				class="ext-neowiki-bundle-summary__version"
			>{{ version }}</span>
		</div>
		<div
			v-if="detail !== ''"
			class="ext-neowiki-bundle-summary__detail"
		>
			{{ detail }}
		</div>
	</div>
</template>

<script setup lang="ts">
defineProps<{
	name: string;
	/** Of the bundle's page; null for a bundle without one. */
	href: string | null;
	/** Shown beside the name; empty for none. */
	version: string;
	/** The line under the name; empty for none. */
	detail: string;
}>();
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-bundle-summary {
	&__title {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: @spacing-50;
	}

	&__name {
		font-weight: @font-weight-bold;
	}

	&__version,
	&__detail {
		color: @color-subtle;
	}
}
</style>
