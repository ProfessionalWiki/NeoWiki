import './neowiki-test-env';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import type { Pinia } from 'pinia';
import { useSubjectStore } from '@/stores/SubjectStore';
import { loadNotificationsForEditors, prefetchEditingCodeOnIntent, registerSubjectCreatorClickHandler } from '@/neowiki';
import { holdAnotherEditorOpening } from './VueTestHelpers.ts';

describe( 'registerSubjectCreatorClickHandler', () => {
	let pinia: Pinia;
	let store: ReturnType<typeof useSubjectStore>;
	let controller: AbortController;

	beforeEach( () => {
		pinia = createPinia();
		setActivePinia( pinia );
		store = useSubjectStore();
		controller = new AbortController();
		registerSubjectCreatorClickHandler( pinia, controller.signal );
		document.body.innerHTML = '';
	} );

	afterEach( () => {
		controller.abort();
	} );

	it( 'opens the subject creator when a matching element is directly clicked', () => {
		const button = document.createElement( 'button' );
		button.setAttribute( 'data-mw-neowiki-action', 'open-subject-creator' );
		document.body.appendChild( button );

		const notPrevented = button.dispatchEvent( new MouseEvent( 'click', { bubbles: true, cancelable: true } ) );

		expect( store.subjectCreatorOpen ).toBe( true );
		expect( notPrevented ).toBe( false );
	} );

	it( 'opens the subject creator when a descendant inside a matching element is clicked', () => {
		const link = document.createElement( 'a' );
		link.setAttribute( 'data-mw-neowiki-action', 'open-subject-creator' );
		const span = document.createElement( 'span' );
		link.appendChild( span );
		document.body.appendChild( link );

		const notPrevented = span.dispatchEvent( new MouseEvent( 'click', { bubbles: true, cancelable: true } ) );

		expect( store.subjectCreatorOpen ).toBe( true );
		expect( notPrevented ).toBe( false );
	} );

	it( 'opens no subject creator while an editor is opening, without following the link', () => {
		const link = document.createElement( 'a' );
		link.setAttribute( 'data-mw-neowiki-action', 'open-subject-creator' );
		document.body.appendChild( link );
		holdAnotherEditorOpening();

		const notPrevented = link.dispatchEvent( new MouseEvent( 'click', { bubbles: true, cancelable: true } ) );

		expect( store.subjectCreatorOpen ).toBe( false );
		expect( notPrevented ).toBe( false );
	} );

	it( 'does nothing when an unrelated element is clicked', () => {
		const unrelated = document.createElement( 'div' );
		document.body.appendChild( unrelated );

		const notPrevented = unrelated.dispatchEvent( new MouseEvent( 'click', { bubbles: true, cancelable: true } ) );

		expect( store.subjectCreatorOpen ).toBe( false );
		expect( notPrevented ).toBe( true );
	} );
} );

describe( 'prefetchEditingCodeOnIntent', () => {
	let loadedModules: string[];
	let controller: AbortController;

	beforeEach( () => {
		loadedModules = [];
		vi.stubGlobal( 'mw', { loader: { load: ( moduleName: string ) => loadedModules.push( moduleName ) } } );
		controller = new AbortController();
		prefetchEditingCodeOnIntent( controller.signal );
		document.body.innerHTML =
			'<div class="ext-neowiki-infobox"><p class="beside-control">ACME Inc</p>' +
			'<button data-mw-neowiki-editing-control><span>Edit</span></button></div>' +
			'<a href="#" data-mw-neowiki-action="open-subject-creator">Create subject</a>';
	} );

	afterEach( () => {
		controller.abort();
		vi.unstubAllGlobals();
	} );

	function element( selector: string ): Element {
		return document.querySelector( selector )!;
	}

	it( 'loads the editing code once the pointer reaches an editing control', () => {
		element( 'button span' ).dispatchEvent( new Event( 'pointerover', { bubbles: true } ) );

		expect( loadedModules ).toEqual( [ 'ext.neowiki' ] );
	} );

	// Such as to select text there.
	it( 'leaves the editing code out while the pointer is beside an editing control', () => {
		element( '.beside-control' ).dispatchEvent( new Event( 'pointerover', { bubbles: true } ) );

		expect( loadedModules ).toEqual( [] );
	} );

	it( 'loads the editing code once focus reaches the page\'s Subject creator link', () => {
		element( '[data-mw-neowiki-action]' ).dispatchEvent( new FocusEvent( 'focusin', { bubbles: true } ) );

		expect( loadedModules ).toEqual( [ 'ext.neowiki' ] );
	} );
} );

describe( 'loadNotificationsForEditors', () => {
	let loadedModules: string[];

	function loadFor( isProbablyEditable: boolean ): void {
		loadedModules = [];
		vi.stubGlobal( 'mw', {
			config: { get: ( key: string ) => key === 'wgIsProbablyEditable' ? isProbablyEditable : null },
			loader: { load: ( moduleName: string ) => loadedModules.push( moduleName ) },
		} );

		loadNotificationsForEditors();
	}

	afterEach( () => {
		vi.unstubAllGlobals();
	} );

	it( 'loads notifications for a viewer who may edit the page', () => {
		loadFor( true );

		expect( loadedModules ).toEqual( [ 'mediawiki.notification' ] );
	} );

	it( 'loads no notifications for a viewer who may not edit the page', () => {
		loadFor( false );

		expect( loadedModules ).toEqual( [] );
	} );
} );
