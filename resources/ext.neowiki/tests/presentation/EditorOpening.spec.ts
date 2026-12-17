import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { effectScope, ref } from 'vue';
import { EditorOpening } from '@/presentation/EditorOpening.ts';
import { setupMwMock } from '../VueTestHelpers.ts';

interface Deferred {
	promise: Promise<void>;
	resolve: () => void;
	reject: ( error: Error ) => void;
}

function deferred(): Deferred {
	let resolve!: () => void;
	let reject!: ( error: Error ) => void;

	const promise = new Promise<void>( ( resolvePromise, rejectPromise ) => {
		resolve = resolvePromise;
		reject = rejectPromise;
	} );

	return { promise, resolve, reject };
}

describe( 'EditorOpening', () => {

	let opening: EditorOpening;

	beforeEach( () => {
		setupMwMock( { functions: [ 'msg', 'notify' ] } );
		opening = new EditorOpening();
	} );

	async function failedCodeLoad(): Promise<void> {
		await opening.codeLoader( () => Promise.reject( new Error( 'Failed dependency: ext.neowiki' ) ) )().catch( () => undefined );
	}

	it( 'is opening an editor from the start of an open until the open settles', async () => {
		const read = deferred();

		opening.open( () => read.promise );
		const whileReading = opening.inProgress.value;
		read.resolve();
		await flushPromises();

		expect( whileReading ).toBe( true );
		expect( opening.inProgress.value ).toBe( false );
	} );

	it( 'is opening an editor while an editor\'s code loads', async () => {
		const code = deferred();

		opening.codeLoader( () => code.promise )();
		const whileLoading = opening.inProgress.value;
		code.resolve();
		await flushPromises();

		expect( whileLoading ).toBe( true );
		expect( opening.inProgress.value ).toBe( false );
	} );

	// The editor's code starts loading as the opener finishes reading what the editor shows.
	it( 'is opening an editor until its code has loaded, after the read that opened it settled', async () => {
		const read = deferred();
		opening.open( () => read.promise );
		opening.codeLoader( () => deferred().promise )();

		read.resolve();
		await flushPromises();

		expect( opening.inProgress.value ).toBe( true );
	} );

	it( 'is opening an editor while an editor waits to show', () => {
		const waiting = ref( true );
		effectScope().run( () => opening.holdWhile( () => waiting.value ) );
		const whileWaiting = opening.inProgress.value;

		waiting.value = false;

		expect( whileWaiting ).toBe( true );
		expect( opening.inProgress.value ).toBe( false );
	} );

	it( 'is no longer opening an editor that went away before it showed', () => {
		const scope = effectScope();
		scope.run( () => opening.holdWhile( () => true ) );

		scope.stop();

		expect( opening.inProgress.value ).toBe( false );
	} );

	it( 'opens nothing while another editor is opening', () => {
		const second = vi.fn();
		opening.open( () => deferred().promise );

		opening.open( second );

		expect( second ).not.toHaveBeenCalled();
	} );

	it( 'opens nothing while an editor\'s code loads', () => {
		const second = vi.fn();
		opening.codeLoader( () => deferred().promise )();

		opening.open( second );

		expect( second ).not.toHaveBeenCalled();
	} );

	it( 'opens an editor once the one before it settled', async () => {
		const second = vi.fn();
		await opening.open( () => Promise.resolve() );

		await opening.open( second );

		expect( second ).toHaveBeenCalled();
	} );

	it( 'hands an editor the code that loaded', async () => {
		const code = { default: 'SubjectEditorDialog' };

		expect( await opening.codeLoader( () => Promise.resolve( code ) )() ).toBe( code );
	} );

	describe( 'when an editor\'s code fails to load', () => {

		it( 'tells the viewer to reload the page', async () => {
			await failedCodeLoad();

			expect( mw.notify ).toHaveBeenCalledWith( 'neowiki-editor-load-error', expect.objectContaining( { type: 'error' } ) );
		} );

		// What defineAsyncComponent needs to leave the editor unrendered.
		it( 'fails the editor\'s load', async () => {
			await expect( opening.codeLoader( () => Promise.reject( new Error( 'Failed dependency: ext.neowiki' ) ) )() )
				.rejects.toThrow();
		} );

		it( 'is no longer opening an editor', async () => {
			await failedCodeLoad();

			expect( opening.inProgress.value ).toBe( false );
		} );

		it( 'answers each later open with the same message instead of opening', async () => {
			const later = vi.fn();
			await failedCodeLoad();
			vi.mocked( mw.notify ).mockClear();

			await opening.open( later );
			await opening.open( later );

			expect( later ).not.toHaveBeenCalled();
			expect( mw.notify ).toHaveBeenCalledTimes( 2 );
			expect( mw.notify ).toHaveBeenLastCalledWith( 'neowiki-editor-load-error', expect.objectContaining( { type: 'error' } ) );
		} );

	} );

} );
