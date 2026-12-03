<template>
	<CdxField
		class="ext-neowiki-subjects-are-controlled-input"
		:hide-label="true"
	>
		<CdxCheckbox
			:model-value="modelValue"
			:disabled="!canEditControlledSubjects"
			@update:model-value="emit( 'update:modelValue', $event )"
		>
			{{ $i18n( 'neowiki-schema-editor-controlled' ).text() }}
			<InfoButtonSpace />
			<template #description>
				{{ $i18n( canEditControlledSubjects ?
					'neowiki-schema-editor-controlled-help' :
					'neowiki-schema-editor-controlled-denied' ).text() }}
				<InfoButtonText :text="$i18n( 'neowiki-schema-editor-controlled-info' ).text()" />
			</template>
		</CdxCheckbox>
		<InfoButton
			:field-label="$i18n( 'neowiki-schema-editor-controlled' ).text()"
			:name="$i18n( 'neowiki-schema-editor-controlled-info-label' ).text()"
			:text="$i18n( 'neowiki-schema-editor-controlled-info' ).text()"
		/>
	</CdxField>
</template>

<script setup lang="ts">
import { CdxCheckbox, CdxField } from '@wikimedia/codex';
import InfoButton from '@/components/common/InfoButton.vue';
import InfoButtonSpace from '@/components/common/InfoButtonSpace.vue';
import InfoButtonText from '@/components/common/InfoButtonText.vue';
import { useControlledSubjectRight } from '@/composables/useControlledSubjectRight.ts';

defineProps<{
	modelValue: boolean;
}>();

const emit = defineEmits<{
	'update:modelValue': [ value: boolean ];
}>();

const { canEditControlledSubjects } = useControlledSubjectRight();
</script>
