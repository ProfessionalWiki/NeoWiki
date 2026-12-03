<template>
	<CdxField :is-fieldset="true">
		<template #label>
			{{ $i18n( 'neowiki-display-attribute-edtf-show-as' ).text() }}
		</template>
		<CdxRadio
			v-for="choice in EDTF_SHOW_AS"
			:key="choice"
			:model-value="showAs"
			:input-value="choice"
			:name="radioName"
			@update:model-value="choose"
		>
			{{ $i18n( LABELS[ choice ] ).text() }}
		</CdxRadio>
	</CdxField>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { CdxField, CdxRadio, useGeneratedId } from '@wikimedia/codex';
import { EDTF_SHOW_AS, type EdtfProperty, type EdtfShowAs, showAsOf } from '@/domain/propertyTypes/Edtf.ts';
import type { DisplayAttributesEditorEmits, DisplayAttributesEditorProps } from './DisplayAttributesEditorContract.ts';

type EdtfDisplayAttributes = { showAs?: EdtfShowAs };

const LABELS: Record<EdtfShowAs, string> = {
	words: 'neowiki-display-attribute-edtf-show-as-words',
	edtf: 'neowiki-display-attribute-edtf-show-as-edtf',
	edtfAndWords: 'neowiki-display-attribute-edtf-show-as-edtf-and-words'
};

const props = defineProps<DisplayAttributesEditorProps<EdtfProperty, EdtfDisplayAttributes>>();
const emit = defineEmits<DisplayAttributesEditorEmits<EdtfDisplayAttributes>>();

const radioName = useGeneratedId( 'ext-neowiki-edtf-show-as' );

const showAs = computed( (): EdtfShowAs => showAsOf( { showAs: props.displayAttributes.showAs ?? props.property.showAs } ) );

// A Layout that picks what its Schema shows goes on following it, and a Schema keeps nothing for the default.
function choose( choice: EdtfShowAs ): void {
	emit( 'update:displayAttributes', { showAs: choice === showAsOf( props.property ) ? undefined : choice } );
}
</script>
