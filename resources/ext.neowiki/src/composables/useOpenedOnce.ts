import { readonly, ref, watch } from 'vue';
import type { Ref } from 'vue';

/**
 * A dialog loaded only when needed renders from its first opening on, and stays rendered so that it closes as any
 * other.
 */
export function useOpenedOnce( open: () => boolean ): Readonly<Ref<boolean>> {
	const openedOnce = ref( open() );

	watch( open, ( isOpen ) => {
		if ( isOpen ) {
			openedOnce.value = true;
		}
	} );

	return readonly( openedOnce );
}
