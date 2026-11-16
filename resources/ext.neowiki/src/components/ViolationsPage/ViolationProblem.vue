<template>
	<span class="ext-neowiki-violation-problem">
		<CdxIcon
			class="ext-neowiki-violation-problem__icon"
			:class="`ext-neowiki-violation-problem__icon--${ severity }`"
			:icon="severity === 'error' ? cdxIconError : cdxIconAlert"
			:icon-label="$i18n( severity === 'error' ? 'neowiki-severity-error' : 'neowiki-severity-warning' ).text()"
			size="small"
		/>
		<span>{{ text }}</span>
	</span>
</template>

<script setup lang="ts">
import { CdxIcon } from '@wikimedia/codex';
import { cdxIconAlert, cdxIconError } from '@wikimedia/codex-icons';
import type { Severity } from '@/domain/Severity.ts';

defineProps<{
	severity: Severity;
	text: string;
}>();
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-violation-problem {
	display: flex;
	gap: @spacing-50;

	&__icon {
		flex-shrink: 0;
		// Sits on the first line of text, which can wrap.
		align-self: flex-start;
		margin-top: @spacing-12;

		&--error {
			color: @color-error;
		}

		&--warning {
			color: @color-warning;
		}
	}
}
</style>
