import { flushPromises, mount, VueWrapper, DOMWrapper } from '@vue/test-utils';
import { Component, DefineComponent, nextTick, ref } from 'vue';
import { expect, onTestFinished, vi } from 'vitest';
import { CdxField, ValidationMessages, ValidationStatusType } from '@wikimedia/codex';
import type { AttributesEditorExposes } from '@/components/SchemaEditor/Property/AttributesEditorContract.ts';
import { NeoWikiTestServices } from './NeoWikiTestServices.ts';
import { Service } from '@/NeoWikiServices.ts';
import { closeInnermostLayerOnEscape } from '@/composables/useEscapeLayer.ts';
import LabelsInput from '@/components/SchemaEditor/LabelsInput.vue';
import type { PropertyRenaming } from '@/components/SchemaEditor/PropertyRenaming.ts';
import { useSortable, type UseSortableOptions } from '@/composables/useSortable.ts';
import {
	type ConstraintSeverityEditing,
	constraintSeverityEditing,
	ConstraintSeverityEditingKey,
} from '@/components/SchemaEditor/Property/ConstraintSeverityEditing.ts';
import { Neo } from '@/Neo.ts';
import type { PropertyDefinition } from '@/domain/PropertyDefinition.ts';
import type { Severity } from '@/domain/Severity.ts';
import { editorOpening } from '@/presentation/EditorOpening.ts';
import { ENGLISH_MONTHS } from '@/TestHelpers.ts';

export interface FieldProps {
	status: ValidationStatusType;
	messages: ValidationMessages;
}

/**
 * Stands in for MediaWiki's `$i18n`, rendering a message as its key with the parameters
 * concatenated — the same shape setupMwMock's `mw.message` produces, so a test can assert
 * on a rendered parameter instead of the component having to expose it as a data attribute.
 */
export function createI18nMock(): ReturnType<typeof vi.fn> {
	return vi.fn().mockImplementation( ( key, ...params: unknown[] ) => ( {
		text: () => key + params.join( '' ),
	} ) );
}

/**
 * Clicks the element as a reader does, with the left button and whatever else init adds, and tells
 * whether the browser was left to follow the link.
 */
export function clickIsFollowed( element: Element, init: MouseEventInit = {} ): boolean {
	const click = new MouseEvent( 'click', { bubbles: true, cancelable: true, button: 0, ...init } );
	element.dispatchEvent( click );

	return !click.defaultPrevented;
}

// For elements neither of which holds the other.
export function precedes( first: Element, second: Element ): boolean {
	return first.compareDocumentPosition( second ) === Node.DOCUMENT_POSITION_FOLLOWING;
}

/**
 * Locates the CdxTable pager's "Next page" button, asserting it exists so a selector that matches
 * nothing fails loudly here. A missed find() returns an empty DOMWrapper whose
 * attributes( 'disabled' ) is undefined, which would silently satisfy a toBeUndefined()
 * enabled-state assertion against a button that is not in the DOM.
 */
export function findNextPageButton( wrapper: VueWrapper ): DOMWrapper<Element> {
	return findPagerButton( wrapper, 'Next page' );
}

export function findPreviousPageButton( wrapper: VueWrapper ): DOMWrapper<Element> {
	return findPagerButton( wrapper, 'Previous page' );
}

function findPagerButton( wrapper: VueWrapper, label: string ): DOMWrapper<Element> {
	const button = wrapper.find( `.cdx-table-pager button[aria-label="${ label }"]` );
	expect( button.exists() ).toBe( true );
	return button;
}

/**
 * The language a LanguageInput announces to a screen reader: its name, where the eye sees its tag.
 * The list's menu and the search panel are closed.
 */
export function announcedLanguage( languageInput: Element ): string {
	const announced = languageInput.cloneNode( true ) as Element;

	announced.querySelectorAll(
		'[aria-hidden="true"], .cdx-menu, .ext-neowiki-searchable-picker__panel',
	).forEach( ( hidden ) => hidden.remove() );

	return announced.textContent?.trim() ?? '';
}

export async function chooseFromLanguageList( languageInput: VueWrapper | DOMWrapper<Element>, language: string ): Promise<void> {
	await languageInput.find( '.ext-neowiki-language-input [role="combobox"]' ).trigger( 'click' );
	await languageInput.findAll( '.ext-neowiki-language-input__menu .cdx-menu-item' )
		.find( ( item ) => item.text() === language )
		?.trigger( 'click' );
}

