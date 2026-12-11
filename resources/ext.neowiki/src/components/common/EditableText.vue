<template>
	<span
		ref="rootRef"
		class="ext-neowiki-editable-text"
		:class="{ 'ext-neowiki-editable-text--error': error !== null }"
	>
		<template v-if="editing">
			<CdxTextInput
				ref="inputRef"
				v-model="draft"
				class="ext-neowiki-editable-text__input"
				:status="error === null ? 'default' : 'error'"
				:placeholder="placeholder"
				:aria-label="inputAriaLabel"
				:aria-invalid="error === null ? undefined : 'true'"
				@keydown="enterPress.onKeydown"
				@keyup="enterPress.onKeyup"
				@blur="commit"
			/>
			<CdxMessage
				v-if="error !== null"
				class="ext-neowiki-editable-text__error"
				type="error"
				:inline="true"
			>
				{{ error }}
			</CdxMessage>
		</template>

		<template v-else>
			<span
				class="ext-neowiki-editable-text__text"
				:class="{ 'ext-neowiki-editable-text__text--placeholder': modelValue === '' }"
			>{{ displayText }}</span>
			<CdxButton
				ref="editButtonRef"
				weight="quiet"
				:aria-label="editButtonLabel"
				@click="startEditing"
			>
				<CdxIcon :icon="cdxIconEdit" size="small" />
			</CdxButton>
		</template>
	</span>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { CdxButton, CdxIcon, CdxMessage, CdxTextInput } from '@wikimedia/codex';
import { cdxIconEdit } from '@wikimedia/codex-icons';
import { useAfterPress } from '@/composables/useAfterPress.ts';
import { useEscapeLayer } from '@/composables/useEscapeLayer.ts';
import { useKeyPress } from '@/composables/useKeyPress.ts';

type DraftError = ( draft: string ) => string | null;

/**
 * Inline edit-in-place for text: renders the value as plain text (styled by its
 * context - it inherits font properties) with a quiet edit button that swaps in
 * an input. Enter and blur commit the draft, Escape discards it. Committing only
 * emits when the draft differs from the value; persistence is the host's concern,
 * including translating a cleared value — emitted as '' — into whatever the host
 * stores for "no value". `dirty` reports whether the open draft differs from the
 * value, so a host can offer Save before the commit and withdraw it once the draft
 * is discarded or the field is taken down; a host saving while the field is open
 * calls the exposed `commit()` first. A blur caused by a pointer press elsewhere
 * closes the field only once the press ends, so the release lands where it was
 * aimed. The placeholder stands in for an empty value in both modes.
 * A draft that `errorOf` refuses stays open under its message on Enter and blur,
 * without emitting; the exposed `error` holds that message for a host that must
 * not move on past it. Escape still reverts. The exposed `focus()` gives the edit
 * button the focus, for a host that took it elsewhere.
 */
const props = defineProps<{
	modelValue: string;
	editButtonLabel: string;
	inputAriaLabel: string;
	placeholder?: string;
	/** Why the value cannot be the draft, or null. */
	errorOf?: DraftError;
}>();

const emit = defineEmits<{
	'update:modelValue': [ value: string ];
	dirty: [ dirty: boolean ];
}>();

const editing = ref( false );
const draft = ref( '' );
const rootRef = ref<HTMLElement | null>( null );
const inputRef = ref<InstanceType<typeof CdxTextInput> | null>( null );
const editButtonRef = ref<InstanceType<typeof CdxButton> | null>( null );

const displayText = computed( () => props.modelValue === '' ? ( props.placeholder ?? '' ) : props.modelValue );

async function startEditing(): Promise<void> {
	draft.value = props.modelValue;
	editing.value = true;
	await nextTick();
	inputRef.value?.focus();
}

const enterPress = useKeyPress( [ 'Enter' ], async () => {
	commit();

	if ( !editing.value ) {
		await focusEditButton();
	}
} );

function commit(): void {
	// The blur that follows an Escape or an Enter must not commit again.
	if ( !editing.value ) {
		return;
	}

	if ( error.value !== null ) {
		return;
	}

	closeField();

	if ( draft.value !== props.modelValue ) {
		emit( 'update:modelValue', draft.value );
	}
}

const error = computed( (): string | null => editing.value ? props.errorOf?.( draft.value ) ?? null : null );

const { afterPress } = useAfterPress( editing );

function closeField(): void {
	afterPress( () => {
		editing.value = false;
	} );
}

const dirty = computed( () => editing.value && draft.value !== props.modelValue );

// Synchronous, so the blur that commits on the way out of a closing dialog withdraws the
// report before the field is taken down with it.
watch( dirty, ( value ) => emit( 'dirty', value ), { flush: 'sync' } );

useEscapeLayer( rootRef, editing, async () => {
	editing.value = false;
	await focusEditButton();
} );

// A value replaced by the host mid-edit invalidates the draft: abort rather
// than commit an old subject's draft against the new one. The comparison
// keeps a commit's own echo from closing the field before the press that
// blurred it ends.
watch( () => props.modelValue, () => {
	if ( editing.value && props.modelValue !== draft.value ) {
		editing.value = false;
	}
} );

// A field taken down mid-edit, with the dialog that closes around it, can no longer be
// discarded by the user, so it withdraws its own report.
onBeforeUnmount( () => {
	if ( dirty.value ) {
		emit( 'dirty', false );
	}
} );

defineExpose( { commit, error, focus: focusEditButton } );

async function focusEditButton(): Promise<void> {
	await nextTick();
	( editButtonRef.value?.$el as HTMLElement | undefined )?.focus();
}
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-editable-text {
	display: inline-flex;
	align-items: center;
	gap: @spacing-25;
	min-width: 0;

	/* The message under the input and across the row, as a field has it; the input as wide as without one. */
	&--error {
		flex-direction: column;
		align-items: flex-start;
		width: @size-full;
	}

	&__text {
		overflow-wrap: anywhere;
		min-width: 0;

		&--placeholder {
			color: @color-subtle;
		}
	}

	/* The size of a field's message, not of a heading the text is in. */
	&__error {
		align-self: stretch;
		font-size: @font-size-small;
	}

	&__input {
		flex: 1;

		/* Match the display mode's height (set by the 32px edit button),
			so toggling modes does not shift the surrounding layout. */
		.cdx-text-input__input {
			font-size: inherit;
			font-weight: inherit;
			line-height: inherit;
			padding-top: 0;
			padding-bottom: 0;
			min-height: @min-size-interactive-pointer;
		}
	}
}
</style>
