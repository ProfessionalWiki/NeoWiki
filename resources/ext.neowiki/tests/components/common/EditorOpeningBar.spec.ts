import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import EditorOpeningBar from '@/components/common/EditorOpeningBar.vue';
import { editorOpening } from '@/presentation/EditorOpening.ts';
import { accessibleName, createI18nMock, deferred, holdAnotherEditorOpening } from '../../VueTestHelpers.ts';

enableAutoUnmount( afterEach );

describe( 'EditorOpeningBar', () => {

	const A_WHILE_MS = 300;

	beforeEach( () => {
		vi.useFakeTimers( { toFake: [ 'setTimeout', 'clearTimeout' ] } );
	} );

	afterEach( () => {
		vi.useRealTimers();
	} );

	function mountBar(): void {
		mount( EditorOpeningBar, { attachTo: document.body, global: { mocks: { $i18n: createI18nMock() } } } );
	}

	function progressBarNames(): string[] {
		return Array.from( document.querySelectorAll( '[role="progressbar"]' ) ).map( accessibleName );
	}

	async function waitMs( ms: number ): Promise<void> {
		vi.advanceTimersByTime( ms );
		await nextTick();
	}

	async function holdOpening(): Promise<void> {
		holdAnotherEditorOpening();
		await nextTick();
	}

	/** Starts an opening, returning what ends it. */
	async function startOpening(): Promise<() => Promise<void>> {
		const open = deferred<void>();
		editorOpening.open( () => open.promise );
		await nextTick();

		return async () => {
			open.resolve();
			await flushPromises();
			await waitMs( 0 );
		};
	}

	it( 'shows a progress bar once an editor has been opening for a while', async () => {
		mountBar();
		await holdOpening();

		await waitMs( A_WHILE_MS );

		expect( progressBarNames() ).toEqual( [ 'neowiki-editor-opening' ] );
	} );

	// An editor that opens this soon would only flash the bar before its dialog covers it.
	it( 'shows no progress bar while an editor has only just started opening', async () => {
		mountBar();
		await holdOpening();

		await waitMs( A_WHILE_MS - 1 );

		expect( progressBarNames() ).toEqual( [] );
	} );

	it( 'shows no progress bar while no editor is opening', () => {
		mountBar();

		expect( progressBarNames() ).toEqual( [] );
	} );

	it( 'hides the progress bar once the editor has opened', async () => {
		mountBar();
		const endOpening = await startOpening();
		await waitMs( A_WHILE_MS );

		await endOpening();

		expect( progressBarNames() ).toEqual( [] );
	} );

	// As when the editor's code has loaded and the editor, about to render, holds the opening next.
	it( 'keeps the progress bar while the opening passes from one hold to the next', async () => {
		mountBar();
		const open = deferred<void>();
		editorOpening.open( () => open.promise );
		await nextTick();
		await waitMs( A_WHILE_MS );

		open.resolve();
		await flushPromises();
		await holdOpening();
		await waitMs( 0 );

		expect( progressBarNames() ).toEqual( [ 'neowiki-editor-opening' ] );
	} );

	it( 'counts the while from the start of the opening in progress, not of one that ended', async () => {
		mountBar();
		const endFirstOpening = await startOpening();
		await waitMs( A_WHILE_MS - 100 );
		await endFirstOpening();
		await holdOpening();

		await waitMs( 100 );

		expect( progressBarNames() ).toEqual( [] );
	} );

} );
