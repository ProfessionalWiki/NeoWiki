import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { effectScope, nextTick, ref } from 'vue';
import { EditorOpening } from '@/presentation/EditorOpening.ts';
import { deferred, setupMwMock } from '../VueTestHelpers.ts';

describe( 'EditorOpening', () => {

	let opening: EditorOpening;

	beforeEach( () => {
		setupMwMock( { functions: [ 'msg', 'notify' ] } );
		opening = new EditorOpening();
	} );

	function failingCodeLoad(): Promise<unknown> {
		return opening.codeLoader( () => Promise.reject( new Error( 'Failed dependency: ext.neowiki.editing' ) ) )();
	}

	async function failedCodeLoad(): Promise<void> {
		await failingCodeLoad().catch( () => undefined );
	}

	it( 'is opening an editor from the start of an open until the open settles', async () => {
		const read = deferred<void>();

		opening.open( () => read.promise );
		const whileReading = opening.inProgress.value;
		read.resolve();
		await flushPromises();

		expect( whileReading ).toBe( true );
		expect( opening.inProgress.value ).toBe( false );
	} );

	it( 'starts loading the editors\' code as an editor opens, while its opener still reads', async () => {
		const editingCodeLoaded = vi.fn();
		vi.resetModules();
		vi.doMock( '@/editing', () => {
			editingCodeLoaded();
			return {};
		} );
		onTestFinished( () => vi.doUnmock( '@/editing' ) );
		// An EditorOpening of its own, as an earlier test's opening has already imported the real code.
		const { EditorOpening: FreshOpening } = await import( '@/presentation/EditorOpening.ts' );

		new FreshOpening().open( () => deferred<void>().promise );
		await vi.dynamicImportSettled();

		expect( editingCodeLoaded ).toHaveBeenCalled();
	} );

	it( 'is opening an editor while an editor\'s code loads', async () => {
		const code = deferred<void>();

		opening.codeLoader( () => code.promise )();
		const whileLoading = opening.inProgress.value;
		code.resolve();
		await flushPromises();

		expect( whileLoading ).toBe( true );
		expect( opening.inProgress.value ).toBe( false );
	} );

	it( 'is opening an editor until its code has loaded, after the read that opened it settled', async () => {
		const read = deferred<void>();
		opening.open( () => read.promise );
		opening.codeLoader( () => deferred<void>().promise )();

		read.resolve();
		await flushPromises();

		expect( opening.inProgress.value ).toBe( true );
	} );

	it( 'is opening an editor while an editor waits to show', async () => {
		const waiting = ref( true );
		effectScope().run( () => opening.holdWhile( () => waiting.value ) );
		const whileWaiting = opening.inProgress.value;

		waiting.value = false;
		await nextTick();

		expect( whileWaiting ).toBe( true );
		expect( opening.inProgress.value ).toBe( false );
	} );

	it( 'is opening the next editor after one that showed went away', () => {
		const waiting = ref( true );
		const scope = effectScope();
		scope.run( () => opening.holdWhile( () => waiting.value ) );
		waiting.value = false;
		scope.stop();

		opening.open( () => deferred<void>().promise );

		expect( opening.inProgress.value ).toBe( true );
	} );

	it( 'is no longer opening an editor that went away before it showed', () => {
		const scope = effectScope();
		scope.run( () => opening.holdWhile( () => true ) );

		scope.stop();

		expect( opening.inProgress.value ).toBe( false );
	} );

	it( 'opens nothing while another editor is opening', () => {
		const second = vi.fn();
		opening.open( () => deferred<void>().promise );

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
			await expect( failingCodeLoad() ).rejects.toThrow();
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
