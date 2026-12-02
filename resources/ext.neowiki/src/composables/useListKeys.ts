import { useKeyPress, type KeyPressHandlers } from '@/composables/useKeyPress.ts';

// How long a pause between typed letters starts a new search, as in the APG's listbox examples.
const TYPING_PAUSE_MS = 500;

export interface ListKeyOptions {
	/** Takes the list to the row at `index`: the list selects and focuses it. */
	goTo: ( index: number ) => void;
	/** The text the row at `index` starts with, which typing letters goes to. */
	textOf: ( index: number ) => string;
	/** What Enter or Space on a row does, once released. */
	activate: ( index: number ) => void;
	/** What Delete on a row does, once released. */
	remove?: ( index: number ) => void;
	/** Moves the row one place up or down, on Alt+ArrowUp or Alt+ArrowDown. */
	moveRow?: ( index: number, by: 1 | -1 ) => void;
}

/**
 * The keyboard of an editor's list, following the APG listbox: the arrows, Home, End and typed letters go to a row,
 * and a list takes the further keys it has a use for. Keys count only while a row itself has the focus, so that the
 * controls in a row keep theirs. Bind both handlers on the element whose children are the rows. The list keeps one
 * row in the tab order, the one selected or else the first, as the APG listbox has it.
 */
export function useListKeys( options: ListKeyOptions ): KeyPressHandlers {
	const typing = typeAhead();

	const activation = useKeyPress( [ 'Enter', ' ' ], ( event ) => options.activate( rowIndexOf( event ) ) );

	const removal = useKeyPress( options.remove === undefined ? [] : [ 'Delete' ], ( event ) => {
		options.remove!( rowIndexOf( event ) );
	} );

	function rowIndexOf( event: KeyboardEvent ): number {
		return rowsOf( event ).indexOf( event.target as Element );
	}

	function rowsOf( event: KeyboardEvent ): Element[] {
		return [ ...( event.currentTarget as Element ).children ];
	}

	function onKeydown( event: KeyboardEvent ): void {
		const index = rowIndexOf( event );

		if ( index === -1 ) {
			return;
		}

		// A space typed in a search is part of it, not a key of the row.
		if ( !( event.key === ' ' && typing.searching() ) ) {
			activation.onKeydown( event );
			removal.onKeydown( event );
		}

		const target = targetOf( event, index, rowsOf( event ).length );

		if ( target === null ) {
			return;
		}

		event.preventDefault();
		target();
	}

	function targetOf( event: KeyboardEvent, index: number, count: number ): ( () => void ) | null {
		const step = altArrowStep( event );

		if ( step !== null ) {
			return options.moveRow === undefined ? null : () => options.moveRow!( index, step );
		}

		if ( event.altKey || event.ctrlKey || event.metaKey ) {
			return null;
		}

		const navigated = {
			ArrowDown: index + 1,
			ArrowUp: index - 1,
			Home: 0,
			End: count - 1,
		}[ event.key ];

		// Shift goes with a typed capital, but not with the keys that move.
		if ( navigated !== undefined && event.shiftKey ) {
			return null;
		}

		const to = navigated ?? typedRowIndex( event, index, count );

		if ( to === undefined ) {
			return null;
		}

		return to >= 0 && to < count && to !== index ? () => options.goTo( to ) : () => undefined;
	}

	function typedRowIndex( event: KeyboardEvent, index: number, count: number ): number | undefined {
		if ( event.key.length !== 1 || ( event.key === ' ' && !typing.searching() ) ) {
			return undefined;
		}

		return typing.next( event.key, index, count, options.textOf ) ?? index;
	}

	return {
		onKeydown,
		onKeyup( event: KeyboardEvent ): void {
			activation.onKeyup( event );
			removal.onKeyup( event );
		},
	};
}

/**
 * The place Alt+ArrowUp or Alt+ArrowDown, and no other modifier, moves a row by, or null for any other key.
 */
export function altArrowStep( event: KeyboardEvent ): 1 | -1 | null {
	if ( !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ) {
		return null;
	}

	return { ArrowDown: 1 as const, ArrowUp: -1 as const }[ event.key ] ?? null;
}

interface TypeAhead {
	/** The row to go to for a typed letter, from the row at `index`, or undefined if no row starts with the search. */
	next: ( letter: string, index: number, count: number, textOf: ( index: number ) => string ) => number | undefined;
	/** Whether a search is under way, which a letter typed now would go on with. */
	searching: () => boolean;
}

function typeAhead(): TypeAhead {
	let search = '';
	let typedAt = 0;

	return {
		searching: (): boolean => search !== '' && Date.now() - typedAt <= TYPING_PAUSE_MS,

		next( letter, index, count, textOf ): number | undefined {
			const now = Date.now();
			search = now - typedAt > TYPING_PAUSE_MS ? letter.toLowerCase() : search + letter.toLowerCase();
			typedAt = now;

			// One letter, or the same letter again and again, steps through the rows starting with it.
			const repeatsOneLetter = [ ...search ].every( ( typed ) => typed === search[ 0 ] );
			const sought = repeatsOneLetter ? search[ 0 ] : search;
			const from = repeatsOneLetter ? index + 1 : index;

			for ( let offset = 0; offset < count; offset++ ) {
				const candidate = ( from + offset ) % count;

				if ( textOf( candidate ).toLowerCase().startsWith( sought ) ) {
					return candidate;
				}
			}

			return undefined;
		},
	};
}