/** Resolves once the tasks queued so far have run, such as the one a component waits for Codex's own focusing in. */
export function afterQueuedTasks(): Promise<void> {
	return new Promise( ( resolve ) => {
		setTimeout( resolve );
	} );
}

export interface Deferred<T> {
	promise: Promise<T>;
	resolve: ( value: T ) => void;
	reject: ( error: Error ) => void;
}

export function deferred<T>(): Deferred<T> {
	let resolve!: ( value: T ) => void;
	let reject!: ( error: Error ) => void;

	const promise = new Promise<T>( ( resolveValue, rejectValue ) => {
		resolve = resolveValue;
		reject = rejectValue;
	} );

	return { promise, resolve, reject };
}

/**
 * Keeps an editor opening until the test ends, as a click on another control that opens one does while that
 * editor loads.
 */
export function holdAnotherEditorOpening(): void {
	const opening = deferred<void>();

	expect( editorOpening.inProgress.value, 'an editor an earlier test opened is still opening' ).toBe( false );
	editorOpening.open( () => opening.promise );
	expect( editorOpening.inProgress.value, 'the editing code failed to load in an earlier test' ).toBe( true );

	onTestFinished( async () => {
		opening.resolve();
		await flushPromises();
	} );
}

export async function lazyComponentsRendered(): Promise<void> {
	await flushPromises();
	await vi.dynamicImportSettled();
	await flushPromises();
}

/**
 * Call it once the render that starts the components' code loading has flushed, such as right after awaiting the click
 * that opens them: awaiting more lets that code arrive first.
 */
export async function expectOpeningHeldWhileCodeLoads(): Promise<void> {
	const whileLoading = editorOpening.inProgress.value;
	await lazyComponentsRendered();

	expect( whileLoading, 'the opening ended before the code loaded' ).toBe( true );
	expect( editorOpening.inProgress.value, 'the opening outlasted the code' ).toBe( false );
}

/**
 * The name assistive technology announces for an element: its `aria-label`, else the text of the elements its
 * `aria-labelledby` names, else the text of its `<label>`, or of its `<caption>` for a table, else, for a button or a
 * link, its own text. Text hidden from assistive technology counts for nothing, and an element with an `aria-label`
 * of its own counts by that.
 */
export function accessibleName( element: Element ): string {
	const label = element.getAttribute( 'aria-label' );

	if ( label !== null ) {
		return label.trim();
	}

	const labelledBy = element.getAttribute( 'aria-labelledby' );

	if ( labelledBy !== null ) {
		const root = element.getRootNode() as ParentNode;

		return collapsed( labelledBy.split( ' ' ).filter( ( id ) => id !== '' )
			.map( ( id ) => root.querySelector( `[id="${ id }"]` ) )
			.map( ( labelling ) => labelling === null ? '' : textAlternative( labelling ) )
			.join( ' ' ) );
	}

	const labels = ( element as HTMLInputElement ).labels;

	if ( labels !== undefined && labels !== null && labels.length > 0 ) {
		return collapsed( [ ...labels ].map( textAlternative ).join( ' ' ) );
	}

	if ( element instanceof HTMLTableElement ) {
		return element.caption === null ? '' : collapsed( textAlternative( element.caption ) );
	}

	return element.matches( 'button, a' ) ? collapsed( textAlternative( element ) ) : '';
}

function textAlternative( node: Node ): string {
	if ( !( node instanceof HTMLElement || node instanceof SVGElement ) ) {
		return node.nodeType === Node.TEXT_NODE ? node.textContent ?? '' : '';
	}

	if ( node.getAttribute( 'aria-hidden' ) === 'true' || node.style.display === 'none' ) {
		return '';
	}

	return node.getAttribute( 'aria-label' ) ?? [ ...node.childNodes ].map( textAlternative ).join( ' ' );
}

function collapsed( text: string ): string {
	return text.replace( /\s+/g, ' ' ).trim();
}

/** The texts of the elements an element's `aria-describedby` names, which a screen reader reads after its name. */
export function describedAs( wrapper: VueWrapper, element: DOMWrapper<Element> ): string[] {
	return ( element.attributes( 'aria-describedby' ) ?? '' ).split( ' ' ).filter( ( id ) => id !== '' )
		.map( ( id ) => wrapper.find( `[id="${ id }"]` ).text() );
}

/** The description of the first field in a component, which Codex links to its input or puts in its group's legend. */
export function fieldDescription( wrapper: VueWrapper ): string {
	return wrapper.find( '.cdx-label__description' ).text();
}

