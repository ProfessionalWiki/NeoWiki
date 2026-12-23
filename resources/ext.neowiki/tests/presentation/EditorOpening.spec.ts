import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { effectScope, h, nextTick, ref } from 'vue';
import type { Component, Ref } from 'vue';
import { EditorOpening } from '@/presentation/EditorOpening.ts';
import { deferred, setupMwMock } from '../VueTestHelpers.ts';

describe( 'EditorOpening', () => {

	let opening: EditorOpening;

	beforeEach( () => {
		setupMwMock( { functions: [ 'msg', 'notify' ] } );
		opening = new EditorOpening( () => undefined );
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

	it( 'starts loading the editing code as an editor opens, while its opener still reads', () => {
		const loadEditingCode = vi.fn();

		new EditorOpening( loadEditingCode ).open( () => deferred<void>().promise );

		expect( loadEditingCode ).toHaveBeenCalled();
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

	// As a host that sets its editor's open state itself, rather than through open(), would.
	describe( 'when a lazily loaded editor\'s code fails to load', () => {

		function failedEditor(): Component {
			return opening.lazyComponent( () => Promise.reject( new Error( 'Failed dependency: ext.neowiki.pages' ) ) );
		}

		// Vue reports each failed load as an unhandled error.
		const quietly = { global: { config: { errorHandler: (): undefined => undefined } } };

		function boundTo( open: Ref<boolean> ): Record<string, unknown> {
			return { open: open.value, 'onUpdate:open': ( value: boolean ) => {
				open.value = value;
			} };
		}

		// As the Subject editor keeps the Schema editor and toggles it.
		function mountTogglingHost( editor: Component, open: Ref<boolean> ): void {
			mount( { setup: () => () => h( editor, boundTo( open ) ) }, quietly );
		}

		// As the Subject creator renders the Schema creator only while it is open.
		function mountRemountingHost( editor: Component, open: Ref<boolean> ): void {
			mount( { setup: () => () => open.value ? h( editor, boundTo( open ) ) : null }, quietly );
		}

		it( 'closes, so that its host can open it again', async () => {
			const open = ref( true );
			mountTogglingHost( failedEditor(), open );
			await flushPromises();

			expect( open.value ).toBe( false );
		} );

		it.each( [
			[ 'keeps it', mountTogglingHost ],
			[ 'renders it only while it is open', mountRemountingHost ],
		] )( 'tells the viewer to reload the page when a host that %s opens it again', async ( _host, mountHost ) => {
			const open = ref( true );
			mountHost( failedEditor(), open );
			await flushPromises();
			vi.mocked( mw.notify ).mockClear();

			open.value = true;
			await flushPromises();

			expect( mw.notify ).toHaveBeenCalledWith( 'neowiki-editor-load-error', expect.objectContaining( { type: 'error' } ) );
		} );

	} );

} );
