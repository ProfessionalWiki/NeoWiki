<template>
	<div class="date-attributes cdx-field">
		<NeoNestedField :optional="true">
			<template #label>
				{{ $i18n( 'neowiki-property-editor-range' ).text() }}
			</template>

			<CdxField
				class="date-attributes__minimum"
				:status="minimumError === null ? 'default' : 'error'"
				:messages="minimumError === null ? {} : { error: minimumError }"
			>
				<template #label>
					{{ $i18n( 'neowiki-property-editor-minimum' ).text() }}
				</template>

				<div class="date-attributes__row">
					<DateTextInput
						ref="minimumField"
						:model-value="minimumInput"
						:icon="typeIcon"
						@update:model-value="updateMinimum"
					/>
					<ConstraintSeverityInput
						constraint="minimum"
						:label="$i18n( 'neowiki-property-editor-minimum' ).text()"
					/>
				</div>
			</CdxField>

			<CdxField
				class="date-attributes__maximum"
				:status="maximumError === null ? 'default' : 'error'"
				:messages="maximumError === null ? {} : { error: maximumError }"
			>
				<template #label>
					{{ $i18n( 'neowiki-property-editor-maximum' ).text() }}
				</template>

				<div class="date-attributes__row">
					<DateTextInput
						ref="maximumField"
						:model-value="maximumInput"
						:icon="typeIcon"
						@update:model-value="updateMaximum"
					/>
					<ConstraintSeverityInput
						constraint="maximum"
						:label="$i18n( 'neowiki-property-editor-maximum' ).text()"
					/>
				</div>
			</CdxField>
		</NeoNestedField>

		<CdxField class="date-attributes__min-precision">
			<template #label>
				{{ $i18n( 'neowiki-property-editor-min-precision' ).text() }}
			</template>

			<div class="date-attributes__row">
				<CdxSelect
					:selected="property.minPrecision"
					:menu-items="minPrecisionItems"
					@update:selected="updateMinPrecision"
				/>
				<ConstraintSeverityInput
					constraint="minPrecision"
					:label="$i18n( 'neowiki-property-editor-min-precision' ).text()"
				/>
			</div>
		</CdxField>
	</div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { CdxField, CdxSelect, type MenuItemData } from '@wikimedia/codex';
import { type DatePrecision, DateProperty } from '@/domain/propertyTypes/Date.ts';
import { minimumExcludesMaximum } from '@/domain/propertyTypes/PartialDate.ts';
import { AttributesEditorEmits, AttributesEditorExposes, AttributesEditorProps } from '@/components/SchemaEditor/Property/AttributesEditorContract.ts';
import NeoNestedField from '@/components/common/NeoNestedField.vue';
import DateTextInput from '@/components/Value/DateTextInput.vue';
import ConstraintSeverityInput from '@/components/SchemaEditor/Property/ConstraintSeverityInput.vue';
import { NeoWikiServices } from '@/NeoWikiServices.ts';

const props = defineProps<AttributesEditorProps<DateProperty>>();
const emit = defineEmits<AttributesEditorEmits<DateProperty>>();

const componentRegistry = NeoWikiServices.getComponentRegistry();
const typeIcon = computed( () => componentRegistry.getIcon( props.property.type ) );

const minimumField = ref<InstanceType<typeof DateTextInput> | null>( null );
const maximumField = ref<InstanceType<typeof DateTextInput> | null>( null );
const minimumInput = ref( props.property.minimum );
const maximumInput = ref( props.property.maximum );

watch( () => props.property.minimum, ( newVal ) => {
	minimumInput.value = newVal;
} );

watch( () => props.property.maximum, ( newVal ) => {
	maximumInput.value = newVal;
} );

const minimumUnreadable = computed( () => minimumField.value?.unreadableMessage() ?? null );
const maximumUnreadable = computed( () => maximumField.value?.unreadableMessage() ?? null );

// While a field's text does not read as a date, the Schema keeps the bound it holds, so that is
// the bound the other field must leave room for.
const minimumInEffect = computed(
	() => minimumUnreadable.value === null ? minimumInput.value : props.property.minimum
);
const maximumInEffect = computed(
	() => maximumUnreadable.value === null ? maximumInput.value : props.property.maximum
);

const boundsConflict = computed( () => minimumExcludesMaximum( minimumInEffect.value, maximumInEffect.value ) );

// The conflict shows on the bound the Schema does not hold yet: that is the one held back.
const conflictMessageOn = ( inEffect: string | undefined, stored: string | undefined ): string | null =>
	boundsConflict.value && inEffect !== stored ?
		mw.message( 'neowiki-property-editor-min-exceeds-max' ).text() :
		null;

const minimumError = computed(
	() => minimumField.value?.errorMessage() ?? conflictMessageOn( minimumInEffect.value, props.property.minimum )
);
const maximumError = computed(
	() => maximumField.value?.errorMessage() ?? conflictMessageOn( maximumInEffect.value, props.property.maximum )
);

// A bound the user changed reaches the Schema once both bounds leave room for a date, and
// then together with the other bound when that one was held back by the conflict.
function emitBoundsInEffect(): void {
	if ( boundsConflict.value ) {
		return;
	}

	if ( minimumInEffect.value !== props.property.minimum || maximumInEffect.value !== props.property.maximum ) {
		emit( 'update:property', { minimum: minimumInEffect.value, maximum: maximumInEffect.value } );
	}
}

const updateMinimum = ( value: string | undefined ): void => {
	minimumInput.value = value;
	emitBoundsInEffect();
};

const updateMaximum = ( value: string | undefined ): void => {
	maximumInput.value = value;
	emitBoundsInEffect();
};

const minPrecisionItems = computed<MenuItemData[]>( () => [
	{ value: 'year', label: mw.message( 'neowiki-property-editor-min-precision-year' ).text() },
	{ value: 'month', label: mw.message( 'neowiki-property-editor-min-precision-month' ).text() },
	{ value: 'day', label: mw.message( 'neowiki-property-editor-min-precision-day' ).text() }
] );

const updateMinPrecision = ( selected: DatePrecision ): void => {
	emit( 'update:property', { minPrecision: selected } );
};

defineExpose<AttributesEditorExposes>( {
	unparseableInputMessage: (): string | null =>
		minimumUnreadable.value ?? maximumUnreadable.value ?? minimumError.value ?? maximumError.value
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.date-attributes__row {
	display: flex;
	align-items: center;
	gap: @spacing-50;

	> :first-child {
		flex: 1 1 auto;
		min-width: 0;
	}
}
</style>
