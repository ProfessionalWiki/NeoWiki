<template>
	<span
		ref="rootRef"
		class="ext-neowiki-info-button"
	>
		<span
			class="ext-neowiki-info-button__place"
			:style="{ left: `${ placement.left }px`, top: `${ placement.top }px` }"
		>
			<button
				ref="buttonRef"
				type="button"
				class="ext-neowiki-info-button__button"
				:class="{ 'ext-neowiki-info-button__button--kept': visibility === 'kept' }"
				:aria-label="props.name ?? $i18n( 'neowiki-info-button-label', props.fieldLabel ).text()"
				:aria-describedby="textId"
				@pointerenter="onPointerEnter"
				@pointerleave="onPointerLeave"
				@focus="onFocus"
				@blur="onBlur"
				@click="onClick"
			>
				<CdxIcon
					class="ext-neowiki-info-button__icon"
					:icon="cdxIconInfo"
					size="small"
				/>
			</button>
			<!-- A copy for the eye: screen readers get the text as the button's description. A press on it closes it on the
				click, so that the whole press stays on it and reaches nothing under it, such as the next field's checkbox. -->
			<span
				v-if="visibility !== 'hidden'"
				ref="tooltipRef"
				class="ext-neowiki-info-button__tooltip"
				aria-hidden="true"
				:style="{ transform: `translateX(${ tooltipShift }px)` }"
				@pointerenter="onPointerEnter"
				@pointerleave="onPointerLeave"
				@mousedown.prevent
				@click="hide"
			>
				{{ props.text }}
			</span>
		</span>
		<span
			:id="textId"
			hidden
		>
			{{ props.text }}
		</span>
	</span>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue';
import { CdxIcon, useGeneratedId, useResizeObserver } from '@wikimedia/codex';
import { cdxIconInfo } from '@wikimedia/codex-icons';
import { useEscapeLayerAnywhere } from '@/composables/useEscapeLayer.ts';

/**
 * A button that shows a short text about the field it sits beside: while a mouse or pen hovers it, while it has the
 * keyboard's focus, and from a click or tap until a second one, a press elsewhere or Escape. Its tooltip exists only
 * while it shows.
 *
 * Each InfoButton sits over the InfoButtonSpace nearest before it: put one right after the field's label text, and the
 * button outside the label, after it, such as before the field's input or after a checkbox. Inside the label, which
 * Codex renders as the input's <label> or the group's <legend>, the button would become part of the field's name. Give
 * the field the same text in an InfoButtonText in its description slot.
 */
const props = defineProps<{
	/** The label of the field it sits beside. */
	fieldLabel: string;
	text: string;
	/** Its accessible name where "About" and the field's label would not do. */
	name?: string;
}>();

const HIDE_DELAY = 250;
const SPACE_SELECTOR = '.ext-neowiki-info-button-space';

const textId = useGeneratedId( 'ext-neowiki-info-button-text' );

const rootRef = ref<HTMLElement | null>( null );
const buttonRef = ref<HTMLElement | null>( null );
const tooltipRef = ref<HTMLElement | null>( null );

/** Hidden, shown by the keyboard's focus, shown by a hover, or kept by a click or tap. */
const visibility = ref<'hidden' | 'shown' | 'hovered' | 'kept'>( 'hidden' );
let focusHolds = false;
let hideTimer: ReturnType<typeof setTimeout> | undefined;

// A touch screen reports a tap as a pointer entering too: the tap's click decides.
function onPointerEnter( event: PointerEvent ): void {
	if ( event.pointerType === 'touch' ) {
		return;
	}

	clearTimeout( hideTimer );

	if ( visibility.value !== 'kept' ) {
		visibility.value = 'hovered';
	}
}

function onPointerLeave( event: PointerEvent ): void {
	if ( event.pointerType === 'touch' || visibility.value === 'kept' || focusHolds ) {
		return;
	}

	clearTimeout( hideTimer );
	hideTimer = setTimeout( hide, HIDE_DELAY );
}

function onFocus(): void {
	focusHolds = true;

	if ( visibility.value === 'hidden' ) {
		visibility.value = 'shown';
	}
}

function onBlur(): void {
	focusHolds = false;
	hide();
}

// Focused, as Chrome does and Safari does not, so that Tab away closes the text. The focus a click gives does not hold
// the text, as the keyboard's does: the click keeps it until a second one.
function onClick(): void {
	buttonRef.value?.focus();
	focusHolds = false;

	if ( visibility.value === 'kept' ) {
		hide();
		return;
	}

	clearTimeout( hideTimer );
	visibility.value = 'kept';
}

function hide(): void {
	clearTimeout( hideTimer );
	visibility.value = 'hidden';
}

const shown = computed( (): boolean => visibility.value !== 'hidden' );

// Escape closes the text whether the focus is in the button or in the field, and closes nothing else.
useEscapeLayerAnywhere( shown, hide );

function onDocumentPointerDown( event: PointerEvent ): void {
	if ( rootRef.value?.contains( event.target as Node ) ) {
		return;
	}

	hide();
}

function stopListening(): void {
	document.removeEventListener( 'pointerdown', onDocumentPointerDown );
}

watch( shown, ( isShown ) => {
	if ( isShown ) {
		document.addEventListener( 'pointerdown', onDocumentPointerDown );
	} else {
		stopListening();
	}
} );

