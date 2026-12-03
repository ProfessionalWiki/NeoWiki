import { afterEach, describe, expect, it } from 'vitest';
import { focusFirstValueControl } from '@/components/common/valueControlFocus';

describe( 'focusFirstValueControl', () => {

	afterEach( () => {
		document.body.innerHTML = '';
	} );

	function container( html: string ): HTMLElement {
		document.body.innerHTML = `<div>${ html }</div>`;
		return document.body.firstElementChild as HTMLElement;
	}

	it( 'focuses the checked radio of a radio group that comes first', () => {
		const fields = container(
			'<input type="radio" name="show" value="words"><input type="radio" name="show" value="edtf" checked><input type="text">',
		);

		focusFirstValueControl( fields );

		expect( ( document.activeElement as HTMLInputElement ).value ).toBe( 'edtf' );
	} );

	it( 'focuses the first radio of a group where none is checked', () => {
		const fields = container( '<input type="radio" name="show" value="words"><input type="radio" name="show" value="edtf">' );

		focusFirstValueControl( fields );

		expect( ( document.activeElement as HTMLInputElement ).value ).toBe( 'words' );
	} );

} );