/** The info buttons in a component, each by its accessible name and the text it describes itself with. */
export function offeredInfo( wrapper: VueWrapper ): { name: string; text: string }[] {
	return wrapper.findAll( '.ext-neowiki-info-button__button' ).map( ( button ) => ( {
		name: accessibleName( button.element ),
		text: describedAs( wrapper, button ).join( ' ' ),
	} ) );
}

/** The buttons and menu items in an element, in order, each by its accessible name or, lacking one, its text. */
/** What a row of an editor's list says of its status in words, for assistive technology; null when it says nothing. */
export function statusInWords( row: Pick<DOMWrapper<Element>, 'find'> ): string | null {
	const status = row.find( '.ext-neowiki-editor-list-item__status' );
	return status.exists() ? status.text() : null;
}

export function offeredActions( element: VueWrapper | DOMWrapper<Element> ): string[] {
	return element.findAll( 'button, .cdx-menu-item' )
		.map( ( control ) => control.attributes( 'aria-label' ) ?? control.text() );
}

export async function chooseFromMenu( element: VueWrapper | DOMWrapper<Element>, buttonLabel: string, itemText: string ): Promise<void> {
	await element.find( `button[aria-label="${ buttonLabel }"]` ).trigger( 'click' );
	const item = element.findAll( '.cdx-menu-item' ).find( ( menuItem ) => menuItem.text() === itemText );

	expect( item, `menu item ${ itemText }` ).toBeDefined();
	await item!.trigger( 'click' );
}

// Codex gives its "no results" element the menu-item class too, so it is excluded here.
export async function pickInLanguageSearch( languagePicker: VueWrapper | DOMWrapper<Element>, text: string ): Promise<void> {
	await languagePicker.find( '.ext-neowiki-searchable-picker__search input' ).setValue( text );
	await languagePicker.find( '.ext-neowiki-searchable-picker__menu .cdx-menu-item:not( .cdx-menu__no-results )' )
		.trigger( 'click' );
}

/**
 * Picks a language for a language input holding none, whose handle opens the search itself.
 */
export async function searchLanguageFromHandle( languageInput: VueWrapper | DOMWrapper<Element>, text: string ): Promise<void> {
	await languageInput.find( '.ext-neowiki-language-input [role="combobox"]' ).trigger( 'click' );
	await pickInLanguageSearch( languageInput, text );
}

export function emittedTags( languageControl: VueWrapper ): string[] {
	return ( languageControl.emitted( 'update:modelValue' ) ?? [] ).map( ( event ) => event[ 0 ] as string );
}

// The languages a LanguageListInput lists, by the names it shows them under.
export function listedLanguages( languageList: VueWrapper ): string[] {
	return languageList.findAll( '.ext-neowiki-language-list-input__name' ).map( ( name ) => name.text() );
}

// Dispatched rather than trigger()'d, because what the test asserts on is the event itself.
export function press( element: Element ): MouseEvent {
	const event = new MouseEvent( 'mousedown', { bubbles: true, cancelable: true } );

	element.dispatchEvent( event );

	return event;
}

export async function openMenuAndPressEscape( menuControl: HTMLElement ): Promise<void> {
	menuControl.focus();
	await pressKey( 'ArrowDown' );
	await pressKey( 'Escape' );
}

// One key event, dispatched on `element` at once and handed back, for tests that look at what became of it.
export function dispatchKey( element: Element, type: 'keydown' | 'keyup', key: string, init: KeyboardEventInit = {} ): KeyboardEvent {
	const event = new KeyboardEvent( type, { key, bubbles: true, cancelable: true, ...init } );
	element.dispatchEvent( event );

	return event;
}

// A whole press of `key` on `element`, as a browser sends it there: the key's real name, which the keydown.enter
// shorthand of test-utils does not give.
export async function pressOn( element: Pick<DOMWrapper<Element>, 'trigger'>, key: string, init: KeyboardEventInit = {} ): Promise<void> {
	await element.trigger( 'keydown', { key, ...init } );
	await element.trigger( 'keyup', { key } );
}

export async function pressKey( key: string ): Promise<void> {
	await sendKey( 'keydown', key );
	await sendKey( 'keyup', key );
}

// Keys go where the focus is, which is what the handlers move: each key event follows it. Sent alone,
// as a held key's repeats and a key pressed while another is down arrive.
export async function sendKey( type: 'keydown' | 'keyup', key: string, init: KeyboardEventInit = {} ): Promise<void> {
	document.activeElement?.dispatchEvent( new KeyboardEvent( type, { key, bubbles: true, cancelable: true, ...init } ) );
	await nextTick();
}

