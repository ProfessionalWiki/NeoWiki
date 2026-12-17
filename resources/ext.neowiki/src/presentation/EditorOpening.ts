import { computed, onScopeDispose, ref, watch } from 'vue';

/**
 * Opens NeoWiki's editors one at a time: each is a modal dialog, and its code may still have to load. A click on a
 * control that opens one starts the opening, which lasts until the editor shows or fails to, and meanwhile the other
 * controls open nothing.
 */
export class EditorOpening {

	// A count rather than a flag: an editor's code starts loading as its opener finishes reading what it shows.
	private readonly pending = ref( 0 );

	private codeFailed = false;

	public readonly inProgress = computed( () => this.pending.value > 0 );

	/**
	 * Runs `open` unless an editor is opening already. Once an editor's code failed to load, says so instead:
	 * ResourceLoader does not retry a module that failed, so only a reload brings the editors back.
	 */
	public async open( open: () => unknown ): Promise<void> {
		if ( this.codeFailed ) {
			notifyCodeFailure();
			return;
		}

		if ( this.inProgress.value ) {
			return;
		}

		await this.whilePending( open );
	}

	/**
	 * Holds the opening while `waiting` holds, for an editor that shows only once it has read what it needs, and lets go
	 * when the scope calling this ends.
	 */
	public holdWhile( waiting: () => boolean ): void {
		let held = false;

		const hold = ( isWaiting: boolean ): void => {
			if ( isWaiting !== held ) {
				held = isWaiting;
				this.pending.value += held ? 1 : -1;
			}
		};

		watch( waiting, hold, { immediate: true, flush: 'sync' } );
		onScopeDispose( () => hold( false ) );
	}

	/**
	 * A loader for defineAsyncComponent that holds the opening while the editor's code loads. When the code fails to
	 * load, it tells the viewer to reload the page, and every later open says so too.
	 */
	public codeLoader<T>( load: () => Promise<T> ): () => Promise<T> {
		return () => this.whilePending( load ).catch( ( error ) => {
			this.codeFailed = true;
			notifyCodeFailure();
			throw error;
		} );
	}

	private async whilePending<T>( work: () => T | Promise<T> ): Promise<T> {
		this.pending.value++;

		try {
			return await work();
		} finally {
			this.pending.value--;
		}
	}

}

function notifyCodeFailure(): void {
	mw.notify( mw.msg( 'neowiki-editor-load-error' ), { type: 'error', tag: 'neowiki-editor-load-error' } );
}

export const editorOpening = new EditorOpening();
