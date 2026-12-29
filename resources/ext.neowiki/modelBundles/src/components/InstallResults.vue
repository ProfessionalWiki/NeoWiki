<template>
	<div class="ext-neowiki-install-results">
		<CdxMessage :type="line.type">
			{{ line.text }}
			<span
				v-if="line.note !== null"
				class="ext-neowiki-install-results__note"
			>
				{{ line.note }}
			</span>
			<ul
				v-if="unwritten.length > 0"
				class="ext-neowiki-install-results__failures"
			>
				<li
					v-for="itemOutcome in unwritten"
					:key="itemOutcome.item.id"
				>
					{{ itemName( itemOutcome.item ) }}
					<span class="ext-neowiki-install-results__type">{{ $i18n( TYPE_NOUNS[ itemOutcome.item.type ] ).text() }}</span>
					<span class="ext-neowiki-install-results__reason">{{ reasonText( itemOutcome ) }}</span>
				</li>
			</ul>
		</CdxMessage>
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { CdxMessage } from '@wikimedia/codex';
import type { InstallPlan } from '../application/installPlan.ts';
import type { InstallOutcome, ItemOutcome } from '../application/installRun.ts';
import { itemName, resultLine } from '../presentation/bundleItems.ts';

const props = defineProps<{
	plan: InstallPlan;
	outcome: InstallOutcome;
}>();

const TYPE_NOUNS = {
	schema: 'neowiki-schema-noun',
	layout: 'neowiki-layout-noun',
	mapping: 'neowiki-mapping-noun',
	subject: 'neowiki-bundle-subject-noun'
} as const;

const line = computed( () => resultLine( props.plan, props.outcome ) );
// A kept item is listed with what failed, so its reason says it was kept on purpose.
function reasonText( itemOutcome: ItemOutcome ): string {
	return itemOutcome.result === 'kept' ? mw.msg( 'neowiki-bundle-result-kept', itemOutcome.reason ?? '' ) : itemOutcome.reason ?? '';
}

const unwritten = computed( () => props.outcome.items.filter( ( itemOutcome ) => itemOutcome.result === 'failed' || itemOutcome.result === 'kept' ) );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-install-results {
	&__note {
		display: block;
	}

	&__failures {
		margin: @spacing-50 0 0 @spacing-125;
	}

	&__type {
		margin-inline-start: @spacing-25;
		color: @color-subtle;
	}

	&__reason {
		display: block;
	}
}
</style>