// Where a Codex dialog listens: it closes on the Escape keyup that reaches it, and on no other key.
export function listenForDialogKeys(): ReturnType<typeof vi.fn> {
	const dialogKeyup = vi.fn();
	const listener = ( event: KeyboardEvent ): void => {
		if ( event.key === 'Escape' ) {
			dialogKeyup( event );
		}
	};

	document.addEventListener( 'keyup', listener );
	onTestFinished( () => document.removeEventListener( 'keyup', listener ) );

	return dialogKeyup;
}

// For the test that calls it, as NeoWiki installs it on every page it loads on.
export function installEscapeLayers(): void {
	const installation = new AbortController();

	closeInnermostLayerOnEscape( installation.signal );
	onTestFinished( () => installation.abort() );
}

// A Codex dialog of other code, which carries none of NeoWiki's scope.
export function dialogOfAnotherExtension(): HTMLElement {
	const dialog = document.createElement( 'div' );
	dialog.classList.add( 'cdx-dialog' );
	document.body.append( dialog );
	onTestFinished( () => dialog.remove() );

	return dialog;
}

/**
 * The text fields of the labels of a Schema or property, not those of a value field beside them.
 */
export function labelTextInputs( wrapper: VueWrapper ): DOMWrapper<HTMLInputElement>[] {
	return wrapper.findComponent( LabelsInput ).findAll<HTMLInputElement>( '.ext-neowiki-monolingual-text-input__text input' );
}

export function labelRows( wrapper: VueWrapper ): DOMWrapper<Element>[] {
	return wrapper.findComponent( LabelsInput ).findAll( '.ext-neowiki-monolingual-text-input__row' );
}

export function findPropertyNameInput( wrapper: VueWrapper ): DOMWrapper<HTMLInputElement> {
	return wrapper.find<HTMLInputElement>( '.ext-neowiki-property-editor__name input' );
}

/** Opens the name of a saved property for renaming in place, and types the name given without committing it. */
export async function typeNewPropertyName( wrapper: VueWrapper, name: string ): Promise<DOMWrapper<HTMLInputElement>> {
	await wrapper.findAll( 'button' )
		.find( ( button ) => accessibleName( button.element ) === 'neowiki-property-editor-rename-label' )!
		.trigger( 'click' );
	const input = wrapper.find<HTMLInputElement>( 'h3 input' );
	await input.setValue( name );

	return input;
}

export function renamingWithoutConfirmation(): PropertyRenaming {
	return { offered: ref( true ), needsConfirmation: vi.fn().mockReturnValue( false ), confirm: vi.fn() };
}

export function selectedText( input: HTMLInputElement ): string {
	return input.value.slice( input.selectionStart ?? 0, input.selectionEnd ?? 0 );
}

/**
 * Puts a native number input into the state a browser reports for text it cannot
 * parse, such as "5foo": the characters stay visible in the widget, the value
 * reads as empty, and validity.badInput is set. jsdom never sets that flag from
 * typing, so the browser's report is stubbed here.
 */
export async function reportUnparseableNumber( input: DOMWrapper<Element> ): Promise<void> {
	stubBadInput( input, true );
	await input.setValue( '' );
}

/**
 * Puts a native date or date and time input into the state a browser reports once one of its
 * parts, such as the month, is cleared: the other parts stay visible, the value reads as empty,
 * and validity.badInput is set, the same state as for a number it cannot parse.
 */
export async function reportPartlyClearedDate( input: DOMWrapper<Element> ): Promise<void> {
	await reportUnparseableNumber( input );
}

export function stubBadInput( input: DOMWrapper<Element>, badInput: boolean ): void {
	Object.defineProperty( input.element, 'validity', {
		configurable: true,
		get: () => ( { badInput } ),
	} );
}

/** The message an attributes editor holds the save with, as the property editor asks it. */
export function unparseableAttributeMessage( attributesEditor: VueWrapper ): string | null {
	return ( attributesEditor.vm as unknown as AttributesEditorExposes ).unparseableInputMessage?.() ?? null;
}

/** Services whose component registry gives each Property Type an icon named after it, such as `date icon`. */
export function servicesWithTypeNamedIcons(): Record<string, unknown> {
	return { [ Service.ComponentRegistry ]: { getIcon: ( type: string ): string => `${ type } icon` } };
}

