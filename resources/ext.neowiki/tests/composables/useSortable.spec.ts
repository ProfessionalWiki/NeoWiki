import { describe, it, expect, vi, afterEach, beforeEach, onTestFinished } from 'vitest';
import { useSortable, UseSortableOptions } from '@/composables/useSortable';
import { nextTick, Ref, ref } from 'vue';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { deferred, lazyComponentsRendered } from '../VueTestHelpers.ts';

const mockDestroy = vi.fn();
const mockCreate = vi.fn<( container: any, options: any ) => any>( () => ( { destroy: mockDestroy } ) );

vi.mock( 'sortablejs', () => ( {
	default: {
		create: ( container: any, options: any ) => mockCreate( container, options ),
	},
} ) );

enableAutoUnmount( afterEach );

beforeEach( () => {
	mockCreate.mockClear();
	mockDestroy.mockClear();
} );

async function mountComposable( containerRef: Ref<HTMLElement | null>, options: UseSortableOptions ): Promise<void> {
	mount( {
		setup() {
			useSortable( containerRef, options );
			return () => null;
		},
	} );
	await lazyComponentsRendered();
}

function lastOptions(): any {
	const calls = mockCreate.mock.calls;
	return calls[ calls.length - 1 ][ 1 ];
}

describe( 'useSortable', () => {

	it( 'creates a SortableJS instance on mount with a valid container', async () => {
		const container = document.createElement( 'ul' );
		const containerRef = ref<HTMLElement | null>( container );

		await mountComposable( containerRef, { handle: '.handle', onReorder: vi.fn() } );

		expect( mockCreate ).toHaveBeenCalledWith( container, expect.objectContaining( {
			handle: '.handle',
			animation: 150,
		} ) );
	} );

	it( 'does not create a SortableJS instance when container is null', async () => {
		const containerRef = ref<HTMLElement | null>( null );

		await mountComposable( containerRef, { onReorder: vi.fn() } );

		expect( mockCreate ).not.toHaveBeenCalled();
	} );

	it( 'omits sort, group, and draggable from sortablejs options when not provided (preserves sortablejs defaults)', async () => {
		const containerRef = ref<HTMLElement | null>( document.createElement( 'ul' ) );

		await mountComposable( containerRef, { onReorder: vi.fn() } );

		const optsPassed = lastOptions();
		// sortablejs defaults sort to true; passing `sort: undefined` would clobber that.
		// Same for group — it has internal default-group handling that breaks if you
		// force an `undefined` value into the options object. draggable defaults to
		// '>*'; forcing `undefined` would make nothing draggable.
		expect( 'sort' in optsPassed ).toBe( false );
		expect( 'group' in optsPassed ).toBe( false );
		expect( 'draggable' in optsPassed ).toBe( false );
	} );

	it( 'passes sort and group through when explicitly provided', async () => {
		const containerRef = ref<HTMLElement | null>( document.createElement( 'ul' ) );
		const group = { name: 'subjects', pull: true, put: true };

		await mountComposable( containerRef, { sort: false, group } );

		const optsPassed = lastOptions();
		expect( optsPassed.sort ).toBe( false );
		expect( optsPassed.group ).toEqual( group );
	} );

	it( 'passes draggable through when explicitly provided', async () => {
		const containerRef = ref<HTMLElement | null>( document.createElement( 'ul' ) );

		await mountComposable( containerRef, { draggable: '.item:not(.item--hidden)' } );

		expect( lastOptions().draggable ).toBe( '.item:not(.item--hidden)' );
	} );

	it( 'creates a SortableJS instance when the container ref becomes non-null after mount', async () => {
		// Mirrors what happens when the sortable container is rendered behind
		// a v-if that flips after an async load.
		const containerRef = ref<HTMLElement | null>( null );
		await mountComposable( containerRef, { onReorder: vi.fn() } );
		expect( mockCreate ).not.toHaveBeenCalled();

		const container = document.createElement( 'ul' );
		containerRef.value = container;
		await flushPromises();

		expect( mockCreate ).toHaveBeenCalledWith( container, expect.anything() );
	} );

	it( 'reverts DOM and calls onReorder on within-container drag, in that order', async () => {
		const container = document.createElement( 'ul' );
		const child0 = document.createElement( 'li' );
		const child1 = document.createElement( 'li' );
		const child2 = document.createElement( 'li' );
		container.append( child0, child1, child2 );
		const containerRef = ref<HTMLElement | null>( container );
		let domAtEmitTime: Element[] = [];
		const onReorder = vi.fn( () => {
			domAtEmitTime = Array.from( container.children );
		} );

		await mountComposable( containerRef, { onReorder } );

		// SortableJS has moved child0 to the end before onEnd fires.
		container.removeChild( child0 );
		container.appendChild( child0 );

		lastOptions().onEnd( {
			item: child0,
			from: container,
			to: container,
			oldIndex: 0,
			newIndex: 2,
		} );

		expect( onReorder ).toHaveBeenCalledWith( 0, 2 );
		// The revert must run before onReorder fires so the consumer's reactive
		// update lands on a clean DOM.
		expect( domAtEmitTime ).toEqual( [ child0, child1, child2 ] );
	} );

	it( 'does not call onReorder when old and new indices are the same', async () => {
		const container = document.createElement( 'ul' );
		const child0 = document.createElement( 'li' );
		container.appendChild( child0 );
		const containerRef = ref<HTMLElement | null>( container );
		const onReorder = vi.fn();

		await mountComposable( containerRef, { onReorder } );

		lastOptions().onEnd( {
			item: child0,
			from: container,
			to: container,
			oldIndex: 0,
			newIndex: 0,
		} );

		expect( onReorder ).not.toHaveBeenCalled();
	} );

	it( 'does not call onReorder on cross-container drag (onAdd handles that on the destination)', async () => {
		const source = document.createElement( 'ul' );
		const destination = document.createElement( 'ul' );
		const item = document.createElement( 'li' );
		source.appendChild( item );
		const containerRef = ref<HTMLElement | null>( source );
		const onReorder = vi.fn();

		await mountComposable( containerRef, { onReorder } );

		// SortableJS has moved the item to the destination before onEnd fires.
		source.removeChild( item );
		destination.appendChild( item );

		lastOptions().onEnd( {
			item,
			from: source,
			to: destination,
			oldIndex: 0,
			newIndex: 0,
		} );

		expect( onReorder ).not.toHaveBeenCalled();
	} );

	it( 'reverts DOM in onEnd for cross-container drag (item returns to source)', async () => {
		const source = document.createElement( 'ul' );
		const destination = document.createElement( 'ul' );
		const item = document.createElement( 'li' );
		source.appendChild( item );
		const containerRef = ref<HTMLElement | null>( source );

		await mountComposable( containerRef, {} );

		// SortableJS has moved the item to the destination before onEnd fires on source.
		source.removeChild( item );
		destination.appendChild( item );

		lastOptions().onEnd( {
			item,
			from: source,
			to: destination,
			oldIndex: 0,
			newIndex: 0,
		} );

		expect( Array.from( source.children ) ).toEqual( [ item ] );
		expect( Array.from( destination.children ) ).toEqual( [] );
	} );

	it( 'reports each place a dragged item passes through, counted from where the drag started', async () => {
		const container = document.createElement( 'ul' );
		const onMove = vi.fn();

		await mountComposable( ref<HTMLElement | null>( container ), { onMove } );
		lastOptions().onChange( { from: container, to: container, oldIndex: 0, newIndex: 1 } );
		lastOptions().onChange( { from: container, to: container, oldIndex: 0, newIndex: 2 } );

		expect( onMove.mock.calls ).toEqual( [ [ 0, 1 ], [ 0, 2 ] ] );
	} );

	it( 'reports an item a drag brings in from another list, and the place it would take', async () => {
		const container = document.createElement( 'ul' );
		const other = document.createElement( 'ul' );
		const item = document.createElement( 'li' );
		const onMove = vi.fn();
		const onMoveIn = vi.fn();

		await mountComposable( ref<HTMLElement | null>( container ), { onMove, onMoveIn } );
		lastOptions().onChange( { from: other, to: container, oldIndex: 3, newIndex: 1, item } );

		expect( onMoveIn ).toHaveBeenCalledWith( item, 1 );
		expect( onMove ).not.toHaveBeenCalled();
	} );

	it( 'reports the end of a drag, whether or not it moved the item', async () => {
		const container = document.createElement( 'ul' );
		const item = document.createElement( 'li' );
		container.appendChild( item );
		const onDragEnd = vi.fn();

		await mountComposable( ref<HTMLElement | null>( container ), { onDragEnd } );
		lastOptions().onEnd( { item, from: container, to: container, oldIndex: 0, newIndex: 0 } );

		expect( onDragEnd ).toHaveBeenCalledOnce();
	} );

	it( 'does not require onReorder or onDropIn to be present', async () => {
		const container = document.createElement( 'ul' );
		const item = document.createElement( 'li' );
		container.appendChild( item );
		const containerRef = ref<HTMLElement | null>( container );

		await mountComposable( containerRef, {} );
		expect( () => {
			lastOptions().onEnd( {
				item,
				from: container,
				to: container,
				oldIndex: 0,
				newIndex: 0,
			} );
			lastOptions().onAdd( { item: document.createElement( 'li' ) } );
		} ).not.toThrow();
	} );

	// SortableJS is the largest part of what readers would otherwise download with ext.neowiki, and only editors sort.
	it( 'leaves SortableJS unloaded until there is a container to make sortable', async () => {
		const sortableLoaded = vi.fn();
		vi.resetModules();
		vi.doMock( 'sortablejs', () => {
			sortableLoaded();
			return { default: { create: mockCreate } };
		} );
		onTestFinished( () => vi.doUnmock( 'sortablejs' ) );
		const { useSortable: freshUseSortable } = await import( '@/composables/useSortable' );

		mount( {
			setup() {
				freshUseSortable( ref<HTMLElement | null>( null ), {} );
				return () => null;
			},
		} );
		await lazyComponentsRendered();

		expect( sortableLoaded ).not.toHaveBeenCalled();
	} );

	it( 'makes nothing sortable of a container that went away while SortableJS loaded', async () => {
		const loading = deferred<void>();
		vi.resetModules();
		vi.doMock( 'sortablejs', async () => {
			await loading.promise;
			return { default: { create: mockCreate } };
		} );
		onTestFinished( () => vi.doUnmock( 'sortablejs' ) );
		const { useSortable: freshUseSortable } = await import( '@/composables/useSortable' );
		const containerRef = ref<HTMLElement | null>( document.createElement( 'ul' ) );
		mount( {
			setup() {
				freshUseSortable( containerRef, {} );
				return () => null;
			},
		} );
		await nextTick();

		containerRef.value = null;
		await nextTick();
		loading.resolve();
		await lazyComponentsRendered();

		expect( mockCreate ).not.toHaveBeenCalled();
	} );

	it( 'makes a container that went away and came back while SortableJS loaded sortable once', async () => {
		const loading = deferred<void>();
		vi.resetModules();
		vi.doMock( 'sortablejs', async () => {
			await loading.promise;
			return { default: { create: mockCreate } };
		} );
		onTestFinished( () => vi.doUnmock( 'sortablejs' ) );
		const { useSortable: freshUseSortable } = await import( '@/composables/useSortable' );
		const container = document.createElement( 'ul' );
		const containerRef = ref<HTMLElement | null>( container );
		mount( {
			setup() {
				freshUseSortable( containerRef, {} );
				return () => null;
			},
		} );
		await nextTick();

		containerRef.value = null;
		await nextTick();
		containerRef.value = container;
		await nextTick();
		loading.resolve();
		await lazyComponentsRendered();

		expect( mockCreate ).toHaveBeenCalledTimes( 1 );
	} );

} );
