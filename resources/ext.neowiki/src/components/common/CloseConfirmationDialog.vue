<template>
	<!-- Mounted only while it asks: Codex stacks dialogs in mount order, so one kept mounted with its
		host would open behind whatever the host opened later. Costs the fade Vue skips on unmount. -->
	<CdxDialog
		v-if="open"
		:open="true"
		class="ext-neowiki-ui"
		:title="$i18n( 'neowiki-close-confirmation-title' ).text()"
		:stacked-actions="true"
		:primary-action="primaryAction"
		:default-action="defaultAction"
		@update:open="onUpdateOpen"
		@primary="$emit( 'discard' )"
		@default="$emit( 'keep-editing' )"
	>
		<template #header>
			<DialogHeader
				ref="header"
				:title="$i18n( 'neowiki-close-confirmation-title' ).text()"
				:use-close-button="true"
				@close="onUpdateOpen( false )"
			/>
		</template>

		{{ $i18n( 'neowiki-close-confirmation-message' ).text() }}
	</CdxDialog>
</template>

<script setup lang="ts">
import { ref, watch, type ComponentPublicInstance } from 'vue';
import { CdxDialog } from '@wikimedia/codex';
import DialogHeader from '@/components/common/DialogHeader.vue';
import type { PrimaryDialogAction, DialogAction } from '@wikimedia/codex';
import { useDialogStack } from '@/composables/useDialogStack.ts';
import { focusOnceDialogOpens } from '@/codex/dialogFirstFocus.ts';

const props = defineProps<{
	open: boolean;
}>();

useDialogStack( () => props.open );

const emit = defineEmits<{
	'discard': [];
	'keep-editing': [];
}>();

const primaryAction: PrimaryDialogAction = {
	label: mw.msg( 'neowiki-close-confirmation-discard' ),
	actionType: 'destructive'
};

const defaultAction: DialogAction = {
	label: mw.msg( 'neowiki-close-confirmation-keep-editing' )
};

const header = ref<ComponentPublicInstance | null>( null );

// On keeping the edits, the least destructive action, rather than on nothing visible: the body holds no control for
// Codex to focus.
watch( () => props.open, ( isOpen ) => {
	if ( isOpen ) {
		focusOnceDialogOpens( () => {
			( header.value?.$el as HTMLElement | undefined )?.closest( '.cdx-dialog' )
				?.querySelector<HTMLElement>( '.cdx-dialog__footer__default-action' )?.focus();
		} );
	}
} );

function onUpdateOpen( value: boolean ): void {
	if ( !value ) {
		emit( 'keep-editing' );
	}
}
</script>