export function createTestWrapper<TComponent extends DefineComponent<any, any, any>>(
	component: Component,
	props: InstanceType<TComponent>['$props'],
	services: Record<PropertyKey, unknown> = {},
	attachTo?: HTMLElement,
): VueWrapper<InstanceType<TComponent>> {
	return mount(
		component,
		{
			props: props,
			attachTo: attachTo,
			global: {
				provide: { ...NeoWikiTestServices.getServices(), ...services },
				mocks: {
					$i18n: createI18nMock(),
				},
			},
		},
	) as VueWrapper<InstanceType<TComponent>>;
}

/**
 * The props of the CdxField whose element the selector matches, also where a component such as ConstraintField wraps
 * it.
 */
export function fieldPropsAt( wrapper: VueWrapper, selector: string ): FieldProps {
	return wrapper.findAllComponents( CdxField ).find( ( field ) => field.element.matches( selector ) )!.props() as FieldProps;
}

export function mountAttributesEditor(
	editor: Component,
	property: PropertyDefinition,
	services: Record<PropertyKey, unknown> = {},
): { wrapper: VueWrapper; editing: RecordedSeverityEditing } {
	const editing = severityEditingOf( property );

	return { wrapper: createTestWrapper( editor, { property }, { ...providingSeverityEditing( editing ), ...services } ), editing };
}

export interface RecordedSeverityEditing extends ConstraintSeverityEditing {
	/** Each severity change asked for, as the Constraint and the severity. */
	readonly changes: [ string, Severity ][];
}

/**
 * Stands in for the property editor's severity editing of the definition, recording the changes asked for.
 */
export function severityEditingOf( property: PropertyDefinition ): RecordedSeverityEditing {
	const changes: [ string, Severity ][] = [];

	return {
		changes,
		...constraintSeverityEditing( () => property, Neo.getInstance().getPropertyTypeRegistry(), ( constraint, severity ) => {
			changes.push( [ constraint, severity ] );
		} ),
	};
}

export function providingSeverityEditing( editing: ConstraintSeverityEditing ): Record<PropertyKey, unknown> {
	return { [ ConstraintSeverityEditingKey as symbol ]: editing };
}

const SEVERITY_LEVEL_NAMES: Record<string, string> = {
	'neowiki-severity-warning': 'Warning',
	'neowiki-severity-error': 'Error',
};

const SEVERITY_CONTROL_NAME = /^Severity of "(.*)": (\w+)$/;

export interface OfferedSeverity {
	/** The label of the Constraint's own control, as the severity control's name gives it. */
	readonly constraint: string;
	/** The level the control shows, as its name gives it: Warning or Error. */
	readonly level: string;
	readonly control: DOMWrapper<Element>;
}

/**
 * The severity controls offered, by the name assistive technology gives each, in document order.
 */
export function offeredSeverities( element: VueWrapper | DOMWrapper<Element> ): OfferedSeverity[] {
	return element.findAll( '.cdx-menu-button' ).flatMap( ( control ) => {
		const name = SEVERITY_CONTROL_NAME.exec( control.find( 'button' ).attributes( 'aria-label' ) ?? '' );
		return name === null ? [] : [ { constraint: name[ 1 ], level: name[ 2 ], control } ];
	} );
}

export function shownSeverity( element: VueWrapper | DOMWrapper<Element>, constraint: string ): string | undefined {
	return offeredSeverities( element ).find( ( offered ) => offered.constraint === constraint )?.level;
}

export async function pickSeverity( element: VueWrapper | DOMWrapper<Element>, constraint: string, level: string ): Promise<void> {
	const offered = offeredSeverities( element ).find( ( candidate ) => candidate.constraint === constraint );
	expect( offered, `a severity for "${ constraint }"` ).toBeDefined();

	await offered!.control.find( 'button' ).trigger( 'click' );
	const item = offered!.control.findAll( '.cdx-menu-item' )
		.find( ( menuItem ) => menuItem.find( '.cdx-menu-item__text__label' ).text() === level );
	expect( item, `the ${ level } level` ).toBeDefined();

	await item!.trigger( 'click' );
}

/**
 * The open dialogs, named by title, from the bottom of the stack to the top. Codex teleports every
 * dialog to the document and gives each backdrop the same z-index, so the order they stand in the
 * document is the order they stack in, and the last one named is the one the user is looking at.
 */
export function openDialogTitles(): string[] {
	return Array.from(
		document.querySelectorAll( '.cdx-dialog__header__title' ),
		( title ) => title.textContent?.trim() ?? '',
	);
}

/**
 * Presses Close in a dialog's header. Reached through the header's component, which a real CdxDialog teleports out of
 * the wrapper's own element.
 */
