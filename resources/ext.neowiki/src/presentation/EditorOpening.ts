import { computed, defineAsyncComponent, defineComponent, onScopeDispose, ref, shallowReactive, watch } from 'vue';
import type { AsyncComponentLoader, Component } from 'vue';

// Closing makes the host's next opening a change the editor sees. A host that renders the editor only while it is
// open gets the message from the code loader instead, which Vue runs again for each new render.
const FailedEditor = defineComponent( {
	props: {
		open: { type: Boolean, default: false },
	},
	emits: [ 'update:open' ],
	setup( props, { emit } ) {
		emit( 'update:open', false );

		watch( () => props.open, ( open ) => {
			if ( open ) {
				notifyCodeFailure();
				emit( 'update:open', false );
			}
		} );

		return (): null => null;
	},
} );

/**
 * Opens NeoWiki's editors one at a time: each is a modal dialog, and its code may still have to load. A click on a
 * control that opens one starts the opening, which lasts until the editor shows or fails to, and meanwhile the other
 * controls open nothing.
 */
export class EditorOpening {

	// A count rather than a flag: an editor's code starts loading as its opener finishes reading what it shows.
	private readonly pending = ref( 0 );

	private codeFailed = false;

	private readonly holds = shallowReactive( new Set<() => boolean>() );

	public readonly inProgress = computed(
		() => this.pending.value > 0 || [ ...this.holds ].some( ( waiting ) => waiting() ),
	);

	public constructor( private readonly loadCode: () => void ) {
	}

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

		// So that the editing code downloads while the opener reads what its editor shows, not after.
		this.loadCode();
		await this.whilePending( open );
	}

	/**
	 * Holds the opening while `waiting` holds, for an editor that shows only once it has read what it needs, and lets go
	 * when the scope calling this ends.
	 */
	public holdWhile( waiting: () => boolean ): void {
		this.holds.add( waiting );
		onScopeDispose( () => this.holds.delete( waiting ) );
	}

	/**
	 * An editor whose code loads as it first renders, holding the opening meanwhile. Render it only once the viewer
	 * opens it: rendered with the page, it would hold every editor's opening until its code arrives. Once its code has
	 * failed to load, the editor answers each opening, through `open` or a new render, with the message to reload the
	 * page, and sets `open` back to false.
	 */
	public lazyComponent<T extends Component>( load: AsyncComponentLoader<T> ): T {
		return defineAsyncComponent( { loader: this.codeLoader( load ), errorComponent: FailedEditor } );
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

/**
 * A failed load surfaces once an editor's own code loader fails.
 */
export function loadEditingCode(): void {
	import( '@/editing' ).catch( () => undefined );
}

function notifyCodeFailure(): void {
	mw.notify( mw.msg( 'neowiki-editor-load-error' ), { type: 'error', tag: 'neowiki-editor-load-error' } );
}

export const editorOpening = new EditorOpening( loadEditingCode );
