import { nextTick } from 'vue';
import type { Ref } from 'vue';
import type { CdxMenu, MenuItemValue } from '@wikimedia/codex';

// The keys that open a closed menu on one of its items, as Down and Up open an APG menu button's.
const OPENING_KEYS = [ 'ArrowDown', 'ArrowUp', 'Home', 'End' ];

interface MenuButtonHandlers {
	onClick: ( event: MouseEvent ) => void;
	onKeydown: ( event: KeyboardEvent ) => void;
}

/**
 * Codex: CdxMenuButton fumbles Enter before Codex 2.5: it reopens the menu after a pick, or closes it without one.
 * Remove when: the Codex of the oldest MediaWiki NeoWiki supports is 2.5 or later (MediaWiki 1.46); use CdxMenuButton.
 *
 * The keyboard of a CdxButton that opens the CdxMenu `menu`, while `expanded`. Enter and Space act through the
 * button's own click, which CdxButton gives on their keyup: they choose the item the arrow keys highlighted, or else
 * open or close the menu. A pointer click opens or closes it. Down, Up, Home and End open the menu on an item, and
 * the other keys but Tab go to the menu. Bind both handlers on the button. The caller closes the menu when the focus
 * leaves, and gives the button aria-haspopup and aria-expanded, by which an Escape on it is known to close a menu.
 */
export function useMenuButton(
	menu: Readonly<Ref<InstanceType<typeof CdxMenu> | undefined>>,
	expanded: Ref<boolean>,
	choose: ( value: MenuItemValue ) => void,
): MenuButtonHandlers {
	return {
		onClick( event: MouseEvent ): void {
			// A click from the keyboard carries no count of presses, unlike a pointer's.
			const highlighted = event.detail === 0 && expanded.value && menu.value?.getHighlightedViaKeyboard() ?
				menu.value.getHighlightedMenuItem() :
				null;

			if ( highlighted ) {
				expanded.value = false;
				choose( highlighted.value );
			} else {
				expanded.value = !expanded.value;
			}
		},

		onKeydown( event: KeyboardEvent ): void {
			if ( event.key === 'Enter' || event.key === ' ' || event.key === 'Tab' ) {
				return;
			}

			if ( !expanded.value && OPENING_KEYS.includes( event.key ) ) {
				event.preventDefault();
				expanded.value = true;
				nextTick( () => menu.value?.delegateKeyNavigation( event ) );
				return;
			}

			menu.value?.delegateKeyNavigation( event );
		},
	};
}
