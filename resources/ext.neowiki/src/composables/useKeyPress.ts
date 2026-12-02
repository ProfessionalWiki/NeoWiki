/**
 * Whether the key belongs to an input-method composition, such as the Enter that confirms one or the Escape that
 * cancels it. Safari marks such a keydown by its key code alone.
 */
export function isComposing( event: KeyboardEvent ): boolean {
	return event.isComposing || event.keyCode === 229;
}

export interface KeyPressHandlers {
	onKeydown: ( event: KeyboardEvent ) => void;
	onKeyup: ( event: KeyboardEvent ) => void;
}

/**
 * Handlers that call `act` when a press of one of `keys` ends, as Codex's buttons and dialogs act: on the keyup,
 * once however long the key is held, and only if the focus is where the key went down. So a press that moved the
 * focus does nothing where it lands, and neither does the key that ends an input-method composition. A press with
 * Ctrl, Cmd or Alt is a shortcut, which belongs to what is around. The browser's own action for these keys, such as
 * a click or a form submission, is cancelled, on the keyup too, where Firefox clicks a button for Space.
 */
export function useKeyPress( keys: readonly string[], act: ( event: KeyboardEvent ) => void ): KeyPressHandlers {
	let pressed: { key: string; element: EventTarget | null } | null = null;

	return {
		onKeydown( event: KeyboardEvent ): void {
			if ( !keys.includes( event.key ) ) {
				return;
			}

			const ours = !isComposing( event ) && !event.ctrlKey && !event.metaKey && !event.altKey;

			if ( ours ) {
				event.preventDefault();
			}

			// A new press, ours or not, ends any whose release went elsewhere.
			if ( !event.repeat ) {
				pressed = ours ? { key: event.key, element: event.target } : null;
			}
		},

		onKeyup( event: KeyboardEvent ): void {
			if ( !keys.includes( event.key ) ) {
				return;
			}

			const pressedHere = pressed?.key === event.key && pressed.element === event.target;
			pressed = null;

			if ( pressedHere ) {
				event.preventDefault();
				act( event );
			}
		},
	};
}
