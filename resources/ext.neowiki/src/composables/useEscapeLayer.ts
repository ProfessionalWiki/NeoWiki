import { onScopeDispose, toValue, watch } from 'vue';
import type { MaybeRefOrGetter, Ref } from 'vue';
import { isComposing } from '@/composables/useKeyPress.ts';

const NEOWIKI_UI = '.ext-neowiki-ui, .ext-neowiki-view';
const OPEN_MENU_CONTROL = '[aria-expanded="true"][role="combobox"], [aria-expanded="true"][aria-haspopup]';

interface EscapeLayer {
	element: Readonly<Ref<HTMLElement | null>>;
	close: () => void;
}

const openLayers = new Set<EscapeLayer>();
const openLayersAnywhere = new Set<() => void>();

/**
 * While `open` holds, an Escape pressed with the focus in `element` calls `close`, and reaches nothing around it:
 * no layer it sits in, and not the dialog. Of the open layers around the focus, the innermost takes the Escape, on
 * its keyup, when Codex dialogs close. An Escape that closes a Codex menu, or cancels an input-method composition,
 * closes no layer.
 */
export function useEscapeLayer( element: Readonly<Ref<HTMLElement | null>>, open: MaybeRefOrGetter<boolean>, close: () => void ): void {
	const layer: EscapeLayer = { element, close };

	watch( () => toValue( open ), ( isOpen ) => {
		if ( isOpen ) {
			openLayers.add( layer );
		} else {
			openLayers.delete( layer );
		}
	}, { immediate: true } );

	onScopeDispose( () => openLayers.delete( layer ) );
}

/**
 * While `open` holds, an Escape calls `close` wherever the focus is, and reaches nothing else: for what shows over the
 * page without holding the focus, such as an info button's text. It goes before the layers around the focus, though
 * not before a Codex menu that the Escape closes.
 */
export function useEscapeLayerAnywhere( open: MaybeRefOrGetter<boolean>, close: () => void ): void {
	watch( () => toValue( open ), ( isOpen ) => {
		if ( isOpen ) {
			openLayersAnywhere.add( close );
		} else {
			openLayersAnywhere.delete( close );
		}
	}, { immediate: true } );

	onScopeDispose( () => openLayersAnywhere.delete( close ) );
}

interface EscapePress {
	keydown: KeyboardEvent;
	menuWasOpen: boolean;
}

/**
 * Hands each Escape to the innermost open layer around the focus, see useEscapeLayer, and keeps the Escape that
 * closes a Codex menu in NeoWiki's UI from everything around the menu: Codex closes a menu on the keydown, but the
 * dialog around it on the keyup.
 *
 * Who takes an Escape is settled on its first keydown, before anything acts on it: by the keyup, late results may
 * have reopened a menu, and repeats or other keys pressed meanwhile find it closed. A Codex menu keeps the keydown it
 * closes on from the browser; a combobox of NeoWiki's own, which closes on the keyup as its layer, does not.
 */
export function closeInnermostLayerOnEscape( signal?: AbortSignal ): void {
	let press: EscapePress | null = null;

	document.addEventListener( 'keydown', ( event ) => {
		if ( event.key !== 'Escape' || event.repeat ) {
			return;
		}

		press = event.target instanceof Element ?
			{ keydown: event, menuWasOpen: event.target.matches( OPEN_MENU_CONTROL ) } :
			null;
	}, { capture: true, signal } );

	document.addEventListener( 'keyup', ( event ) => {
		if ( event.key !== 'Escape' ) {
			return;
		}

		// No Escape went down: an input method took the keydown, as Firefox on a Mac sends it. The Escape is the
		// composition's.
		if ( press === null ) {
			if ( event.target instanceof Element && layerClosedBy( event.target ) !== undefined ) {
				event.stopPropagation();
			}
			return;
		}

		const { keydown, menuWasOpen } = press;
		const target = keydown.target as Element;
		press = null;

		const close = layerClosedBy( target );

		if ( menuWasOpen && keydown.defaultPrevented ) {
			if ( close !== undefined || target.closest( NEOWIKI_UI ) !== null ) {
				event.stopPropagation();
			}
			return;
		}

		if ( close === undefined ) {
			return;
		}

		event.stopPropagation();

		if ( !isComposing( keydown ) ) {
			close();
		}
	}, { capture: true, signal } );
}

// The last opened of the layers taking the Escape wherever the focus is, else the innermost open layer around it.
function layerClosedBy( target: Element ): ( () => void ) | undefined {
	return [ ...openLayersAnywhere ].pop() ?? innermostLayerAround( target )?.close;
}

function innermostLayerAround( target: Element ): EscapeLayer | undefined {
	let innermost: EscapeLayer | undefined;

	for ( const layer of openLayers ) {
		const element = layer.element.value;

		if ( element?.contains( target ) && ( innermost === undefined || innermost.element.value!.contains( element ) ) ) {
			innermost = layer;
		}
	}

	return innermost;
}