export async function pressHeaderClose( wrapper: VueWrapper ): Promise<void> {
	await wrapper.findComponent( { name: 'DialogHeader' } ).get( '.ext-neowiki-dialog-header__close' ).trigger( 'click' );
}

/**
 * For setupMwMock in a spec that reads what a ReorderHandle or its list shows or says.
 */
export const REORDER_MESSAGES: Record<string, string | ( ( ...params: string[] ) => string )> = {
	'neowiki-reorder-move-to-top': 'Move to top',
	'neowiki-reorder-move-up': 'Move up',
	'neowiki-reorder-move-down': 'Move down',
	'neowiki-reorder-move-to-bottom': 'Move to bottom',
	'neowiki-reorder-handle': ( name ) => `Reorder ${ name }`,
	'neowiki-reorder-handle-tooltip': 'Drag, or click to reorder',
	'neowiki-reorder-moved': ( name, position, count ) => `${ name } moved to position ${ position } of ${ count }.`,
};

/**
 * Opens the ReorderHandle whose button has the accessible name and picks the move from its menu.
 */
export async function chooseReorderMove( wrapper: VueWrapper, handleName: string, move: string ): Promise<void> {
	const handle = wrapper.findAll( '.ext-neowiki-reorder-handle' )
		.find( ( candidate ) => candidate.find( `button[aria-label="${ handleName }"]` ).exists() );
	expect( handle, `a handle named "${ handleName }"` ).toBeDefined();

	await chooseFromMenu( handle!, handleName, move );
	await flushPromises();
}

/** The moves the open ReorderHandle menu offers, leaving out those it shows disabled. */
export function enabledReorderMoves( wrapper: VueWrapper ): string[] {
	const openHandle = wrapper.findAll( '.ext-neowiki-reorder-handle' )
		.find( ( handle ) => handle.find( 'button' ).attributes( 'aria-expanded' ) === 'true' );
	expect( openHandle, 'an open reorder menu' ).toBeDefined();

	return openHandle!.findAll( '.cdx-menu-item' )
		.filter( ( item ) => item.attributes( 'aria-disabled' ) !== 'true' )
		.map( ( item ) => item.text() );
}

/** The options a component last handed useSortable, in a spec that mocks it: jsdom cannot drag. */
export function lastSortableOptions(): UseSortableOptions {
	return vi.mocked( useSortable ).mock.lastCall![ 1 ];
}

/** The options a component last made the given element sortable with. */
export function sortableOptionsOf( container: Element ): UseSortableOptions {
	const call = [ ...vi.mocked( useSortable ).mock.calls ].reverse().find( ( [ containerRef ] ) => containerRef.value === container );
	expect( call, 'a sortable for the element' ).toBeDefined();
	return call![ 1 ];
}

/**
 * The text of the live region a component speaks through, however it marks the region polite.
 */
export function liveRegionText( wrapper: VueWrapper ): string {
	return wrapper.find( '[aria-live="polite"], [role="status"]' ).text();
}

/**
 * CdxDialog as a stub that still renders its slots. shallowMount's auto-stubs render none, and a
 * dialog's controls live in its #footer slot, so a test driving one needs them in the tree.
 */
export const CdxDialogStub = {
	template: '<div v-if="open" class="cdx-dialog-stub"><slot name="header" /><slot /><slot name="footer" /></div>',
	props: [ 'open', 'title', 'defaultAction' ],
	emits: [ 'update:open' ],
};

/**
 * CdxAccordion as Codex 1.23 and later run in a browser that sets no newState on a toggle event: every toggle
 * reports closed. Codex 1.14, which the specs otherwise run, passes the event itself.
 */
export const NewerCodexAccordionStub = {
	template: '<details class="cdx-accordion" @toggle="$emit( \'toggle\', false )">' +
		'<summary><slot name="title" /></summary><slot /></details>',
	emits: [ 'toggle' ],
};

/**
 * Opens or closes a details element as a user does: the browser toggles it and reports the toggle a task
 * later. Waiting for that report, then a task more, lets whatever the report set off finish.
 */
export async function toggleDetails( element: Element, open: boolean ): Promise<void> {
	const details = element as HTMLDetailsElement;

	// An element left as it was reports nothing, which would leave the wait below hanging.
	if ( details.open === open ) {
		throw new Error( `The details element is ${ open ? 'open' : 'closed' } already` );
	}

	const reported = new Promise( ( resolve ) => {
		details.addEventListener( 'toggle', resolve, { once: true } );
	} );

	details.open = open;
	await reported;

	await new Promise( ( resolve ) => {
		setTimeout( resolve, 0 );
	} );
}

