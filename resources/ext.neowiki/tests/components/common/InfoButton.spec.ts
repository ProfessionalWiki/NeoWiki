import { DOMWrapper, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { defineComponent, KeepAlive, nextTick, ref } from 'vue';
import InfoButton from '@/components/common/InfoButton.vue';
import InfoButtonSpace from '@/components/common/InfoButtonSpace.vue';
import { accessibleName, createI18nMock, describedAs, installEscapeLayers, listenForDialogKeys, pressKey } from '../../VueTestHelpers.ts';

describe( 'InfoButton', () => {

	// Shaped as a Codex field: the label, then the control holding the button and the input.
	const FieldOfFounded = {
		components: { InfoButton, InfoButtonSpace },
		template: `
			<div class="field">
				<label for="founded">Founded <InfoButtonSpace /></label>
				<div class="control">
					<InfoButton field-label="Founded" text="The year it began" />
					<input id="founded">
				</div>
			</div>
		`,
	};

	afterEach( () => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	} );

	function mountHost( template: string, setup: () => Record<string, unknown> = () => ( {} ) ): VueWrapper {
		const wrapper = mount( defineComponent( {
			components: { InfoButton, InfoButtonSpace, KeepAlive, FieldOfFounded },
			setup,
			template,
		} ), { attachTo: document.body, global: { mocks: { $i18n: createI18nMock() } } } );

		onTestFinished( () => wrapper.unmount() );

		return wrapper;
	}

	function mountField(): VueWrapper {
		return mountHost( '<FieldOfFounded />' );
	}

	function button( wrapper: VueWrapper ): DOMWrapper<HTMLButtonElement> {
		return wrapper.find<HTMLButtonElement>( 'button' );
	}

	function tooltip( wrapper: VueWrapper ): DOMWrapper<HTMLElement> {
		return wrapper.find<HTMLElement>( '.ext-neowiki-info-button__tooltip' );
	}

	function shownText( wrapper: VueWrapper ): string | null {
		return tooltip( wrapper ).exists() ? tooltip( wrapper ).text() : null;
	}

	async function point( target: { element: Element }, type: 'pointerenter' | 'pointerleave', pointerType = 'mouse' ): Promise<void> {
		target.element.dispatchEvent( new PointerEvent( type, { pointerType } ) );
		await nextTick();
	}

	async function hover( wrapper: VueWrapper ): Promise<void> {
		await point( button( wrapper ), 'pointerenter' );
	}

	// As a browser does on a press: the pointer goes down there, and the focus moves there.
	async function pressOnTheInput( wrapper: VueWrapper ): Promise<void> {
		const input = wrapper.get<HTMLInputElement>( 'input' ).element;
		input.dispatchEvent( new PointerEvent( 'pointerdown', { bubbles: true } ) );
		input.focus();
		await nextTick();
	}

	it( 'is a button named after the field it sits beside', () => {
		expect( accessibleName( button( mountField() ).element ) ).toBe( 'neowiki-info-button-labelFounded' );
	} );

	it( 'takes the name its caller gives', () => {
		const wrapper = mountHost( `
			<div>
				<label>Subjects are controlled <InfoButtonSpace /></label>
				<InfoButton field-label="Subjects are controlled" name="About Controlled Subjects" text="Only some may edit them" />
			</div>
		` );

		expect( accessibleName( button( wrapper ).element ) ).toBe( 'About Controlled Subjects' );
	} );

	it( 'describes itself with its text', () => {
		const wrapper = mountField();

		expect( describedAs( wrapper, button( wrapper ) ) ).toEqual( [ 'The year it began' ] );
	} );

	it( 'shows its text nowhere until asked', () => {
		const wrapper = mountField();

		expect( shownText( wrapper ) ).toBeNull();
	} );

	it( 'shows its text while a mouse is over it', async () => {
		const wrapper = mountField();

		await hover( wrapper );

		expect( shownText( wrapper ) ).toBe( 'The year it began' );
	} );

	it( 'shows nothing when a touch passes over it', async () => {
		const wrapper = mountField();

		await point( button( wrapper ), 'pointerenter', 'touch' );

		expect( shownText( wrapper ) ).toBeNull();
	} );

	it( 'hides its text once the pointer has left', async () => {
		vi.useFakeTimers();
		const wrapper = mountField();
		await hover( wrapper );

		await point( button( wrapper ), 'pointerleave' );
		vi.runAllTimers();
		await nextTick();

		expect( shownText( wrapper ) ).toBeNull();
	} );

	it( 'keeps its text while the pointer moves from the button onto it', async () => {
		vi.useFakeTimers();
		const wrapper = mountField();
		await hover( wrapper );

		await point( button( wrapper ), 'pointerleave' );
		await point( tooltip( wrapper ), 'pointerenter' );
		vi.advanceTimersByTime( 1000 );
		await nextTick();

		expect( shownText( wrapper ) ).toBe( 'The year it began' );
	} );

	it( 'keeps its text after a click when the pointer leaves', async () => {
		vi.useFakeTimers();
		const wrapper = mountField();
		await hover( wrapper );
		await button( wrapper ).trigger( 'click' );

		await point( button( wrapper ), 'pointerleave' );
		vi.advanceTimersByTime( 1000 );
		await nextTick();

		expect( shownText( wrapper ) ).toBe( 'The year it began' );
	} );

	it( 'hides its text on a second click', async () => {
		const wrapper = mountField();
		await hover( wrapper );
		await button( wrapper ).trigger( 'click' );

		await button( wrapper ).trigger( 'click' );

		expect( shownText( wrapper ) ).toBeNull();
	} );

	it( 'shows its text on a tap, with no hover before it', async () => {
		const wrapper = mountField();
		await point( button( wrapper ), 'pointerenter', 'touch' );

		await button( wrapper ).trigger( 'click' );

		expect( shownText( wrapper ) ).toBe( 'The year it began' );
	} );

	it( 'shows its text while it has the focus', async () => {
		const wrapper = mountField();

		button( wrapper ).element.focus();
		await nextTick();

		expect( shownText( wrapper ) ).toBe( 'The year it began' );
	} );

	it( 'keeps its text while it has the focus, when a pointer passes over and away', async () => {
		vi.useFakeTimers();
		const wrapper = mountField();
		button( wrapper ).element.focus();
		await hover( wrapper );

		await point( button( wrapper ), 'pointerleave' );
		vi.advanceTimersByTime( 1000 );
		await nextTick();

		expect( shownText( wrapper ) ).toBe( 'The year it began' );
	} );

	it( 'hides its text when the focus leaves, also after a click', async () => {
		const wrapper = mountField();
		button( wrapper ).element.focus();
		await button( wrapper ).trigger( 'click' );

		wrapper.get<HTMLInputElement>( 'input' ).element.focus();
		await nextTick();

		expect( shownText( wrapper ) ).toBeNull();
	} );

	it( 'hides its text when the pointer leaves, once a text it kept was closed', async () => {
		vi.useFakeTimers();
		const wrapper = mountField();
		await button( wrapper ).trigger( 'click' );
		await pressOnTheInput( wrapper );
		await hover( wrapper );

		await point( button( wrapper ), 'pointerleave' );
		vi.runAllTimers();
		await nextTick();

		expect( shownText( wrapper ) ).toBeNull();
	} );

	it( 'hides its text when the pointer leaves, though a click left the focus in it', async () => {
		vi.useFakeTimers();
		const wrapper = mountField();
		await button( wrapper ).trigger( 'click' );
		await button( wrapper ).trigger( 'click' );
		await hover( wrapper );

		await point( button( wrapper ), 'pointerleave' );
		vi.runAllTimers();
		await nextTick();

		expect( shownText( wrapper ) ).toBeNull();
	} );

	it( 'hides its kept text when the reader presses anywhere else', async () => {
		const wrapper = mountField();
		await button( wrapper ).trigger( 'click' );

		document.body.dispatchEvent( new PointerEvent( 'pointerdown', { bubbles: true } ) );
		await nextTick();

		expect( shownText( wrapper ) ).toBeNull();
	} );

	it( 'closes its hovered text on a press on the text', async () => {
		const wrapper = mountField();
		await hover( wrapper );

		await tooltip( wrapper ).trigger( 'click' );

		expect( shownText( wrapper ) ).toBeNull();
	} );

	it( 'closes its kept text on a press on the text', async () => {
		const wrapper = mountField();
		await button( wrapper ).trigger( 'click' );

		await tooltip( wrapper ).trigger( 'click' );

		expect( shownText( wrapper ) ).toBeNull();
	} );

	it( 'hides its text on Escape, which then closes nothing around it', async () => {
		installEscapeLayers();
		const dialogKeyup = listenForDialogKeys();
		const wrapper = mountField();
		button( wrapper ).element.focus();
		await nextTick();

		await pressKey( 'Escape' );

		expect( shownText( wrapper ) ).toBeNull();
		expect( dialogKeyup ).not.toHaveBeenCalled();
	} );

	// Safari focuses no button that is clicked.
	it( 'takes the focus on a click, so that the focus leaving closes the text it keeps', async () => {
		const wrapper = mountField();
		await button( wrapper ).trigger( 'click' );

		wrapper.get<HTMLInputElement>( 'input' ).element.focus();
		await nextTick();

		expect( shownText( wrapper ) ).toBeNull();
	} );

	// As a removed Dependent Subject's fields are, for Undo to bring them back.
	it( 'shows no text when it comes back after being put aside', async () => {
		const present = ref( true );
		const wrapper = mountHost( `
			<KeepAlive>
				<FieldOfFounded v-if="present" />
			</KeepAlive>
		`, () => ( { present } ) );
		await hover( wrapper );

		present.value = false;
		await nextTick();
		present.value = true;
		await nextTick();

		expect( shownText( wrapper ) ).toBeNull();
	} );

	it( 'hides its hovered text on Escape while the focus is elsewhere, which then closes nothing around it', async () => {
		installEscapeLayers();
		const dialogKeyup = listenForDialogKeys();
		const wrapper = mountField();
		wrapper.get<HTMLInputElement>( 'input' ).element.focus();
		await hover( wrapper );

		await pressKey( 'Escape' );

		expect( shownText( wrapper ) ).toBeNull();
		expect( dialogKeyup ).not.toHaveBeenCalled();
	} );

	describe( 'placement', () => {

		type Box = { left: number; top: number; width: number; height: number };

		function stubBoxes( boxes: Record<string, Box> ): void {
			vi.spyOn( Element.prototype, 'getBoundingClientRect' ).mockImplementation( function ( this: Element ) {
				const box = Object.entries( boxes ).find( ( [ selector ] ) => this.matches( selector ) )?.[ 1 ] ??
					{ left: 0, top: 0, width: 0, height: 0 };

				return DOMRect.fromRect( { x: box.left, y: box.top, width: box.width, height: box.height } );
			} );
		}

		function place( wrapper: VueWrapper, which = 0 ): DOMWrapper<HTMLElement> {
			return wrapper.findAll<HTMLElement>( '.ext-neowiki-info-button__place' )[ which ];
		}

		it( 'centres its button on the space after the label text', async () => {
			stubBoxes( {
				'.ext-neowiki-info-button-space': { left: 120, top: 18, width: 16, height: 16 },
				'.ext-neowiki-info-button': { left: 40, top: 48, width: 0, height: 0 },
				'.ext-neowiki-info-button__button': { left: 0, top: 0, width: 24, height: 24 },
			} );

			const wrapper = mountField();
			await nextTick();

			expect( place( wrapper ).element.style.left ).toBe( '76px' );
			expect( place( wrapper ).element.style.top ).toBe( '-34px' );
		} );

		it( 'takes the space of its own field rather than one of a field inside it', async () => {
			stubBoxes( {
				'.outer > label .ext-neowiki-info-button-space': { left: 100, top: 0, width: 0, height: 0 },
				'.inner .ext-neowiki-info-button-space': { left: 300, top: 0, width: 0, height: 0 },
			} );

			const wrapper = mountHost( `
				<fieldset class="outer">
					<label>Offices <InfoButtonSpace /></label>
					<InfoButton field-label="Offices" text="Where the company works" />
					<div class="inner">
						<label>City <InfoButtonSpace /></label>
						<InfoButton field-label="City" text="The city it is in" />
					</div>
				</fieldset>
			` );
			await nextTick();

			expect( place( wrapper, 0 ).element.style.left ).toBe( '100px' );
			expect( place( wrapper, 1 ).element.style.left ).toBe( '300px' );
		} );

		it( 'follows the space when the label text changes', async () => {
			const boxes = { '.ext-neowiki-info-button-space': { left: 120, top: 0, width: 0, height: 0 } };
			stubBoxes( boxes );
			const label = ref( 'Founded' );
			const wrapper = mountHost( `
				<div>
					<label>{{ label }} <InfoButtonSpace /></label>
					<div>
						<InfoButton :field-label="label" text="The year it began" />
					</div>
				</div>
			`, () => ( { label } ) );
			await nextTick();

			boxes[ '.ext-neowiki-info-button-space' ].left = 300;
			label.value = 'Year the company was founded';
			await nextTick();

			expect( place( wrapper ).element.style.left ).toBe( '300px' );
		} );

		// How far the text moves sideways when shown, for a field and a text where these boxes put them.
		async function textShiftWithin( field: Box, text: Box ): Promise<string> {
			stubBoxes( { '.field': field, '.ext-neowiki-info-button__tooltip': text } );
			const wrapper = mountField();

			await hover( wrapper );
			await nextTick();

			return tooltip( wrapper ).element.style.transform;
		}

		it( 'keeps its text inside its field', async () => {
			expect( await textShiftWithin(
				{ left: 0, top: 0, width: 400, height: 80 },
				{ left: 300, top: 30, width: 256, height: 40 },
			) ).toBe( 'translateX(-156px)' );
		} );

		it( 'keeps its text inside its field when it would start before the field', async () => {
			expect( await textShiftWithin(
				{ left: 0, top: 0, width: 400, height: 80 },
				{ left: -100, top: 30, width: 200, height: 40 },
			) ).toBe( 'translateX(100px)' );
		} );

		it( 'ends its text with the field when the text is wider than the field and starts before it', async () => {
			expect( await textShiftWithin(
				{ left: 0, top: 0, width: 200, height: 80 },
				{ left: -100, top: 30, width: 256, height: 40 },
			) ).toBe( 'translateX(44px)' );
		} );

		it( 'starts its text with the field when the text is wider than the field', async () => {
			expect( await textShiftWithin(
				{ left: 0, top: 0, width: 200, height: 80 },
				{ left: 50, top: 30, width: 256, height: 40 },
			) ).toBe( 'translateX(-50px)' );
		} );

	} );

} );