// As a removed Dependent Subject's fields are kept for Undo.
onDeactivated( hide );

onBeforeUnmount( () => {
	clearTimeout( hideTimer );
	stopListening();
} );

/** Where the button sits relative to this component: centred on its space. */
const placement = ref( { left: 0, top: 0 } );

/** The nearest element holding both the button and its space, such as the field. */
const scopeRef = ref<HTMLElement>();

function place(): void {
	const root = rootRef.value;
	const button = buttonRef.value;

	if ( root === null || button === null || !root.isConnected ) {
		return;
	}

	const found = findSpace( root );

	if ( found === null ) {
		return;
	}

	scopeRef.value = found.scope;

	const space = found.space.getBoundingClientRect();
	const origin = root.getBoundingClientRect();
	const size = button.getBoundingClientRect();
	const left = space.left + space.width / 2 - origin.left - size.width / 2;
	const top = space.top + space.height / 2 - origin.top - size.height / 2;

	if ( left !== placement.value.left || top !== placement.value.top ) {
		placement.value = { left, top };
	}
}

// The scope is the first ancestor that holds a space before the button, and the space the last of those: the one
// after the field's own label text, also in a field holding other fields, as Dependent Subjects do.
function findSpace( root: HTMLElement ): { space: HTMLElement; scope: HTMLElement } | null {
	for ( let ancestor = root.parentElement; ancestor !== null; ancestor = ancestor.parentElement ) {
		const before = [ ...ancestor.querySelectorAll<HTMLElement>( SPACE_SELECTOR ) ]
			.filter( ( space ) => space.compareDocumentPosition( root ) === Node.DOCUMENT_POSITION_FOLLOWING );

		if ( before.length > 0 ) {
			return { space: before[ before.length - 1 ], scope: ancestor };
		}
	}

	return null;
}

onMounted( () => {
	place();

	if ( document.fonts?.status === 'loading' ) {
		document.fonts.ready.then( place );
	}
} );

// Measured again only when something can move the space: the field's size changing, as when the label wraps, or its
// label. Codex empties the size as it starts observing; its first report follows.
const scopeSize = useResizeObserver( scopeRef );
watch( scopeSize, ( size ) => {
	if ( size.width !== undefined ) {
		place();
	}
} );
watch( () => props.fieldLabel, place, { flush: 'post' } );

/** How far the text moves sideways to stay within the field. */
const tooltipShift = ref( 0 );

watch( tooltipRef, ( tooltip ) => {
	tooltipShift.value = 0;

	const bounds = scopeRef.value?.getBoundingClientRect();

	if ( tooltip === null || bounds === undefined ) {
		return;
	}

	const box = tooltip.getBoundingClientRect();

	if ( box.right > bounds.right ) {
		tooltipShift.value = Math.max( bounds.right - box.right, bounds.left - box.left );
	} else if ( box.left < bounds.left ) {
		tooltipShift.value = Math.min( bounds.left - box.left, bounds.right - box.right );
	}
}, { flush: 'post' } );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-info-button {
	position: relative;
	display: block;
	height: 0;

	/* Placed without a transform, which would make a stacking context: the input below would cover the text. */
	&__place {
		position: absolute;
	}

	&__button {
		display: flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: @size-150;
		height: @size-150;
		border: 0;
		border-radius: @border-radius-base;
		padding: 0;
		background-color: @background-color-transparent;
		color: @color-subtle;
		cursor: pointer;
		transition-property: background-color, color;
		transition-duration: @transition-duration-base;

		&:hover {
			background-color: @background-color-button-quiet--hover;
			color: @color-base;
		}

		&:active {
			background-color: @background-color-button-quiet--active;
		}

		/* An outline, which forced-colors mode keeps. */
		&:focus-visible {
			outline: @border-width-thick solid @outline-color-progressive--focus;
			outline-offset: -@border-width-thick;
		}

		&--kept,
		&--kept:hover {
			background-color: @background-color-progressive-subtle;
			color: @color-progressive;
		}
	}

	// Codex sets its own `color` on `.cdx-icon`; chained, the class wins whatever the load order.
	&__icon.cdx-icon {
		color: inherit;
	}

	/* Codex's Tooltip in look only: its directive positions every tooltip of a page on each scroll, open or not. */
	&__tooltip {
		position: absolute;
		top: calc( 100% + @spacing-25 );
		inset-inline-start: 0;
		z-index: @z-index-tooltip;
		box-sizing: border-box;
		width: max-content;
		max-width: @size-1600;
		border-radius: @border-radius-base;
		padding: @spacing-12 @spacing-35;
		background-color: @background-color-inverted;
		color: @color-inverted;
		font-size: @font-size-x-small;
		font-weight: @font-weight-normal;
		line-height: @line-height-x-small;
		text-align: start;
		white-space: normal;
		overflow-wrap: anywhere;
		animation: ext-neowiki-info-button-appear @transition-duration-base @animation-timing-function-base @transition-duration-medium both;
	}
}

/* Hidden rather than only transparent while it waits, so that it takes no press meant for the input below. */
@keyframes ext-neowiki-info-button-appear {
	from {
		visibility: hidden;
		opacity: @opacity-transparent;
	}

	to {
		opacity: @opacity-base;
	}
}
</style>