export interface ScrollStub {
	/** Tells whoever observes the element that it is now in view, or out of it. */
	setInView( element: Element, inView: boolean ): void;
}

/**
 * Stands in for the browser's IntersectionObserver, which jsdom lacks, so a spec decides when an element
 * scrolls into view. Codex's useIntersectionObserver looks for the entry type as well before it observes.
 */
export function stubIntersectionObserver(): ScrollStub {
	const observers: { callback: IntersectionObserverCallback; elements: Set<Element> }[] = [];

	vi.stubGlobal( 'IntersectionObserver', class {

		private readonly observer: { callback: IntersectionObserverCallback; elements: Set<Element> };

		public constructor( callback: IntersectionObserverCallback ) {
			this.observer = { callback, elements: new Set() };
			observers.push( this.observer );
		}

		public observe( element: Element ): void {
			this.observer.elements.add( element );
		}

		public unobserve( element: Element ): void {
			this.observer.elements.delete( element );
		}

		public disconnect(): void {
			this.observer.elements.clear();
		}

	} );

	vi.stubGlobal( 'IntersectionObserverEntry', class {

		public get intersectionRatio(): number {
			return 0;
		}

	} );

	return {
		setInView( element: Element, inView: boolean ): void {
			for ( const { callback, elements } of observers ) {
				if ( elements.has( element ) ) {
					const entry = { target: element, isIntersecting: inView } as IntersectionObserverEntry;
					callback( [ entry ], {} as IntersectionObserver );
				}
			}
		},
	};
}

/**
 * Stands in for MediaWiki's `$.fn.updateTooltipAccessKeys`, naming the key in the title as core does
 * for Chromium: "Save [alt-shift-s]". Like core's, it adds no title and replaces a name it added before.
 */
export function stubUpdateTooltipAccessKeys(): void {
	vi.stubGlobal( '$', ( element: HTMLElement ) => ( {
		updateTooltipAccessKeys(): void {
			if ( element.title === '' ) {
				return;
			}

			const title = element.title.replace( / \[[^\]]*\]$/, '' );
			element.title = element.accessKey === '' ? title : `${ title } [alt-shift-${ element.accessKey }]`;
		},
	} ) );
}

/**
 * What MediaWiki's own bcp47() translates, from its own table: a MediaWiki code that is not a BCP 47
 * tag, and in `be-x-old`'s case one that lands on a tag another code already carries. A few are
 * enough for a spec to tell a translated code from one passed straight through, which a pass-through
 * fake hides; every other code passes through.
 */
const BCP_47_TAGS = new Map<string, string>( [
	[ 'als', 'gsw' ],
	[ 'be-x-old', 'be-tarask' ],
	[ 'simple', 'en-simple' ],
] );

// MediaWiki always has an interface and a content language, and the date formats of a reader in English who chose none.
const DEFAULT_CONFIG: Record<string, any> = {
	wgUserLanguage: 'en',
	wgContentLanguage: 'en',
	wgNeoWikiDateFormats: { day: 'j F Y', month: 'F Y', dateTime: 'H:i, j F Y' },
};

export interface MwMockOptions {
	messages?: Record<string, string | ( ( ...params: string[] ) => string )>;
	config?: Record<string, any>;
	/** The languages mw.language.getData reports names for, keyed by language code. */
	languageNames?: Record<string, string>;
	functions?: (
		'config' | 'message' | 'msg' | 'notify' | 'storage' | 'util' | 'language' | 'loader'
	)[];
}

