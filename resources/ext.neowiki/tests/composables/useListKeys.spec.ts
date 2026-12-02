import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { useListKeys, type ListKeyOptions } from '@/composables/useListKeys.ts';
import { dispatchKey } from '../VueTestHelpers.ts';

describe( 'useListKeys', () => {
	const NAMES = [ 'Alpha', 'Bravo', 'Beta', 'Charlie', 'Delta' ];

	interface List {
		rows: HTMLElement[];
		goTo: ReturnType<typeof vi.fn>;
	}

	// A list whose rows hold a button, as the editors' rows hold their actions.
	function listWith( options: Partial<ListKeyOptions> = {} ): List {
		const list = document.createElement( 'ul' );
		const rows = NAMES.map( ( name ) => {
			const row = document.createElement( 'li' );
			row.tabIndex = -1;
			row.textContent = name;
			row.append( document.createElement( 'button' ) );
			list.append( row );
			return row;
		} );
		const goTo = vi.fn( ( index: number ) => rows[ index ].focus() );
		const { onKeydown, onKeyup } = useListKeys( {
			goTo,
			textOf: ( index ) => NAMES[ index ],
			activate: vi.fn(),
			...options,
		} );
		list.addEventListener( 'keydown', onKeydown );
		list.addEventListener( 'keyup', onKeyup );
		document.body.append( list );
		onTestFinished( () => list.remove() );

		return { rows, goTo };
	}

	function press( key: string, init: KeyboardEventInit = {} ): KeyboardEvent {
		const keydown = keyOn( 'keydown', key, init );
		keyOn( 'keyup', key );

		return keydown;
	}

	function keyOn( type: 'keydown' | 'keyup', key: string, init: KeyboardEventInit = {} ): KeyboardEvent {
		return dispatchKey( document.activeElement!, type, key, init );
	}

	describe( 'moving among the rows', () => {
		it.each( [
			[ 'ArrowDown', 2, 3 ],
			[ 'ArrowUp', 2, 1 ],
			[ 'Home', 2, 0 ],
			[ 'End', 2, 4 ],
		] )( 'moves on %s from row %i to row %i', ( key, from, to ) => {
			const list = listWith();
			list.rows[ from ].focus();

			press( key );

			expect( list.goTo ).toHaveBeenCalledWith( to );
		} );

		it.each( [
			[ 'ArrowDown', 4 ],
			[ 'ArrowUp', 0 ],
		] )( 'stays at the end on %s', ( key, at ) => {
			const list = listWith();
			list.rows[ at ].focus();

			press( key );

			expect( list.goTo ).not.toHaveBeenCalled();
		} );

		it( 'keeps the page from scrolling on the keys it moves with', () => {
			const list = listWith();
			list.rows[ 2 ].focus();

			expect( press( 'ArrowDown' ).defaultPrevented ).toBe( true );
		} );

		it( 'leaves the keys of a control in a row to that control', () => {
			const list = listWith();
			list.rows[ 2 ].querySelector( 'button' )!.focus();

			const keydown = press( 'ArrowDown' );

			expect( list.goTo ).not.toHaveBeenCalled();
			expect( keydown.defaultPrevented ).toBe( false );
		} );

		it( 'leaves arrows with a modifier alone', () => {
			const list = listWith();
			list.rows[ 2 ].focus();

			press( 'ArrowDown', { shiftKey: true } );

			expect( list.goTo ).not.toHaveBeenCalled();
		} );
	} );

	describe( 'typing a row\'s first letters', () => {
		beforeEach( () => {
			vi.useFakeTimers();
		} );

		afterEach( () => {
			vi.useRealTimers();
		} );

		it( 'moves to the next row starting with a typed letter, whatever its case', () => {
			const list = listWith();
			list.rows[ 0 ].focus();

			press( 'c' );

			expect( list.goTo ).toHaveBeenLastCalledWith( 3 );
		} );

		it( 'moves to the next row starting with a capital typed with Shift', () => {
			const list = listWith();
			list.rows[ 0 ].focus();

			press( 'C', { shiftKey: true } );

			expect( list.goTo ).toHaveBeenLastCalledWith( 3 );
		} );

		it( 'moves on through the rows starting with a letter typed again', () => {
			const list = listWith();
			list.rows[ 0 ].focus();

			press( 'b' );
			vi.advanceTimersByTime( 100 );
			press( 'b' );

			expect( list.goTo.mock.calls ).toEqual( [ [ 1 ], [ 2 ] ] );
		} );

		it( 'matches letters typed in quick succession together', () => {
			const list = listWith();
			list.rows[ 0 ].focus();

			press( 'b' );
			vi.advanceTimersByTime( 100 );
			press( 'e' );

			expect( list.goTo ).toHaveBeenLastCalledWith( 2 );
		} );

		it( 'takes a space typed in a search as part of it, rather than as a key of the row', () => {
			const act = vi.fn();
			const names = [ 'Alpha', 'Number of employees', 'Number of offices', 'Zulu', 'Delta' ];
			const list = listWith( { textOf: ( index ) => names[ index ], activate: act } );
			list.rows[ 0 ].focus();

			for ( const letter of 'number of o' ) {
				press( letter );
			}

			expect( list.goTo ).toHaveBeenLastCalledWith( 2 );
			expect( act ).not.toHaveBeenCalled();
		} );

		it( 'starts a new search after a pause', () => {
			const list = listWith();
			list.rows[ 0 ].focus();

			press( 'b' );
			vi.advanceTimersByTime( 1000 );
			press( 'd' );

			expect( list.goTo ).toHaveBeenLastCalledWith( 4 );
		} );

		it( 'wraps around to a row above', () => {
			const list = listWith();
			list.rows[ 3 ].focus();

			press( 'a' );

			expect( list.goTo ).toHaveBeenLastCalledWith( 0 );
		} );

		it( 'stays where it is when no row starts with what was typed', () => {
			const list = listWith();
			list.rows[ 1 ].focus();

			press( 'z' );

			expect( list.goTo ).not.toHaveBeenCalled();
		} );

		it( 'leaves letters typed with Control or Command to the browser', () => {
			const list = listWith();
			list.rows[ 0 ].focus();

			press( 'c', { ctrlKey: true } );
			press( 'c', { metaKey: true } );

			expect( list.goTo ).not.toHaveBeenCalled();
		} );
	} );

	describe( 'acting on a row', () => {
		it( 'activates the row once Space is released, as Enter does', () => {
			const act = vi.fn();
			const list = listWith( { activate: act } );
			list.rows[ 2 ].focus();

			press( ' ' );

			expect( act ).toHaveBeenCalledWith( 2 );
		} );

		it( 'activates the row once the activation key is released', () => {
			const act = vi.fn();
			const list = listWith( { activate: act } );
			list.rows[ 2 ].focus();

			keyOn( 'keydown', 'Enter' );
			expect( act ).not.toHaveBeenCalled();

			keyOn( 'keyup', 'Enter' );
			expect( act ).toHaveBeenCalledWith( 2 );
		} );

		it( 'does not activate a row on the release of a key pressed elsewhere', () => {
			const act = vi.fn();
			const list = listWith( { activate: act } );
			list.rows[ 2 ].focus();

			keyOn( 'keyup', 'Enter' );

			expect( act ).not.toHaveBeenCalled();
		} );

		it.each( [
			[ 'Control', { ctrlKey: true } ],
			[ 'Command', { metaKey: true } ],
			[ 'Alt', { altKey: true } ],
		] )( 'leaves a row\'s keys pressed with %s to the shortcuts around the list', ( _modifier, modifier ) => {
			const act = vi.fn();
			const remove = vi.fn();
			const list = listWith( { activate: act, remove } );
			list.rows[ 2 ].focus();

			press( 'Enter', modifier );
			press( 'Delete', modifier );

			expect( act ).not.toHaveBeenCalled();
			expect( remove ).not.toHaveBeenCalled();
		} );

		it( 'removes the row on Delete', () => {
			const remove = vi.fn();
			const list = listWith( { remove } );
			list.rows[ 2 ].focus();

			press( 'Delete' );

			expect( remove ).toHaveBeenCalledWith( 2 );
		} );

		// As the APG's rearrangeable listbox has it: Backspace is the key of a field, which focus may have just left.
		it( 'removes nothing on Backspace', () => {
			const remove = vi.fn();
			const list = listWith( { remove } );
			list.rows[ 2 ].focus();

			press( 'Backspace' );

			expect( remove ).not.toHaveBeenCalled();
		} );

		it( 'removes one row while Delete is held', () => {
			const remove = vi.fn();
			const list = listWith( { remove } );
			list.rows[ 2 ].focus();

			keyOn( 'keydown', 'Delete' );
			keyOn( 'keydown', 'Delete', { repeat: true } );
			keyOn( 'keyup', 'Delete' );

			expect( remove ).toHaveBeenCalledTimes( 1 );
		} );

		it.each( [
			[ 'ArrowUp', -1 ],
			[ 'ArrowDown', 1 ],
		] )( 'moves the row one place on Alt+%s', ( key, by ) => {
			const moveRow = vi.fn();
			const list = listWith( { moveRow } );
			list.rows[ 2 ].focus();

			const keydown = press( key, { altKey: true } );

			expect( moveRow ).toHaveBeenCalledWith( 2, by );
			expect( list.goTo ).not.toHaveBeenCalled();
			expect( keydown.defaultPrevented ).toBe( true );
		} );

		it( 'leaves Alt with the arrows to the browser in a list whose rows do not move', () => {
			const list = listWith();
			list.rows[ 2 ].focus();

			const keydown = press( 'ArrowDown', { altKey: true } );

			expect( list.goTo ).not.toHaveBeenCalled();
			expect( keydown.defaultPrevented ).toBe( false );
		} );
	} );
} );
