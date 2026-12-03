<template>
	<div class="ext-neowiki-edtf-value">
		<template v-if="showAs === 'edtfAndWords'">
			<div
				v-for="( part, index ) in parts"
				:key="index"
			>
				{{ part }}
				<div
					v-if="readings[ index ]"
					class="ext-neowiki-edtf-value__reading"
				>
					{{ readings[ index ] }}
				</div>
			</div>
		</template>
		<template v-else>
			{{ text }}
		</template>
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { ValueType } from '@/domain/Value.ts';
import { type EdtfProperty, showAsOf } from '@/domain/propertyTypes/Edtf.ts';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { edtfValueText } from '@/presentation/edtfValueText.ts';
import { joined } from '@/presentation/valueText.ts';
import { ValueDisplayProps } from '@/components/Value/ValueDisplayContract.ts';

const props = defineProps<ValueDisplayProps<EdtfProperty>>();

const edtfReadings = NeoWikiServices.getEdtfReadings();

const showAs = computed( () => showAsOf( props.property ) );

const parts = computed( (): string[] => {
	if ( props.value.type !== ValueType.String ) {
		return [];
	}
	return props.value.parts.filter( ( part ) => part.trim() !== '' );
} );

// Read only by what is shown, so no reading is asked for a date shown as its EDTF.
const readings = computed( (): ( string | null )[] => parts.value.map( ( part ) => edtfReadings.readingOf( part ) ) );

const text = computed( (): string =>
	( showAs.value === 'edtf' ? joined( parts.value ) : edtfValueText( edtfReadings, props.value ) ) ?? ''
);
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-edtf-value__reading {
	color: @color-subtle;
}
</style>