export function setupMwMock(
	options: MwMockOptions = {},
): void {
	const {
		messages: customMessages = {},
		config: customConfig = {},
		languageNames: customLanguageNames = {},
		functions = [
			'config',
			'message',
			'msg',
			'notify',
			'language',
		],
	} = options;

	const mwMock: any = {};

	// Read through rather than copied, so a spec can change a setting after mocking.
	const configValue = ( key: string ): any => customConfig[ key ] ?? DEFAULT_CONFIG[ key ];

	const resolveMessage = ( key: string, params: any[] ): string => {
		// Rendered by real MediaWiki everywhere a Subject nobody named is shown, so the fake carries
		// it rather than each spec restating the marker's shape.
		if ( key === 'neowiki-subject-generated-name' && customMessages[ key ] === undefined ) {
			return `(${ params[ 0 ] })`;
		}

		// And so is the name of a Dependent Subject nobody named, also as told apart by its first value.
		if ( key === 'neowiki-dependent-subject-name' && customMessages[ key ] === undefined ) {
			return `${ params[ 0 ] } of ${ params[ 1 ] }`;
		}

		if ( key === 'neowiki-dependent-subject-identified-name' && customMessages[ key ] === undefined ) {
			return `${ params[ 0 ] } (${ params[ 1 ] }: ${ params[ 2 ] })`;
		}

		// Core's own wrapper, whose brackets a locale can change. Carried here for the same reason.
		if ( key === 'parentheses' && customMessages[ key ] === undefined ) {
			return `(${ params[ 0 ] })`;
		}

		// And so is the name of a severity control, which the severity helpers below find it by.
		if ( key === 'neowiki-severity-input-label' && customMessages[ key ] === undefined ) {
			return `Severity of "${ params[ 0 ] }": ${ params[ 1 ] }`;
		}

		if ( SEVERITY_LEVEL_NAMES[ key ] !== undefined && customMessages[ key ] === undefined ) {
			return SEVERITY_LEVEL_NAMES[ key ];
		}

		const message = customMessages[ key ];
		if ( typeof message === 'function' ) {
			return message( ...params );
		}
		if ( message !== undefined ) {
			return message;
		}
		return key + params.join( '' );
	};

	const implementations: Record<string, any> = {
		config: () => ( {
			get: vi.fn( configValue ),
			set: vi.fn( ( key: string, value: unknown ) => {
				customConfig[ key ] = value;
			} ),
		} ),
		message: () => vi.fn( ( key: string, ...params: any[] ) => ( {
			text: () => resolveMessage( key, params ),
			parse: () => resolveMessage( key, params ),
			// Renders a message the way mw.notify does since MediaWiki 1.46, as nodes rather than a
			// string: a node parameter such as a link stays a node, everything else reads as the
			// key-plus-parameters text the other formats produce.
			parseDom: () => {
				const container = document.createElement( 'span' );
				container.append(
					key,
					...params.map( ( param ) => param instanceof Node ? param : String( param ) ),
				);
				return container;
			},
		} ) ),
		msg: () => vi.fn( ( key: string, ...params: string[] ) => resolveMessage( key, params ) ),
		notify: () => vi.fn(),
		storage: () => ( {
			session: {
				get: vi.fn(),
				set: vi.fn(),
				remove: vi.fn(),
			},
		} ),
		language: () => ( {
			bcp47: vi.fn( ( code: string ) => BCP_47_TAGS.get( code.toLowerCase() ) ?? code ),
			getData: vi.fn(
				( _langCode: string, dataKey: string ) => dataKey === 'languageNames' ? customLanguageNames : undefined,
			),
			// MediaWiki's own chain starts at the interface language and ends at English, which every
			// wiki falls back to; the fake carries just that, so a spec setting a user language gets a
			// chain of its own without configuring one.
			getFallbackLanguageChain: vi.fn( () => [ configValue( 'wgUserLanguage' ), 'en' ] ),
			// MediaWiki formats a number the way the interface language writes it; the fake groups its digits the
			// English way, so a spec can tell a formatted number from a bare one.
			convertNumber: vi.fn( ( number: number ) => number.toLocaleString( 'en-US' ) ),
			// MediaWiki joins a list the way the interface language does; the fake joins it the English way.
			listToText: vi.fn( ( list: string[] ) => list.length < 2 ?
				list.join( '' ) :
				`${ list.slice( 0, -1 ).join( ', ' ) } and ${ list[ list.length - 1 ] }` ),
			months: ENGLISH_MONTHS,
		} ),
		// As on a wiki that registers no module beyond NeoWiki's own, which a spec can change.
		loader: () => ( {
			getState: vi.fn( () => null ),
		} ),
		util: () => ( {
			wikiScript: vi.fn( () => '/rest.php' ),
			// Query parameters are part of the URL a caller asked for - a Data tab is the page's own
			// URL plus action=subjects - so the fake carries them rather than dropping them.
			getUrl: vi.fn( ( title: string, params?: Record<string, string> ) =>
				`/wiki/${ title }` + ( params === undefined ? '' : `?${ new URLSearchParams( params ) }` ) ),
		} ),
	};

	functions.forEach( ( funcName ) => {
		if ( implementations[ funcName ] ) {
			mwMock[ funcName ] = implementations[ funcName ]();
		}
	} );

	vi.stubGlobal( 'mw', mwMock );
}
