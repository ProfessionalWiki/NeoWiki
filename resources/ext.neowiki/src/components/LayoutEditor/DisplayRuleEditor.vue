<template>
	<div class="ext-neowiki-display-rule-editor">
		<div class="ext-neowiki-display-rule-editor__heading">
			<button
				class="ext-neowiki-display-rule-editor__back"
				type="button"
				:aria-label="$i18n( 'neowiki-layout-editor-back-to-properties' ).text()"
				:title="$i18n( 'neowiki-layout-editor-back-to-properties' ).text()"
				@click="emit( 'back' )"
				@keydown="backPress.onKeydown"
				@keyup="backPress.onKeyup"
			>
				<CdxIcon :icon="cdxIconArrowPrevious" />
			</button>
			<h3 class="ext-neowiki-display-rule-editor__name">
				{{ property.name.toString() }}
			</h3>
		</div>

		<div ref="fields">
			<component
				:is="componentRegistry.getDisplayAttributesEditor( property.type )"
				:key="property.name.toString()"
				:property="property"
				:display-attributes="displayAttributes"
				@update:display-attributes="emit( 'update:displayAttributes', $event )"
			/>
		</div>
	</div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { CdxIcon } from '@wikimedia/codex';
import { cdxIconArrowPrevious } from '@wikimedia/codex-icons';
import type { PropertyDefinition } from '@/domain/PropertyDefinition.ts';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { focusFirstValueControl } from '@/components/common/valueControlFocus.ts';
import { useKeyPress } from '@/composables/useKeyPress.ts';

defineProps<{
	property: PropertyDefinition;
	displayAttributes: Record<string, unknown>;
}>();

const emit = defineEmits<{
	'update:displayAttributes': [ patch: Record<string, unknown> ];
	'back': [];
}>();

const componentRegistry = NeoWikiServices.getComponentRegistry();

// A native button clicks on the keydown, where Codex's buttons act once a key is released.
const backPress = useKeyPress( [ 'Enter', ' ' ], () => emit( 'back' ) );

const fields = ref<HTMLElement | null>( null );

export interface DisplayRuleEditorExposes {
	focusFirstField: ( options?: { preventScroll: boolean } ) => void;
}

defineExpose( {
	focusFirstField( options?: { preventScroll: boolean } ): void {
		focusFirstValueControl( fields.value!, options );
	}
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-display-rule-editor {
	display: flex;
	flex-direction: column;
	gap: @spacing-100;

	/* Sized and hovered like the EditorListItem row that opened the pane; the back button's ::after covers all of it. */
	&__heading {
		position: relative;
		display: flex;
		align-items: center;
		gap: @spacing-50;
		.ext-neowiki-edge-to-edge-in-dialog();
		padding: @spacing-50 @spacing-75 @spacing-50 @spacing-150;

		&:hover {
			background-color: @background-color-interactive-subtle;
		}
	}

	&__back {
		display: flex;
		border: 0;
		padding: 0;
		background-color: transparent;
		color: inherit;
		cursor: pointer;

		&::after {
			content: '';
			position: absolute;
			inset: 0;
		}

		&:focus-visible {
			outline: 0;

			&::after {
				outline: @border-width-thick solid @outline-color-progressive--focus;
				outline-offset: -@border-width-thick;
			}
		}
	}

	&__name {
		margin: 0;
		padding: 0;
		font-size: @font-size-medium;
		font-weight: @font-weight-bold;
		line-height: @line-height-xx-small;
	}
}
</style>
