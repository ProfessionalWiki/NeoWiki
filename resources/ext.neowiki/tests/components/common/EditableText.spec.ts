import { enableAutoUnmount, mount, VueWrapper, DOMWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import EditableText from '@/components/common/EditableText.vue';
import { installEscapeLayers, listenForDialogKeys, pressKey, pressOn } from '../../VueTestHelpers.ts';

enableAutoUnmount( afterEach );

describe( 'EditableText', () => {
	beforeEach( () => {
		installEscapeLayers();
	} );

	// Attached, so that its keys reach the document, where Escape is handed to the open field.
	const mountComponent = ( props: Partial<InstanceType<typeof EditableText>['$props']> = {} ): VueWrapper =>
		mount( EditableText, {
			attachTo: document.body,
			props: {
				modelValue: 'Acme Anvil',
				editButtonLabel: 'Rename',
				inputAriaLabel: 'Subject label',
				...props,
			},
		} );

	function editButton( wrapper: VueWrapper ): DOMWrapper<Element> {
		return wrapper.find( 'button[aria-label="Rename"]' );
	}

	async function startEditing( wrapper: VueWrapper ): Promise<DOMWrapper<Element>> {
		await editButton( wrapper ).trigger( 'click' );
		return wrapper.find( 'input' );
	}

	it( 'shows the value as text', () => {
		const wrapper = mountComponent();

		expect( wrapper.find( '.ext-neowiki-editable-text__text' ).text() ).toBe( 'Acme Anvil' );
	} );

	it( 'shows the placeholder when the value is empty', () => {
		const wrapper = mountComponent( { modelValue: '', placeholder: 'Unnamed' } );

		expect( wrapper.find( '.ext-neowiki-editable-text__text' ).text() ).toBe( 'Unnamed' );
	} );

	it( 'keeps showing the placeholder once the input is open', async () => {
		const wrapper = mountComponent( { modelValue: '', placeholder: 'Unnamed' } );

		const input = await startEditing( wrapper );

		expect( input.attributes( 'placeholder' ) ).toBe( 'Unnamed' );
	} );

	it( 'opens an input holding the current value when the edit button is clicked', async () => {
		const wrapper = mountComponent();

		const input = await startEditing( wrapper );

		expect( ( input.element as HTMLInputElement ).value ).toBe( 'Acme Anvil' );
	} );

	it( 'commits the draft once the Enter pressed in it is released', async () => {
		const wrapper = mountComponent();

		const input = await startEditing( wrapper );
		await input.setValue( 'Renamed Anvil' );
		await input.trigger( 'keydown', { key: 'Enter' } );
		expect( wrapper.emitted( 'update:modelValue' ) ).toBeUndefined();

		await input.trigger( 'keyup', { key: 'Enter' } );
		expect( wrapper.emitted( 'update:modelValue' ) ).toEqual( [ [ 'Renamed Anvil' ] ] );
	} );

	it( 'commits the draft on blur', async () => {
		const wrapper = mountComponent();

		const input = await startEditing( wrapper );
		await input.setValue( 'Renamed Anvil' );
		await input.trigger( 'blur' );

		expect( wrapper.emitted( 'update:modelValue' ) ).toEqual( [ [ 'Renamed Anvil' ] ] );
	} );

	it( 'returns to display mode after committing', async () => {
		const wrapper = mountComponent();

		const input = await startEditing( wrapper );
		await pressOn( input, 'Enter' );

		expect( wrapper.find( 'input' ).exists() ).toBe( false );
		expect( wrapper.find( '.ext-neowiki-editable-text__text' ).exists() ).toBe( true );
	} );

	it( 'reports a typed draft as dirty', async () => {
		const wrapper = mountComponent();

		const input = await startEditing( wrapper );
		await input.setValue( 'Renamed Anvil' );

		expect( wrapper.emitted( 'dirty' ) ).toEqual( [ [ true ] ] );
	} );

	it( 'reports the draft clean again once it is discarded', async () => {
		const wrapper = mountComponent();

		const input = await startEditing( wrapper );
		await input.setValue( 'Renamed Anvil' );
		await pressOn( input, 'Escape' );

		expect( wrapper.emitted( 'dirty' ) ).toEqual( [ [ true ], [ false ] ] );
	} );

	it( 'reports nothing when the field is merely opened', async () => {
		const wrapper = mountComponent();

		await startEditing( wrapper );

		expect( wrapper.emitted( 'dirty' ) ).toBeUndefined();
	} );

	it( 'keeps the input in place while the pointer press that blurred it lasts', async () => {
		const wrapper = mountComponent();
		const input = await startEditing( wrapper );
		await input.setValue( 'Renamed Anvil' );

		document.dispatchEvent( new Event( 'pointerdown' ) );
		await input.trigger( 'blur' );

		expect( wrapper.emitted( 'update:modelValue' ) ).toEqual( [ [ 'Renamed Anvil' ] ] );
		expect( wrapper.find( 'input' ).exists() ).toBe( true );
	} );

	it( 'closes the input once that press ends', async () => {
		const wrapper = mountComponent();
		const input = await startEditing( wrapper );
		document.dispatchEvent( new Event( 'pointerdown' ) );
		await input.trigger( 'blur' );

		document.dispatchEvent( new Event( 'pointerup' ) );
		await new Promise( ( resolve ) => {
			setTimeout( resolve );
		} );
		await nextTick();

		expect( wrapper.find( 'input' ).exists() ).toBe( false );
	} );

	it( 'commits the draft when the host asks', async () => {
		const wrapper = mountComponent();
		const input = await startEditing( wrapper );
		await input.setValue( 'Renamed Anvil' );

		( wrapper.vm as any ).commit();
		await nextTick();

		expect( wrapper.emitted( 'update:modelValue' ) ).toEqual( [ [ 'Renamed Anvil' ] ] );
		expect( wrapper.find( 'input' ).exists() ).toBe( false );
	} );

	it( 'reports the draft clean when it is taken down mid-edit', async () => {
		const reports = vi.fn();
		const wrapper = mountComponent( { onDirty: reports } );
		const input = await startEditing( wrapper );
		await input.setValue( 'Renamed Anvil' );

		wrapper.unmount();

		expect( reports.mock.calls ).toEqual( [ [ true ], [ false ] ] );
	} );

	it( 'does not emit when the draft equals the value', async () => {
		const wrapper = mountComponent();

		const input = await startEditing( wrapper );
		await pressOn( input, 'Enter' );

		expect( wrapper.emitted( 'update:modelValue' ) ).toBeUndefined();
	} );

	it( 'discards the draft on Escape', async () => {
		const wrapper = mountComponent();

		const input = await startEditing( wrapper );
		await input.setValue( 'Renamed Anvil' );
		await pressOn( input, 'Escape' );

		expect( wrapper.emitted( 'update:modelValue' ) ).toBeUndefined();
		expect( wrapper.find( 'input' ).exists() ).toBe( false );
	} );

	it( 'does not commit the blur that follows an Escape', async () => {
		const wrapper = mountComponent();

		const input = await startEditing( wrapper );
		await input.setValue( 'Renamed Anvil' );
		await pressOn( input, 'Escape' );
		await input.trigger( 'blur' );

		expect( wrapper.emitted( 'update:modelValue' ) ).toBeUndefined();
	} );

	it( 'keeps the Escape that discards the draft from the dialog', async () => {
		const dialogKeyup = listenForDialogKeys();
		const wrapper = mountComponent();

		await startEditing( wrapper );

		// Sent where the focus is, as a browser sends it: the keyup follows the focus if the keydown moved it.
		await pressKey( 'Escape' );

		expect( dialogKeyup ).not.toHaveBeenCalled();
	} );

	it( 'leaves Escape to the dialog while it is not being edited', async () => {
		const dialogKeyup = listenForDialogKeys();
		const wrapper = mountComponent();
		( editButton( wrapper ).element as HTMLElement ).focus();

		await pressKey( 'Escape' );

		expect( dialogKeyup ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'ignores an Enter that confirms text composition', async () => {
		const wrapper = mountComponent();

		const input = await startEditing( wrapper );
		await input.setValue( 'Renamed Anvil' );
		await pressOn( input, 'Enter', { isComposing: true } );

		expect( wrapper.emitted( 'update:modelValue' ) ).toBeUndefined();
		expect( wrapper.find( 'input' ).exists() ).toBe( true );
	} );

	it( 'ignores an Escape that cancels text composition', async () => {
		const wrapper = mountComponent();

		const input = await startEditing( wrapper );
		await input.setValue( 'Renamed Anvil' );
		await pressOn( input, 'Escape', { isComposing: true } );

		expect( wrapper.find( 'input' ).exists() ).toBe( true );
	} );

	it( 'aborts editing when the value changes underneath the edit', async () => {
		const wrapper = mountComponent();

		await startEditing( wrapper );
		await wrapper.setProps( { modelValue: 'Replaced Subject' } );

		expect( wrapper.find( 'input' ).exists() ).toBe( false );
		expect( wrapper.emitted( 'update:modelValue' ) ).toBeUndefined();
	} );

	it( 'labels the input for assistive technology', async () => {
		const wrapper = mountComponent();

		const input = await startEditing( wrapper );

		expect( input.attributes( 'aria-label' ) ).toBe( 'Subject label' );
	} );

	it( 'closes on a blank commit', async () => {
		const wrapper = mountComponent();

		const input = await startEditing( wrapper );
		await input.setValue( '' );
		await pressOn( input, 'Enter' );

		expect( wrapper.find( 'input' ).exists() ).toBe( false );
	} );

	describe( 'a draft it cannot commit', () => {
		function mountRefusingTaken(): VueWrapper {
			return mountComponent( { errorOf: ( draft: string ) => draft === 'Taken' ? 'That name is taken' : null } );
		}

		async function typeTaken( wrapper: VueWrapper ): Promise<DOMWrapper<Element>> {
			const input = await startEditing( wrapper );
			await input.setValue( 'Taken' );

			return input;
		}

		it( 'says why under the input', async () => {
			const wrapper = mountRefusingTaken();

			await typeTaken( wrapper );

			expect( wrapper.find( '.cdx-message--error' ).text() ).toBe( 'That name is taken' );
		} );

		it( 'marks the input as in error', async () => {
			const wrapper = mountRefusingTaken();

			await typeTaken( wrapper );

			expect( wrapper.find( '.cdx-text-input' ).classes() ).toContain( 'cdx-text-input--status-error' );
		} );

		it( 'marks the input invalid for assistive technology', async () => {
			const wrapper = mountRefusingTaken();

			const input = await typeTaken( wrapper );

			expect( input.attributes( 'aria-invalid' ) ).toBe( 'true' );
		} );

		it( 'says nothing while the draft can be committed', async () => {
			const wrapper = mountRefusingTaken();

			const input = await startEditing( wrapper );

			expect( wrapper.find( '.cdx-message' ).exists() ).toBe( false );
			expect( input.attributes( 'aria-invalid' ) ).toBeUndefined();
		} );

		it( 'commits a draft it can commit', async () => {
			const wrapper = mountRefusingTaken();
			const input = await startEditing( wrapper );
			await input.setValue( 'Renamed Anvil' );

			await pressOn( input, 'Enter' );

			expect( wrapper.emitted( 'update:modelValue' ) ).toEqual( [ [ 'Renamed Anvil' ] ] );
		} );

		it.each( [
			[ 'Enter', ( input: DOMWrapper<Element> ): Promise<void> => pressOn( input, 'Enter' ) ],
			[ 'blur', ( input: DOMWrapper<Element> ): Promise<void> => input.trigger( 'blur' ) ],
		] )( 'stays open on %s, emitting nothing', async ( _case, commit ) => {
			const wrapper = mountRefusingTaken();
			const input = await typeTaken( wrapper );

			await commit( input );

			expect( wrapper.find( 'input' ).exists() ).toBe( true );
			expect( wrapper.emitted( 'update:modelValue' ) ).toBeUndefined();
		} );

		it( 'is discarded on Escape', async () => {
			const wrapper = mountRefusingTaken();
			const input = await typeTaken( wrapper );

			await pressOn( input, 'Escape' );

			expect( wrapper.find( 'input' ).exists() ).toBe( false );
			expect( wrapper.emitted( 'update:modelValue' ) ).toBeUndefined();
		} );

		it( 'tells the host nothing once it is discarded', async () => {
			const wrapper = mountRefusingTaken();
			const input = await typeTaken( wrapper );

			await pressOn( input, 'Escape' );

			expect( ( wrapper.vm as unknown as { error: string | null } ).error ).toBeNull();
		} );
	} );

	describe( 'focus management', () => {
		it( 'focuses the input when editing starts', async () => {
			const wrapper = mountComponent();

			const input = await startEditing( wrapper );

			expect( document.activeElement ).toBe( input.element );
		} );

		it( 'returns focus to the edit button after committing with Enter', async () => {
			const wrapper = mountComponent();

			const input = await startEditing( wrapper );
			await input.setValue( 'Renamed Anvil' );
			await pressOn( input, 'Enter' );
			await nextTick();

			expect( document.activeElement ).toBe( editButton( wrapper ).element );
		} );

		it( 'returns focus to the edit button after cancelling with Escape', async () => {
			const wrapper = mountComponent();

			const input = await startEditing( wrapper );
			await pressOn( input, 'Escape' );
			await nextTick();

			expect( document.activeElement ).toBe( editButton( wrapper ).element );
		} );
	} );

	describe( 'a held Enter', () => {
		it( 'leaves the field open through the autorepeats of the Enter that opened it', async () => {
			const wrapper = mountComponent();

			await pressOn( await startEditing( wrapper ), 'Enter', { repeat: true } );

			expect( wrapper.find( 'input' ).exists() ).toBe( true );
		} );

		it( 'opens the field once it is released on the edit button', async () => {
			const wrapper = mountComponent();
			const button = editButton( wrapper );

			await button.trigger( 'keydown', { key: 'Enter' } );
			await button.trigger( 'keydown', { key: 'Enter', repeat: true } );
			expect( wrapper.find( 'input' ).exists() ).toBe( false );

			await button.trigger( 'keyup', { key: 'Enter' } );
			await nextTick();
			expect( document.activeElement ).toBe( wrapper.find( 'input' ).element );
		} );
	} );
} );
