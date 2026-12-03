import { enableAutoUnmount, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import type { Component, Ref } from 'vue';
import { CdxDialog, CdxMenuButton, CdxSelect } from '@wikimedia/codex';
import { useEscapeLayer, useEscapeLayerAnywhere } from '@/composables/useEscapeLayer.ts';
import {
	dialogOfAnotherExtension,
	installEscapeLayers,
	listenForDialogKeys,
	openMenuAndPressEscape,
	pressKey,
	sendKey,
} from '../VueTestHelpers.ts';

enableAutoUnmount( afterEach );

describe( 'useEscapeLayer', () => {
	beforeEach( () => {
		installEscapeLayers();
	} );

	function neoWikiDialog(): HTMLElement {
		const dialog = document.createElement( 'div' );
		dialog.classList.add( 'cdx-dialog', 'ext-neowiki-ui' );
		document.body.append( dialog );
		onTestFinished( () => dialog.remove() );

		return dialog;
	}

	// Keys go where the focus is, so a control that takes none would leave a test pressing them elsewhere.
	function focusIn( host: Element, control: HTMLElement ): HTMLElement {
		host.append( control );

		control.focus();
		if ( document.activeElement !== control ) {
			throw new Error( 'The control took no focus: its host is not in the document.' );
		}

		return control;
	}

	async function pressEscapeOn( host: Element, control: HTMLElement ): Promise<void> {
		focusIn( host, control );
		await pressKey( 'Escape' );
	}

	// The control of a Codex menu: a combobox, expanded while the menu is open. Codex closes the menu on the
	// Escape keydown, and keeps that keydown, as it does every key it acts on, from the browser.
	function codexMenuControl( state: 'open' | 'closed' ): HTMLButtonElement {
		const control = document.createElement( 'button' );
		control.setAttribute( 'role', 'combobox' );
		control.setAttribute( 'aria-expanded', String( state === 'open' ) );
		control.addEventListener( 'keydown', ( event ) => {
			if ( event.key === 'Escape' ) {
				event.preventDefault();
				control.setAttribute( 'aria-expanded', 'false' );
			}
		} );

		return control;
	}

	function closedMenuButtonToggle(): HTMLButtonElement {
		const toggle = document.createElement( 'button' );
		toggle.setAttribute( 'aria-haspopup', 'menu' );
		toggle.setAttribute( 'aria-expanded', 'false' );
		toggle.addEventListener( 'keydown', ( event ) => event.preventDefault() );

		return toggle;
	}

	interface Layer {
		wrapper: VueWrapper;
		element: HTMLElement;
		close: ReturnType<typeof vi.fn>;
		open: Ref<boolean>;
	}

	// A layer that NeoWiki code opens, with a button to put the focus in, mounted into `host`.
	function layerIn( host: Element ): Layer {
		const close = vi.fn();
		const open = ref( true );
		const wrapper = mount( {
			setup() {
				const root = ref<HTMLElement | null>( null );
				useEscapeLayer( root, open, close );

				return () => h( 'div', { ref: root }, [ h( 'button', 'In the layer' ) ] );
			},
		}, { attachTo: host } );

		return { wrapper, element: wrapper.element as HTMLElement, close, open };
	}

	function buttonIn( layer: Layer ): HTMLElement {
		return layer.element.querySelector( 'button' )!;
	}

	// One that takes the Escape wherever the focus is, as an info button's text does.
	function layerAnywhere(): ReturnType<typeof vi.fn> {
		const close = vi.fn();
		mount( {
			setup() {
				useEscapeLayerAnywhere( ref( true ), close );

				return () => h( 'span' );
			},
		}, { attachTo: neoWikiDialog() } );

		return close;
	}

	describe( 'a layer open wherever the focus is', () => {
		it( 'closes on an Escape pressed outside it, which reaches nothing else', async () => {
			const dialogKeyup = listenForDialogKeys();
			const close = layerAnywhere();

			await pressEscapeOn( neoWikiDialog(), document.createElement( 'button' ) );

			expect( close ).toHaveBeenCalledTimes( 1 );
			expect( dialogKeyup ).not.toHaveBeenCalled();
		} );

		it( 'goes before the layer around the focus', async () => {
			const aroundTheFocus = layerIn( neoWikiDialog() );
			const close = layerAnywhere();
			buttonIn( aroundTheFocus ).focus();

			await pressKey( 'Escape' );

			expect( close ).toHaveBeenCalledTimes( 1 );
			expect( aroundTheFocus.close ).not.toHaveBeenCalled();
		} );

		it( 'stays open on the Escape that closes a Codex menu', async () => {
			const close = layerAnywhere();

			await pressEscapeOn( neoWikiDialog(), codexMenuControl( 'open' ) );

			expect( close ).not.toHaveBeenCalled();
		} );
	} );

	describe( 'an open layer', () => {
		it( 'closes on the keyup of an Escape pressed in it', async () => {
			const layer = layerIn( neoWikiDialog() );
			buttonIn( layer ).focus();

			await sendKey( 'keydown', 'Escape' );
			expect( layer.close ).not.toHaveBeenCalled();

			await sendKey( 'keyup', 'Escape' );
			expect( layer.close ).toHaveBeenCalledTimes( 1 );
		} );

		it( 'keeps the Escape that closes it from the dialog', async () => {
			const dialogKeyup = listenForDialogKeys();
			const layer = layerIn( neoWikiDialog() );
			buttonIn( layer ).focus();

			await pressKey( 'Escape' );

			expect( dialogKeyup ).not.toHaveBeenCalled();
		} );

		it( 'closes once while Escape is held', async () => {
			const layer = layerIn( neoWikiDialog() );
			buttonIn( layer ).focus();

			await sendKey( 'keydown', 'Escape' );
			await sendKey( 'keydown', 'Escape', { repeat: true } );
			await sendKey( 'keyup', 'Escape' );

			expect( layer.close ).toHaveBeenCalledTimes( 1 );
		} );

		it( 'leaves an Escape pressed outside it to the dialog', async () => {
			const dialogKeyup = listenForDialogKeys();
			const dialog = neoWikiDialog();
			const layer = layerIn( dialog );

			await pressEscapeOn( dialog, document.createElement( 'button' ) );

			expect( layer.close ).not.toHaveBeenCalled();
			expect( dialogKeyup ).toHaveBeenCalledTimes( 1 );
		} );

		it( 'stays open on the Escape that cancels an input-method composition, which reaches nothing else', async () => {
			const dialogKeyup = listenForDialogKeys();
			const layer = layerIn( neoWikiDialog() );
			buttonIn( layer ).focus();

			await sendKey( 'keydown', 'Escape', { isComposing: true } );
			await sendKey( 'keyup', 'Escape' );

			expect( layer.close ).not.toHaveBeenCalled();
			expect( dialogKeyup ).not.toHaveBeenCalled();
		} );

		// As Firefox on a Mac sends it: the keydown an input method takes is the Process key, and only its keyup is Escape.
		it( 'stays open on an Escape whose keydown an input method took, which reaches nothing else', async () => {
			const dialogKeyup = listenForDialogKeys();
			const layer = layerIn( neoWikiDialog() );
			buttonIn( layer ).focus();

			await sendKey( 'keydown', 'Process', { keyCode: 229 } );
			await sendKey( 'keyup', 'Escape' );

			expect( layer.close ).not.toHaveBeenCalled();
			expect( dialogKeyup ).not.toHaveBeenCalled();
		} );

		// As Safari sends it: an Escape keydown not marked as composing, but with the key code input methods give.
		it( 'stays open on the Escape that cancels a composition in Safari', async () => {
			const layer = layerIn( neoWikiDialog() );
			buttonIn( layer ).focus();

			await sendKey( 'keydown', 'Escape', { keyCode: 229 } );
			await sendKey( 'keyup', 'Escape' );

			expect( layer.close ).not.toHaveBeenCalled();
		} );

		it( 'stays open on the Escape that closes a Codex menu in it', async () => {
			const dialogKeyup = listenForDialogKeys();
			const layer = layerIn( neoWikiDialog() );

			await pressEscapeOn( layer.element, codexMenuControl( 'open' ) );

			expect( layer.close ).not.toHaveBeenCalled();
			expect( dialogKeyup ).not.toHaveBeenCalled();
		} );

		it( 'closes on an Escape pressed on the closed menu of a Codex control in it', async () => {
			const layer = layerIn( neoWikiDialog() );

			await pressEscapeOn( layer.element, codexMenuControl( 'closed' ) );

			expect( layer.close ).toHaveBeenCalledTimes( 1 );
		} );

		it( 'closes on an Escape pressed on an expanded combobox of its own, which closes on the keyup', async () => {
			const layer = layerIn( neoWikiDialog() );
			const ownCombobox = document.createElement( 'input' );
			ownCombobox.setAttribute( 'role', 'combobox' );
			ownCombobox.setAttribute( 'aria-expanded', 'true' );

			await pressEscapeOn( layer.element, ownCombobox );

			expect( layer.close ).toHaveBeenCalledTimes( 1 );
		} );
	} );

	// Whichever of them opened last, as a pane opens around a field whose inline edit is already open.
	it( 'closes only the innermost open layer around the focus', async () => {
		const outer = layerIn( neoWikiDialog() );
		const inner = layerIn( outer.element );
		outer.open.value = false;
		await outer.wrapper.vm.$nextTick();
		outer.open.value = true;
		await outer.wrapper.vm.$nextTick();
		buttonIn( inner ).focus();

		await pressKey( 'Escape' );

		expect( inner.close ).toHaveBeenCalledTimes( 1 );
		expect( outer.close ).not.toHaveBeenCalled();
	} );

	it( 'passes the Escape to the layer around a closed one', async () => {
		const outer = layerIn( neoWikiDialog() );
		const inner = layerIn( outer.element );
		inner.open.value = false;
		await inner.wrapper.vm.$nextTick();
		buttonIn( inner ).focus();

		await pressKey( 'Escape' );

		expect( inner.close ).not.toHaveBeenCalled();
		expect( outer.close ).toHaveBeenCalledTimes( 1 );
	} );

	describe( 'with no layer open', () => {
		it( 'keeps the Escape that closes a menu from the dialog around it', async () => {
			const dialogKeyup = listenForDialogKeys();

			await pressEscapeOn( neoWikiDialog(), codexMenuControl( 'open' ) );

			expect( dialogKeyup ).not.toHaveBeenCalled();
		} );

		it( 'keeps a held Escape that closes a menu from the dialog', async () => {
			const dialogKeyup = listenForDialogKeys();
			focusIn( neoWikiDialog(), codexMenuControl( 'open' ) );

			await sendKey( 'keydown', 'Escape' );
			await sendKey( 'keydown', 'Escape', { repeat: true } );
			await sendKey( 'keyup', 'Escape' );

			expect( dialogKeyup ).not.toHaveBeenCalled();
		} );

		it( 'keeps the Escape that closes a menu from the dialog while another key goes down and up', async () => {
			const dialogKeyup = listenForDialogKeys();
			focusIn( neoWikiDialog(), codexMenuControl( 'open' ) );

			await sendKey( 'keydown', 'Escape' );
			await sendKey( 'keydown', 'Tab' );
			await sendKey( 'keyup', 'Tab' );
			await sendKey( 'keyup', 'Escape' );

			expect( dialogKeyup ).not.toHaveBeenCalled();
		} );

		it( 'keeps the Escape that closes a menu from the dialog when late results reopen the menu', async () => {
			const dialogKeyup = listenForDialogKeys();
			const control = focusIn( neoWikiDialog(), codexMenuControl( 'open' ) );

			await sendKey( 'keydown', 'Escape' );
			control.setAttribute( 'aria-expanded', 'true' );
			await sendKey( 'keyup', 'Escape' );

			expect( dialogKeyup ).not.toHaveBeenCalled();
		} );

		it.each( [
			[ 'combobox', (): HTMLButtonElement => codexMenuControl( 'closed' ) ],
			[ 'menu button', closedMenuButtonToggle ],
		] )( 'lets an Escape pressed on the closed menu of a %s reach the dialog', async ( _kind, closedControl ) => {
			const dialogKeyup = listenForDialogKeys();

			await pressEscapeOn( neoWikiDialog(), closedControl() );

			expect( dialogKeyup ).toHaveBeenCalledTimes( 1 );
		} );

		it( 'leaves the Escape that closes a menu in a dialog of other code alone', async () => {
			const dialogKeyup = listenForDialogKeys();

			await pressEscapeOn( dialogOfAnotherExtension(), codexMenuControl( 'open' ) );

			expect( dialogKeyup ).toHaveBeenCalledTimes( 1 );
		} );
	} );

	describe( 'in a Codex dialog', () => {
		function mountDialogWith( menuComponent: Component ): VueWrapper {
			return mount( defineComponent( {
				components: { CdxDialog, MenuComponent: menuComponent },
				setup: () => ( { items: [ { value: 'Person' }, { value: 'Company' } ] } ),
				template: `
					<CdxDialog :open="true" title="Dialog" class="ext-neowiki-ui">
						<MenuComponent :selected="null" :menu-items="items" />
					</CdxDialog>
				`,
			} ) );
		}

		it.each( [
			[ 'select', CdxSelect, '[role="combobox"]' ],
			[ 'menu button', CdxMenuButton, 'button' ],
		] )( 'stays open on the Escape that closes the menu of a Codex %s in it', async ( _name, menuComponent, controlSelector ) => {
			const dialog = mountDialogWith( menuComponent );
			const trigger = dialog.findComponent( menuComponent ).find<HTMLElement>( controlSelector );

			await openMenuAndPressEscape( trigger.element );

			expect( trigger.attributes( 'aria-expanded' ) ).toBe( 'false' );
			expect( dialog.findComponent( CdxDialog ).emitted( 'update:open' ) ).toBeUndefined();
		} );
	} );
} );
