<template>
	<!-- cdx-field class is used for spacing -->
	<div class="number-attributes cdx-field">
		<NeoNestedField :optional="true">
			<template #label>
				{{ $i18n( 'neowiki-property-editor-range' ).text() }}
			</template>

			<ConstraintField
				class="number-attributes__minimum"
				constraint="minimum"
				:label="$i18n( 'neowiki-property-editor-minimum' ).text()"
				:status="minimumMessage === null ? 'default' : 'error'"
				:messages="minimumMessage === null ? {} : { error: minimumMessage }"
			>
				<NeoNativeInput
					:model-value="minimumInput"
					input-type="number"
					@update:model-value="updateMinimum"
					@unparseable-change="minimumUnparseable = $event"
				/>
			</ConstraintField>

			<ConstraintField
				class="number-attributes__maximum"
				constraint="maximum"
				:label="$i18n( 'neowiki-property-editor-maximum' ).text()"
				:status="maximumMessage === null ? 'default' : 'error'"
				:messages="maximumMessage === null ? {} : { error: maximumMessage }"
			>
				<NeoNativeInput
					:model-value="maximumInput"
					input-type="number"
					@update:model-value="updateMaximum"
					@unparseable-change="maximumUnparseable = $event"
				/>
			</ConstraintField>
		</NeoNestedField>
	</div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { NumberProperty } from '@/domain/propertyTypes/Number.ts';
import { AttributesEditorEmits, AttributesEditorExposes, AttributesEditorProps } from '@/components/SchemaEditor/Property/AttributesEditorContract.ts';
import { minExceedsMax } from '@/components/SchemaEditor/Property/minExceedsMax.ts';
import NeoNestedField from '@/components/common/NeoNestedField.vue';
import ConstraintField from '@/components/SchemaEditor/Property/ConstraintField.vue';
import NeoNativeInput from '@/components/common/NeoNativeInput.vue';

const props = defineProps<AttributesEditorProps<NumberProperty>>();
const emit = defineEmits<AttributesEditorEmits<NumberProperty>>();

const minimumInput = ref( props.property.minimum?.toString() ?? '' );
const maximumInput = ref( props.property.maximum?.toString() ?? '' );
const minimumError = ref<string | null>( null );
const maximumError = ref<string | null>( null );
const minimumUnparseable = ref<string | null>( null );
const maximumUnparseable = ref<string | null>( null );

const minimumMessage = computed( () => minimumUnparseable.value ?? minimumError.value );
const maximumMessage = computed( () => maximumUnparseable.value ?? maximumError.value );

watch( () => props.property.minimum, ( newVal ) => {
	minimumInput.value = newVal?.toString() ?? '';
} );

watch( () => props.property.maximum, ( newVal ) => {
	maximumInput.value = newVal?.toString() ?? '';
} );

const parseNumber = ( value: string ): number | undefined =>
	value ? Number( value ) : undefined;

const updateMinimum = ( value: string ): void => {
	minimumInput.value = value;

	if ( minExceedsMax( value, maximumInput.value ) ) {
		minimumError.value = mw.message( 'neowiki-property-editor-min-exceeds-max' ).text();
		return;
	}

	minimumError.value = null;
	maximumError.value = null;
	emit( 'update:property', { minimum: parseNumber( value ) } );
};

const updateMaximum = ( value: string ): void => {
	maximumInput.value = value;

	if ( minExceedsMax( minimumInput.value, value ) ) {
		maximumError.value = mw.message( 'neowiki-property-editor-min-exceeds-max' ).text();
		return;
	}

	maximumError.value = null;
	minimumError.value = null;
	emit( 'update:property', { maximum: parseNumber( value ) } );
};

defineExpose<AttributesEditorExposes>( {
	unparseableInputMessage: (): string | null => minimumUnparseable.value ?? maximumUnparseable.value
} );
</script>
