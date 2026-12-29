<template>
	<CdxMessage
		class="ext-neowiki-unread-catalogs"
		type="warning"
	>
		<p
			v-for="catalog in unreadable"
			:key="catalog.url"
		>
			{{ catalog.reason }}
		</p>
		<slot />
		<CdxButton @click="emit( 'retry' )">
			{{ $i18n( 'neowiki-bundle-catalog-retry' ).text() }}
		</CdxButton>
	</CdxMessage>
</template>

<script setup lang="ts">
import { CdxButton, CdxMessage } from '@wikimedia/codex';
import type { Catalogs } from '../persistence/catalogFile.ts';

defineProps<{
	unreadable: Catalogs[ 'unreadable' ];
}>();

const emit = defineEmits<{
	retry: [];
}>();
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-unread-catalogs {
	margin-bottom: @spacing-100;

	& p {
		margin: 0 0 @spacing-50;
	}
}
</style>
