<template>
	<span class="ext-neowiki-stored-as">
		<span class="ext-neowiki-stored-as__text">{{ storedText }}</span>
		<CdxButton
			v-if="alternativeLabel !== null"
			class="ext-neowiki-stored-as__alternative"
			weight="quiet"
			action="progressive"
			@mousedown.prevent
			@click="emit( 'take-alternative' )"
		>
			{{ alternativeLabel }}
		</CdxButton>
	</span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { CdxButton } from '@wikimedia/codex';
import { formatDateForDisplay } from '@/domain/propertyTypes/dateText.ts';
import { userDateFormat } from '@/presentation/userDateFormat.ts';

/**
 * The form a date field's text is stored as, for checking and copying, and the other date the
 * text can be read as, where it reads two ways, to take instead.
 */
const props = defineProps<{ stored: string; alternative?: string }>();

const emit = defineEmits<{
	'take-alternative': [];
}>();

const dateFormat = userDateFormat();

const storedText = computed<string>( () => mw.message( 'neowiki-date-input-stored-as', props.stored ).text() );

const alternativeLabel = computed<string | null>( () =>
	props.alternative === undefined ?
		null :
		mw.message( 'neowiki-date-input-alternative', formatDateForDisplay( props.alternative, dateFormat ) ).text()
);
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-stored-as {
	/* Its parts lay out in the footer they are put in, as the footer's own items. */
	display: contents;

	&__text {
		font-family: @font-family-monospace;
		user-select: all;
	}
}
</style>
