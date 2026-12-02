import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { useKeyPress } from '@/composables/useKeyPress.ts';
import { dispatchKey } from '../VueTestHelpers.ts';

describe( 'useKeyPress', () => {
	function elementWithPress( keys: string[] ): { element: HTMLElement; act: ReturnType<typeof vi.fn> } {
		const act = vi.fn();
		const { onKeydown, onKeyup } = useKeyPress( keys, act );
		const element = document.createElement( 'button' );
		element.addEventListener( 'keydown', onKeydown );
		element.addEventListener( 'keyup', onKeyup );
		document.body.append( element );
		onTestFinished( () => element.remove() );

		return { element, act };
	}

	it( 'acts when a press of its key ends', () => {
		const { element, act } = elementWithPress( [ 'Enter' ] );

		dispatchKey( element, 'keydown', 'Enter' );
		expect( act ).not.toHaveBeenCalled();

		dispatchKey( element, 'keyup', 'Enter' );
		expect( act ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'acts on each of its keys', () => {
		const { element, act } = elementWithPress( [ 'Enter', ' ' ] );

		dispatchKey( element, 'keydown', ' ' );
		dispatchKey( element, 'keyup', ' ' );

		expect( act ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'does not act on a key held down since before it got the focus', () => {
		const { element, act } = elementWithPress( [ 'Enter' ] );

		dispatchKey( element, 'keydown', 'Enter', { repeat: true } );
		dispatchKey( element, 'keyup', 'Enter' );

		expect( act ).not.toHaveBeenCalled();
	} );

	it( 'acts once for a press, whatever releases follow it', () => {
		const { element, act } = elementWithPress( [ 'Enter' ] );

		dispatchKey( element, 'keydown', 'Enter' );
		dispatchKey( element, 'keyup', 'Enter' );
		dispatchKey( element, 'keyup', 'Enter' );

		expect( act ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'does not act on the release of a press that went down elsewhere', () => {
		const { element, act } = elementWithPress( [ 'Enter' ] );

		dispatchKey( element, 'keyup', 'Enter' );

		expect( act ).not.toHaveBeenCalled();
	} );

	it( 'does not act on the release of a press that went down on another element sharing its handlers', () => {
		const act = vi.fn();
		const { onKeydown, onKeyup } = useKeyPress( [ 'Enter' ], act );
		const [ first, second ] = [ document.createElement( 'li' ), document.createElement( 'li' ) ];
		for ( const row of [ first, second ] ) {
			row.addEventListener( 'keydown', onKeydown );
			row.addEventListener( 'keyup', onKeyup );
		}

		dispatchKey( first, 'keydown', 'Enter' );
		dispatchKey( second, 'keyup', 'Enter' );

		expect( act ).not.toHaveBeenCalled();
	} );

	it( 'forgets a press whose release went elsewhere once the key goes down again', () => {
		const { element, act } = elementWithPress( [ 'Enter' ] );

		dispatchKey( element, 'keydown', 'Enter' );
		dispatchKey( element, 'keydown', 'Enter', { ctrlKey: true } );
		dispatchKey( element, 'keyup', 'Enter', { ctrlKey: true } );

		expect( act ).not.toHaveBeenCalled();
	} );

	it( 'does not act on the key that ends an input-method composition', () => {
		const { element, act } = elementWithPress( [ 'Enter' ] );

		dispatchKey( element, 'keydown', 'Enter', { isComposing: true } );
		dispatchKey( element, 'keyup', 'Enter' );

		expect( act ).not.toHaveBeenCalled();
	} );

	it( 'keeps the browser from acting on the press, its repeats and its release', () => {
		const { element } = elementWithPress( [ ' ' ] );

		expect( dispatchKey( element, 'keydown', ' ' ).defaultPrevented ).toBe( true );
		expect( dispatchKey( element, 'keydown', ' ', { repeat: true } ).defaultPrevented ).toBe( true );
		expect( dispatchKey( element, 'keyup', ' ' ).defaultPrevented ).toBe( true );
	} );

	it( 'does not act on the key that ends a composition in Safari, which marks it by its key code alone', () => {
		const { element, act } = elementWithPress( [ 'Enter' ] );

		dispatchKey( element, 'keydown', 'Enter', { keyCode: 229 } );
		dispatchKey( element, 'keyup', 'Enter' );

		expect( act ).not.toHaveBeenCalled();
	} );

	it( 'leaves the browser its action for the key that ends an input-method composition', () => {
		const { element } = elementWithPress( [ 'Enter' ] );

		expect( dispatchKey( element, 'keydown', 'Enter', { isComposing: true } ).defaultPrevented ).toBe( false );
	} );

	it.each( [
		[ 'Control', { ctrlKey: true } ],
		[ 'Command', { metaKey: true } ],
		[ 'Alt', { altKey: true } ],
	] )( 'leaves a press with %s to the shortcuts around it', ( _modifier, modifier ) => {
		const { element, act } = elementWithPress( [ 'Enter' ] );

		const keydown = dispatchKey( element, 'keydown', 'Enter', modifier );
		dispatchKey( element, 'keyup', 'Enter', modifier );

		expect( keydown.defaultPrevented ).toBe( false );
		expect( act ).not.toHaveBeenCalled();
	} );

	it( 'leaves other keys alone', () => {
		const { element, act } = elementWithPress( [ 'Enter' ] );

		const keydown = dispatchKey( element, 'keydown', 'a' );
		dispatchKey( element, 'keyup', 'a' );

		expect( keydown.defaultPrevented ).toBe( false );
		expect( act ).not.toHaveBeenCalled();
	} );
} );
