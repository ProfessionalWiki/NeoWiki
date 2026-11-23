import { describe, it, expect } from 'vitest';
import { nextTick, ref } from 'vue';
import { useOpenedOnce } from '@/composables/useOpenedOnce';

describe( 'useOpenedOnce', () => {

	it( 'is false while the dialog has not opened', () => {
		const open = ref( false );

		expect( useOpenedOnce( () => open.value ).value ).toBe( false );
	} );

	it( 'turns true when the dialog opens', async () => {
		const open = ref( false );
		const openedOnce = useOpenedOnce( () => open.value );

		open.value = true;
		await nextTick();

		expect( openedOnce.value ).toBe( true );
	} );

	it( 'stays true once the dialog closes', async () => {
		const open = ref( false );
		const openedOnce = useOpenedOnce( () => open.value );
		open.value = true;
		await nextTick();

		open.value = false;
		await nextTick();

		expect( openedOnce.value ).toBe( true );
	} );

	it( 'is true for a dialog already open', () => {
		expect( useOpenedOnce( () => true ).value ).toBe( true );
	} );

} );
