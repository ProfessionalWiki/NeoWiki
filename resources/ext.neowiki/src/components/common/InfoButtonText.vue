<template>
	<span class="ext-neowiki-info-button-text">{{ props.text }}</span>
</template>

<script setup lang="ts">
/**
 * An InfoButton's text in the description slot of the field it sits beside, out of sight: screen readers then hear it
 * with the field, which the editors focus and form navigation reaches without passing the button.
 */
const props = defineProps<{
	text: string;
}>();
</script>

<style lang="less">
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-info-button-text {
	.ext-neowiki-visually-hidden();
}
</style>
