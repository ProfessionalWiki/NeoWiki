import type Sortable from 'sortablejs';
import { Ref, watch } from 'vue';

export interface UseSortableOptions {
	handle?: string;
	draggable?: string;
	ghostClass?: string;
	group?: Sortable.Options[ 'group' ];
	sort?: boolean;
	onReorder?: ( oldIndex: number, newIndex: number ) => void;
	/** Each time a drag within the container moves its item to another place, before the drop. */
	onMove?: ( oldIndex: number, newIndex: number ) => void;
	/** Each time a drag from another list moves its item to a place in this one, before the drop. */
	onMoveIn?: ( item: HTMLElement, newIndex: number ) => void;
	/** At the end of every drag, moved, cancelled or dropped where it started. */
	onDragEnd?: () => void;
	onDropIn?: ( item: HTMLElement, oldIndex: number | undefined, newIndex: number | undefined ) => void;
}

function sortableOptionsFrom( options: UseSortableOptions ): Sortable.Options {
	// Build options conditionally: sortablejs merges with its defaults using
	// Object.assign, so passing `undefined` for `sort`, `group`, or
	// `draggable` clobbers sortablejs's default (e.g. sort: true,
	// draggable: '>*') and silently disables reordering or makes nothing
	// draggable.
	const sortableOptions: Sortable.Options = {
		handle: options.handle,
		animation: 150,
		// A tap that shifts a few pixels on a touch screen stays a tap, so a handle that is also a button opens.
		fallbackTolerance: 4,
		ghostClass: options.ghostClass ?? 'ext-neowiki-property-list__item--ghost',
		onEnd: ( event ) => {
			// Revert sortablejs's DOM mutation FIRST so Vue can re-render from
			// store state without fighting it. Handles within-container
			// (currentParent === from) and cross-container (currentParent === to)
			// cases alike. Only after the revert do we emit, so the consumer's
			// reactive update lands on a clean DOM.
			const { item, from, to, oldIndex, newIndex } = event;
			const currentParent = item.parentNode;
			if ( currentParent !== null ) {
				currentParent.removeChild( item );
			}
			from.insertBefore( item, from.children[ oldIndex! ] || null );

			if ( from === to && oldIndex !== undefined && newIndex !== undefined && oldIndex !== newIndex ) {
				options.onReorder?.( oldIndex, newIndex );
			}

			options.onDragEnd?.();
		},
		onChange: ( { from, to, item, oldIndex, newIndex } ) => {
			if ( newIndex === undefined ) {
				return;
			}

			if ( from !== to ) {
				options.onMoveIn?.( item, newIndex );
			} else if ( oldIndex !== undefined ) {
				options.onMove?.( oldIndex, newIndex );
			}
		},
		onAdd: ( event ) => {
			options.onDropIn?.( event.item, event.oldIndex, event.newIndex );
		},
	};
	if ( options.group !== undefined ) {
		sortableOptions.group = options.group;
	}
	if ( options.sort !== undefined ) {
		sortableOptions.sort = options.sort;
	}
	if ( options.draggable !== undefined ) {
		sortableOptions.draggable = options.draggable;
	}

	return sortableOptions;
}

export function useSortable( containerRef: Ref<HTMLElement | null>, options: UseSortableOptions ): void {
	// The container may not be in the DOM at mount time (e.g. when its parent is rendered conditionally after an async
	// load), and can disappear or be replaced on re-render. `immediate` covers the case where the container is
	// already attached when this composable runs.
	watch(
		containerRef,
		async ( container, _previous, onCleanup ) => {
			if ( container === null ) {
				return;
			}

			let instance: Sortable | null = null;
			let replaced = false;
			onCleanup( () => {
				replaced = true;
				instance?.destroy();
			} );

			// Loaded on first use, so that its code comes with NeoWiki's own pages rather than with what every reader downloads.
			const { default: SortableJs } = await import( 'sortablejs' );

			if ( replaced ) {
				return;
			}

			instance = SortableJs.create( container, sortableOptionsFrom( options ) );
		},
		{ immediate: true, flush: 'post' },
	);
}
