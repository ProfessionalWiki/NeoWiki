import { DOMWrapper, enableAutoUnmount, flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import PropertyList from '@/components/SchemaEditor/PropertyList.vue';
import { LABEL_ROW, propertyRow, SCHEMA_ROW, type PropertyListRow } from '@/components/SchemaEditor/PropertyListRow.ts';
import type { RemovedProperty } from '@/components/SchemaEditor/RemovedProperty.ts';
import { errorStatus, type ItemStatus } from '@/components/common/ItemStatus.ts';
import { PropertyDefinitionList } from '@/domain/PropertyDefinitionList.ts';
import { createPropertyDefinitionFromJson, PropertyName } from '@/domain/PropertyDefinition.ts';
import { TextType } from '@/domain/propertyTypes/Text.ts';
import { chooseReorderMove, createI18nMock, lastSortableOptions, liveRegionText, pressOn, REORDER_MESSAGES, setupMwMock, statusInWords } from '../../VueTestHelpers.ts';

vi.mock( '@/composables/useSortable.ts', () => ( {
	useSortable: vi.fn(),
} ) );

vi.mock( '@/NeoWikiServices.ts', () => {
	class MockNeoWikiServices {
		public static getComponentRegistry(): Record<string, unknown> {
			return {
				getIcon: () => undefined,
				getLabel: () => 'neowiki-property-type-text',
			};
		}
	}

	return { NeoWikiServices: MockNeoWikiServices };
} );

enableAutoUnmount( afterEach );

function createWrapper(
	properties: PropertyDefinitionList,
	selection: PropertyListRow,
	attachTo?: HTMLElement,
	showsLabelRow: boolean = true,
	otherProps: Record<string, unknown> = {},
): VueWrapper {
	return mount( PropertyList, {
		props: {
			properties,
			selection,
			showsLabelRow,
			...otherProps,
		},
		attachTo,
		global: {
			mocks: {
				$i18n: createI18nMock(),
			},
		},
	} );
}

// The Schema editor's part: it makes each selection and reordering the list asks for, unless it refuses a selection.
function selecting( wrapper: () => VueWrapper ): Record<string, ( ...args: never[] ) => unknown> {
	return {
		onSelect: ( row: PropertyListRow ) => wrapper().setProps( { selection: row } ),
		onPropertyReordered: ( names: PropertyName[] ) => wrapper().setProps( {
			properties: ( wrapper().props() as { properties: PropertyDefinitionList } ).properties.reordered( names ),
		} ),
	};
}

const SCHEMA_ROW_TITLE = 'neowiki-schema-editor-schema';
const LABEL_ROW_TITLE = 'neowiki-schema-editor-subject-label';
const REMOVE_BUTTON = '[aria-label="neowiki-schema-editor-remove-property"]';

function rowTitle( row: DOMWrapper<Element> ): string {
	return row.find( '.ext-neowiki-editor-list-item__label' ).text();
}

function rowDescription( row: DOMWrapper<Element> ): string {
	return row.find( '.ext-neowiki-property-list__item__description' ).text();
}

function rowTitles( wrapper: VueWrapper ): string[] {
	return wrapper.findAll( '[role="listbox"] > [role="option"]' ).map( rowTitle );
}

function selectedRowTitles( wrapper: VueWrapper ): string[] {
	return wrapper.findAll( '[role="listbox"] > [role="option"][aria-selected="true"]' ).map( rowTitle );
}

function focusableRowTitles( wrapper: VueWrapper ): string[] {
	return wrapper.findAll( '[role="listbox"] > [role="option"][tabindex="0"]' ).map( rowTitle );
}

function highlightedRowTitles( wrapper: VueWrapper ): string[] {
	return wrapper.findAll( '.ext-neowiki-editor-list-item--selected' ).map( rowTitle );
}

function findRow( wrapper: VueWrapper, title: string ): DOMWrapper<Element> {
	return wrapper.findAll( '[role="listbox"] > [role="option"]' ).find( ( row ) => rowTitle( row ) === title )!;
}

function findAddButton( wrapper: VueWrapper ): DOMWrapper<Element> {
	return wrapper.findAll( 'button' ).find( ( button ) => button.text() === 'neowiki-schema-editor-new-property' )!;
}

function reorderedNames( wrapper: VueWrapper ): string[] {
	const emitted = wrapper.emitted( 'propertyReordered' ) as PropertyName[][][];
	expect( emitted ).toHaveLength( 1 );
	return emitted[ 0 ][ 0 ].map( ( name ) => name.toString() );
}

function selections( wrapper: VueWrapper ): PropertyListRow[] {
	return rowsEmitted( wrapper, 'select' );
}

function opened( wrapper: VueWrapper ): PropertyListRow[] {
	return rowsEmitted( wrapper, 'open' );
}

function rowsEmitted( wrapper: VueWrapper, name: string ): PropertyListRow[] {
	return ( wrapper.emitted( name ) ?? [] ).map( ( [ row ] ) => row as PropertyListRow );
}

function removedPropertyNames( wrapper: VueWrapper ): string[] {
	return ( wrapper.emitted( 'propertyRemoved' ) ?? [] ).map( ( [ name ] ) => ( name as PropertyName ).toString() );
}

// Keys go to the row that has the focus, which is the selected one: the list's Tab stop.
async function pressOnList( wrapper: VueWrapper, key: string, altKey: boolean = false ): Promise<void> {
	await pressOn( wrapper.find( '[role="listbox"] > [aria-selected="true"]' ), key, { altKey } );
}

describe( 'PropertyList', () => {

	beforeEach( () => {
		setupMwMock( { messages: REORDER_MESSAGES } );
	} );

	const property1 = createPropertyDefinitionFromJson( 'Alpha', { type: TextType.typeName } );
	const property2 = createPropertyDefinitionFromJson( 'Beta', { type: TextType.typeName } );
	const property3 = createPropertyDefinitionFromJson( 'Gamma', { type: TextType.typeName } );
	const properties = new PropertyDefinitionList( [ property1, property2, property3 ] );

	it( 'lists the Schema\'s row first, then the Label row, then the properties', () => {
		const wrapper = createWrapper( properties, SCHEMA_ROW );

		expect( rowTitles( wrapper ) ).toEqual( [ SCHEMA_ROW_TITLE, LABEL_ROW_TITLE, 'Alpha', 'Beta', 'Gamma' ] );
	} );

	it( 'describes an optional property by its type, marked optional', () => {
		const wrapper = createWrapper( properties, SCHEMA_ROW );

		expect( rowDescription( findRow( wrapper, 'Alpha' ) ) )
			.toBe( 'neowiki-schema-editor-optional-property-typeneowiki-property-type-text' );
	} );

	it( 'describes a required property by its type alone', () => {
		const wrapper = createWrapper( new PropertyDefinitionList( [
			createPropertyDefinitionFromJson( 'Alpha', { type: TextType.typeName, required: true } ),
		] ), SCHEMA_ROW );

		expect( rowDescription( findRow( wrapper, 'Alpha' ) ) ).toBe( 'neowiki-property-type-text' );
	} );

	describe.each( [
		[ 'the Schema\'s row', SCHEMA_ROW, SCHEMA_ROW_TITLE ],
		[ 'the Label row', LABEL_ROW, LABEL_ROW_TITLE ],
		[ 'a property\'s row', propertyRow( 'Beta' ), 'Beta' ],
	] )( 'while %s is selected', ( _name, selection, title ) => {
		it( 'marks it alone with aria-selected', () => {
			const wrapper = createWrapper( properties, selection );

			expect( selectedRowTitles( wrapper ) ).toEqual( [ title ] );
		} );

		it( 'highlights it alone', () => {
			const wrapper = createWrapper( properties, selection );

			expect( highlightedRowTitles( wrapper ) ).toEqual( [ title ] );
		} );

		it( 'makes it the list\'s only Tab stop', () => {
			const wrapper = createWrapper( properties, selection );

			expect( focusableRowTitles( wrapper ) ).toEqual( [ title ] );
		} );
	} );

	it( 'keeps the list in the tab order while the Schema\'s row and the Label row are its only rows', () => {
		const wrapper = createWrapper( new PropertyDefinitionList( [] ), SCHEMA_ROW );

		expect( focusableRowTitles( wrapper ) ).toEqual( [ SCHEMA_ROW_TITLE ] );
	} );

	it( 'leaves the Schema\'s row out of the tab order while it is the only row', () => {
		const wrapper = createWrapper( new PropertyDefinitionList( [] ), SCHEMA_ROW, undefined, false );

		expect( focusableRowTitles( wrapper ) ).toEqual( [] );
	} );

	it( 'moves the selection to the row the editor selects', async () => {
		const wrapper = createWrapper( properties, propertyRow( 'Alpha' ) );

		await wrapper.setProps( { selection: LABEL_ROW } );

		expect( selectedRowTitles( wrapper ) ).toEqual( [ LABEL_ROW_TITLE ] );
	} );

	it( 'selects a property named Label as that property, not as the Label row', () => {
		const wrapper = createWrapper(
			new PropertyDefinitionList( [ property1, createPropertyDefinitionFromJson( 'Label', { type: TextType.typeName } ) ] ),
			propertyRow( 'Label' ),
		);

		expect( selectedRowTitles( wrapper ) ).toEqual( [ 'Label' ] );
	} );

	it( 'opens the Schema\'s row when it is clicked', async () => {
		const wrapper = createWrapper( properties, propertyRow( 'Alpha' ) );

		await findRow( wrapper, SCHEMA_ROW_TITLE ).trigger( 'click' );

		expect( opened( wrapper ) ).toEqual( [ SCHEMA_ROW ] );
	} );

	it( 'opens the Label row when it is clicked', async () => {
		const wrapper = createWrapper( properties, propertyRow( 'Alpha' ) );

		await findRow( wrapper, LABEL_ROW_TITLE ).trigger( 'click' );

		expect( opened( wrapper ) ).toEqual( [ LABEL_ROW ] );
	} );

	it( 'opens a property when its row is clicked', async () => {
		const wrapper = createWrapper( properties, propertyRow( 'Alpha' ) );

		await findRow( wrapper, 'Beta' ).trigger( 'click' );

		expect( opened( wrapper ) ).toEqual( [ propertyRow( 'Beta' ) ] );
	} );

	it( 'marks each row as it is told', () => {
		const statusOf = ( row: PropertyListRow ): ItemStatus | null => {
			if ( row.kind === 'schema' ) {
				return errorStatus( 'A schema with this name already exists.' );
			}
			return row.kind === 'property' && row.name === 'Beta' ? errorStatus( 'Target schema is required.' ) : null;
		};

		const wrapper = createWrapper( properties, propertyRow( 'Alpha' ), undefined, true, { statusOf } );

		expect( [ SCHEMA_ROW_TITLE, LABEL_ROW_TITLE, 'Alpha', 'Beta' ].map( ( title ) => statusInWords( findRow( wrapper, title ) ) ) )
			.toStrictEqual( [ 'A schema with this name already exists.', null, null, 'Target schema is required.' ] );
	} );

	it( 'offers no remove button on the Schema\'s row or the Label row', () => {
		const wrapper = createWrapper( properties, SCHEMA_ROW );

		expect( findRow( wrapper, SCHEMA_ROW_TITLE ).find( REMOVE_BUTTON ).exists() ).toBe( false );
		expect( findRow( wrapper, LABEL_ROW_TITLE ).find( REMOVE_BUTTON ).exists() ).toBe( false );
		expect( findRow( wrapper, 'Alpha' ).find( REMOVE_BUTTON ).exists() ).toBe( true );
	} );

	it( 'emits propertyRemoved when remove button is clicked', async () => {
		const wrapper = createWrapper( properties, propertyRow( 'Alpha' ) );

		await findRow( wrapper, 'Beta' ).find( REMOVE_BUTTON ).trigger( 'click' );

		const emitted = wrapper.emitted( 'propertyRemoved' ) as PropertyName[][];
		expect( emitted ).toHaveLength( 1 );
		expect( emitted[ 0 ][ 0 ].toString() ).toBe( 'Beta' );
	} );

	it( 'tells a screen reader which property a remove button removed', async () => {
		const wrapper = createWrapper( properties, propertyRow( 'Alpha' ), document.body );

		await findRow( wrapper, 'Gamma' ).find( REMOVE_BUTTON ).trigger( 'click' );
		await flushPromises();

		expect( liveRegionText( wrapper ) ).toBe( 'neowiki-schema-editor-property-removedGamma' );
	} );

	it( 'tells a screen reader which property Delete removed', async () => {
		const wrapper = createWrapper( properties, propertyRow( 'Beta' ), document.body );

		await pressOnList( wrapper, 'Delete' );
		await flushPromises();

		expect( liveRegionText( wrapper ) ).toBe( 'neowiki-schema-editor-property-removedBeta' );
	} );

	it( 'selects nothing when a remove button is clicked', async () => {
		const wrapper = createWrapper( properties, propertyRow( 'Alpha' ) );

		await findRow( wrapper, 'Beta' ).find( REMOVE_BUTTON ).trigger( 'click' );

		expect( selections( wrapper ) ).toEqual( [] );
	} );

	it( 'emits addProperty when the add button is clicked', async () => {
		const wrapper = createWrapper( properties, propertyRow( 'Alpha' ) );

		await findAddButton( wrapper ).trigger( 'click' );

		expect( wrapper.emitted( 'addProperty' ) ).toHaveLength( 1 );
	} );

	it( 'adds one property once an Enter held on the add button is released', async () => {
		const wrapper = createWrapper( properties, propertyRow( 'Alpha' ) );
		const addButton = findAddButton( wrapper );

		await addButton.trigger( 'keydown', { key: 'Enter' } );
		await addButton.trigger( 'keydown', { key: 'Enter', repeat: true } );
		expect( wrapper.emitted( 'addProperty' ) ).toBeUndefined();

		await addButton.trigger( 'keyup', { key: 'Enter' } );
		expect( wrapper.emitted( 'addProperty' ) ).toHaveLength( 1 );
	} );

	describe( 'keyboard navigation', () => {

		it( 'selects next item on ArrowDown', async () => {
			const wrapper = createWrapper( properties, propertyRow( 'Alpha' ) );

			await pressOnList( wrapper, 'ArrowDown' );

			expect( selections( wrapper ) ).toEqual( [ propertyRow( 'Beta' ) ] );
		} );

		it( 'selects the next row whose name starts with a typed letter', async () => {
			const wrapper = createWrapper( properties, SCHEMA_ROW );

			await pressOnList( wrapper, 'g' );

			expect( selections( wrapper ) ).toEqual( [ propertyRow( 'Gamma' ) ] );
		} );

		it( 'opens the selected row on Space, as on Enter', async () => {
			const wrapper = createWrapper( properties, propertyRow( 'Beta' ) );

			await pressOnList( wrapper, ' ' );

			expect( opened( wrapper ) ).toEqual( [ propertyRow( 'Beta' ) ] );
		} );

		it( 'opens the selected row once Enter on it is released', async () => {
			const wrapper = createWrapper( properties, propertyRow( 'Beta' ) );

			await pressOnList( wrapper, 'Enter' );

			expect( opened( wrapper ) ).toEqual( [ propertyRow( 'Beta' ) ] );
		} );

		it( 'removes the selected property on Delete', async () => {
			const wrapper = createWrapper( properties, propertyRow( 'Beta' ) );

			await pressOnList( wrapper, 'Delete' );

			expect( removedPropertyNames( wrapper ) ).toEqual( [ 'Beta' ] );
		} );

		it( 'leaves the keys pressed on a control in a row to that control', async () => {
			const wrapper = createWrapper( properties, propertyRow( 'Beta' ) );

			await pressOn( findRow( wrapper, 'Beta' ).find( REMOVE_BUTTON ), 'ArrowDown' );

			expect( selections( wrapper ) ).toEqual( [] );
		} );

		it( 'selects previous item on ArrowUp', async () => {
			const wrapper = createWrapper( properties, propertyRow( 'Beta' ) );

			await pressOnList( wrapper, 'ArrowUp' );

			expect( selections( wrapper ) ).toEqual( [ propertyRow( 'Alpha' ) ] );
		} );

		it( 'selects the Label row on ArrowDown from the Schema\'s row', async () => {
			const wrapper = createWrapper( properties, SCHEMA_ROW );

			await pressOnList( wrapper, 'ArrowDown' );

			expect( selections( wrapper ) ).toEqual( [ LABEL_ROW ] );
		} );

		it( 'selects the first property on ArrowDown from the Label row', async () => {
			const wrapper = createWrapper( properties, LABEL_ROW );

			await pressOnList( wrapper, 'ArrowDown' );

			expect( selections( wrapper ) ).toEqual( [ propertyRow( 'Alpha' ) ] );
		} );

		it( 'selects the Label row on ArrowUp from the first property', async () => {
			const wrapper = createWrapper( properties, propertyRow( 'Alpha' ) );

			await pressOnList( wrapper, 'ArrowUp' );

			expect( selections( wrapper ) ).toEqual( [ LABEL_ROW ] );
		} );

		it( 'selects the Schema\'s row on ArrowUp from the Label row', async () => {
			const wrapper = createWrapper( properties, LABEL_ROW );

			await pressOnList( wrapper, 'ArrowUp' );

			expect( selections( wrapper ) ).toEqual( [ SCHEMA_ROW ] );
		} );

		it( 'selects nothing above the Schema\'s row on ArrowUp', async () => {
			const wrapper = createWrapper( properties, SCHEMA_ROW );

			await pressOnList( wrapper, 'ArrowUp' );

			expect( selections( wrapper ) ).toEqual( [] );
		} );

		it( 'moves the focus to the Schema\'s row on ArrowUp from the Label row', async () => {
			const wrapper: VueWrapper = createWrapper( properties, LABEL_ROW, document.body, true, selecting( () => wrapper ) );

			await pressOnList( wrapper, 'ArrowUp' );
			await flushPromises();

			expect( document.activeElement ).toBe( findRow( wrapper, SCHEMA_ROW_TITLE ).element );
		} );

		it( 'emits propertyReordered on Alt+ArrowDown', async () => {
			const wrapper = createWrapper( properties, propertyRow( 'Alpha' ) );

			await pressOnList( wrapper, 'ArrowDown', true );

			expect( reorderedNames( wrapper ) ).toEqual( [ 'Beta', 'Alpha', 'Gamma' ] );
		} );

		it( 'keeps the property it moves selected on Alt+ArrowDown', async () => {
			const wrapper: VueWrapper = createWrapper( properties, propertyRow( 'Alpha' ), document.body, true, selecting( () => wrapper ) );

			await pressOnList( wrapper, 'ArrowDown', true );
			await flushPromises();

			expect( selectedRowTitles( wrapper ) ).toEqual( [ 'Alpha' ] );
		} );

		it( 'emits propertyReordered on Alt+ArrowUp', async () => {
			const wrapper = createWrapper( properties, propertyRow( 'Gamma' ) );

			await pressOnList( wrapper, 'ArrowUp', true );

			expect( reorderedNames( wrapper ) ).toEqual( [ 'Alpha', 'Gamma', 'Beta' ] );
		} );

		it( 'does not reorder past the last item on Alt+ArrowDown', async () => {
			const wrapper = createWrapper( properties, propertyRow( 'Gamma' ) );

			await pressOnList( wrapper, 'ArrowDown', true );

			expect( wrapper.emitted( 'propertyReordered' ) ).toBeUndefined();
		} );

		it( 'does not move the first property above the Label row on Alt+ArrowUp', async () => {
			const wrapper = createWrapper( properties, propertyRow( 'Alpha' ) );

			await pressOnList( wrapper, 'ArrowUp', true );

			expect( wrapper.emitted( 'propertyReordered' ) ).toBeUndefined();
			expect( selections( wrapper ) ).toEqual( [] );
		} );

		it( 'tells a screen reader where Alt+ArrowDown moved a property to', async () => {
			const wrapper = createWrapper( properties, propertyRow( 'Alpha' ), document.body );

			await pressOnList( wrapper, 'ArrowDown', true );
			await flushPromises();

			expect( liveRegionText( wrapper ) ).toBe( 'Alpha moved to position 2 of 3.' );
		} );

		it( 'does not move the Label row on Alt+ArrowDown', async () => {
			const wrapper = createWrapper( properties, LABEL_ROW );

			await pressOnList( wrapper, 'ArrowDown', true );

			expect( wrapper.emitted( 'propertyReordered' ) ).toBeUndefined();
			expect( selections( wrapper ) ).toEqual( [] );
		} );

	} );

	describe( 'reorder handles', () => {

		it( 'moves a property down with its handle', async () => {
			const wrapper = createWrapper( properties, propertyRow( 'Gamma' ), document.body );

			await chooseReorderMove( wrapper, 'Reorder Alpha', 'Move down' );

			expect( reorderedNames( wrapper ) ).toEqual( [ 'Beta', 'Alpha', 'Gamma' ] );
		} );

	} );

	// jsdom cannot drag, so these drive the options the list hands useSortable.
	describe( 'drag and drop', () => {

		it( 'lets SortableJS drag the property rows but neither the Schema\'s row nor the Label row', () => {
			const wrapper = createWrapper( properties, SCHEMA_ROW );
			const draggable = lastSortableOptions().draggable!;

			expect( findRow( wrapper, SCHEMA_ROW_TITLE ).element.matches( draggable ) ).toBe( false );
			expect( findRow( wrapper, LABEL_ROW_TITLE ).element.matches( draggable ) ).toBe( false );
			expect( findRow( wrapper, 'Alpha' ).element.matches( draggable ) ).toBe( true );
		} );

		it( 'moves a dropped property to its place among the properties', () => {
			const wrapper = createWrapper( properties, propertyRow( 'Alpha' ) );

			// SortableJS reports indexes that count every row of the list.
			lastSortableOptions().onReorder!( 4, 2 );

			expect( reorderedNames( wrapper ) ).toEqual( [ 'Gamma', 'Alpha', 'Beta' ] );
		} );

	} );

	describe( 'without a Label row', () => {

		function createWithoutLabelRow( selection: PropertyListRow, attachTo?: HTMLElement ): VueWrapper {
			return createWrapper( properties, selection, attachTo, false );
		}

		it( 'lists the Schema\'s row and the properties', () => {
			const wrapper = createWithoutLabelRow( propertyRow( 'Alpha' ) );

			expect( rowTitles( wrapper ) ).toEqual( [ SCHEMA_ROW_TITLE, 'Alpha', 'Beta', 'Gamma' ] );
		} );

		it( 'moves the focus with the selection to the next property', async () => {
			const wrapper: VueWrapper = createWrapper( properties, propertyRow( 'Alpha' ), document.body, false, selecting( () => wrapper ) );

			await pressOnList( wrapper, 'ArrowDown' );
			await flushPromises();

			expect( document.activeElement ).toBe( findRow( wrapper, 'Beta' ).element );
		} );

		it( 'keeps the focus on the selected property when the selection is refused', async () => {
			const wrapper = createWithoutLabelRow( propertyRow( 'Alpha' ), document.body );

			await pressOnList( wrapper, 'ArrowDown' );
			await flushPromises();

			expect( document.activeElement ).toBe( findRow( wrapper, 'Alpha' ).element );
		} );

		it( 'selects the first property on ArrowDown from the Schema\'s row', async () => {
			const wrapper = createWithoutLabelRow( SCHEMA_ROW );

			await pressOnList( wrapper, 'ArrowDown' );

			expect( selections( wrapper ) ).toEqual( [ propertyRow( 'Alpha' ) ] );
		} );

		// With a property right below it, where the Label row would otherwise stop the move by itself.
		it( 'does not move the Schema\'s row on Alt+ArrowDown', async () => {
			const wrapper = createWithoutLabelRow( SCHEMA_ROW );

			await pressOnList( wrapper, 'ArrowDown', true );

			expect( wrapper.emitted( 'propertyReordered' ) ).toBeUndefined();
		} );

		it( 'selects the Schema\'s row on ArrowUp from the first property', async () => {
			const wrapper = createWithoutLabelRow( propertyRow( 'Alpha' ) );

			await pressOnList( wrapper, 'ArrowUp' );

			expect( selections( wrapper ) ).toEqual( [ SCHEMA_ROW ] );
		} );

		it( 'does not move the first property above the Schema\'s row on Alt+ArrowUp', async () => {
			const wrapper = createWithoutLabelRow( propertyRow( 'Alpha' ) );

			await pressOnList( wrapper, 'ArrowUp', true );

			expect( wrapper.emitted( 'propertyReordered' ) ).toBeUndefined();
		} );

		it( 'moves a dropped property to its place, with no Label row among the rows SortableJS counts', () => {
			const wrapper = createWithoutLabelRow( propertyRow( 'Alpha' ) );

			lastSortableOptions().onReorder!( 3, 1 );

			expect( reorderedNames( wrapper ) ).toEqual( [ 'Gamma', 'Alpha', 'Beta' ] );
		} );

	} );

	// Beta is removed: its row stays between Alpha and Gamma, the Schema's properties.
	describe( 'with a removed property', () => {

		const beta: RemovedProperty = { definition: property2, position: 1, savedName: null, touched: false };
		const schemaProperties = new PropertyDefinitionList( [ property1, property3 ] );
		const UNDO_BUTTON = '[aria-label="neowiki-schema-editor-undo-removal-labelBeta"]';

		function createWithRemovedBeta( selection: PropertyListRow, attachTo?: HTMLElement ): VueWrapper {
			const wrapper: VueWrapper = createWrapper( schemaProperties, selection, attachTo, true, {
				removedProperties: [ beta ],
				...selecting( () => wrapper ),
			} );
			return wrapper;
		}

		function restoredNames( wrapper: VueWrapper ): string[] {
			return ( wrapper.emitted( 'propertyRestored' ) ?? [] )
				.map( ( [ removal ] ) => ( removal as RemovedProperty ).definition.name.toString() );
		}

		it( 'shows the removed property\'s row in its place', () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ) );

			expect( rowTitles( wrapper ) ).toEqual( [ SCHEMA_ROW_TITLE, LABEL_ROW_TITLE, 'Alpha', 'Beta', 'Gamma' ] );
		} );

		it( 'says under its name that the property is removed', () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ) );

			expect( rowDescription( findRow( wrapper, 'Beta' ) ) ).toBe( 'neowiki-schema-editor-removed-property-description' );
		} );

		it( 'labels the Undo button in the removed row with its text', () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ) );

			expect( findRow( wrapper, 'Beta' ).find( UNDO_BUTTON ).text() ).toBe( 'neowiki-schema-editor-undo-removal' );
		} );

		it( 'restores the property with the Undo button in its row', async () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ) );

			await findRow( wrapper, 'Beta' ).find( UNDO_BUTTON ).trigger( 'click' );

			expect( restoredNames( wrapper ) ).toEqual( [ 'Beta' ] );
		} );

		it( 'offers neither a remove button nor a reorder handle in the removed row', () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ) );

			expect( findRow( wrapper, 'Beta' ).find( REMOVE_BUTTON ).exists() ).toBe( false );
			expect( findRow( wrapper, 'Beta' ).find( '[aria-label="Reorder Beta"]' ).exists() ).toBe( false );
		} );

		it( 'opens nothing when the removed row is clicked', async () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ) );

			await findRow( wrapper, 'Beta' ).trigger( 'click' );

			expect( opened( wrapper ) ).toEqual( [] );
		} );

		it( 'keeps the property selected below the removed row the list\'s Tab stop', () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Gamma' ) );

			expect( focusableRowTitles( wrapper ) ).toEqual( [ 'Gamma' ] );
		} );

		it( 'focuses the removed row on ArrowDown without selecting it', async () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ), document.body );

			await pressOnList( wrapper, 'ArrowDown' );

			expect( document.activeElement ).toBe( findRow( wrapper, 'Beta' ).element );
			expect( selections( wrapper ) ).toEqual( [] );
		} );

		it( 'selects the next property on ArrowDown from the removed row', async () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ) );

			await pressOn( findRow( wrapper, 'Beta' ), 'ArrowDown' );

			expect( selections( wrapper ) ).toEqual( [ propertyRow( 'Gamma' ) ] );
		} );

		it( 'opens nothing on Enter on the removed row', async () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ) );

			await pressOn( findRow( wrapper, 'Beta' ), 'Enter' );

			expect( opened( wrapper ) ).toEqual( [] );
		} );

		it( 'removes nothing on Delete on the removed row', async () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ) );

			await pressOn( findRow( wrapper, 'Beta' ), 'Delete' );

			expect( removedPropertyNames( wrapper ) ).toEqual( [] );
		} );

		it( 'moves the property below the removed row above the one above it on Alt+ArrowUp', async () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Gamma' ) );

			await pressOnList( wrapper, 'ArrowUp', true );

			expect( reorderedNames( wrapper ) ).toEqual( [ 'Gamma', 'Alpha' ] );
		} );

		it( 'moves nothing on Alt+ArrowDown on the removed row', async () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ) );

			await pressOn( findRow( wrapper, 'Beta' ), 'ArrowDown', { altKey: true } );

			expect( wrapper.emitted( 'propertyReordered' ) ).toBeUndefined();
		} );

		it( 'does not move the last property below the removed row further down on Alt+ArrowDown', async () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Gamma' ) );

			await pressOnList( wrapper, 'ArrowDown', true );

			expect( wrapper.emitted( 'propertyReordered' ) ).toBeUndefined();
		} );

		it( 'moves the property below the removed row up with its handle', async () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ), document.body );

			await chooseReorderMove( wrapper, 'Reorder Gamma', 'Move up' );

			expect( reorderedNames( wrapper ) ).toEqual( [ 'Gamma', 'Alpha' ] );
		} );

		it( 'does not let SortableJS drag the removed row', () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ) );

			expect( findRow( wrapper, 'Beta' ).element.matches( lastSortableOptions().draggable! ) ).toBe( false );
		} );

		it( 'moves nothing when a property is dropped past the removed row alone', () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ) );

			// From the last row, Gamma, to above the removed Beta row.
			lastSortableOptions().onReorder!( 4, 3 );

			expect( wrapper.emitted( 'propertyReordered' ) ).toBeUndefined();
		} );

		it( 'moves a property dropped past the removed row to its place among the Schema\'s properties', () => {
			const wrapper = createWithRemovedBeta( propertyRow( 'Alpha' ) );

			// From the third row, Alpha, to the last, below Gamma.
			lastSortableOptions().onReorder!( 2, 4 );

			expect( reorderedNames( wrapper ) ).toEqual( [ 'Gamma', 'Alpha' ] );
		} );

	} );

} );
