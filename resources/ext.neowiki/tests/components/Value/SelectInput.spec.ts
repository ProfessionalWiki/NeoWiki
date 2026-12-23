import { flushPromises, VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CdxField, CdxMultiselectLookup, CdxSelect } from '@wikimedia/codex';
import SelectInput from '@/components/Value/SelectInput.vue';
import { newSelectProperty, SelectProperty } from '@/domain/propertyTypes/Select';
import { newStringValue } from '@/domain/Value.ts';
import { ValueInputProps } from '@/components/Value/ValueInputContract.ts';
import { createTestWrapper, offeredInfo, fieldDescription } from '../../VueTestHelpers.ts';

describe( 'SelectInput', () => {
	beforeEach( () => {
		vi.stubGlobal( 'mw', {
			message: vi.fn( ( str: string ) => ( {
				text: () => str,
				parse: () => str,
			} ) ),
		} );
	} );

	function newWrapper( props: Partial<ValueInputProps<SelectProperty>> = {} ): VueWrapper {
		return createTestWrapper( SelectInput, {
			modelValue: undefined,
			label: 'Status',
			property: newSelectProperty( {
				name: 'Status',
				required: true,
				options: [ { id: 'open', label: 'Open' }, { id: 'closed', label: 'Closed' } ],
			} ),
			...props,
		} );
	}

	// The Schema editor's initial value field lists the options while one waits for its label, and a
	// menu shows an item without a label by its id.
	describe( 'an option without a label', () => {
		const options = [ { id: 'open', label: 'Open' }, { id: 'o2', label: ' ' }, { id: 'closed', label: 'Closed' } ];

		it( 'is not offered by the single select', () => {
			const wrapper = newWrapper( { property: newSelectProperty( { name: 'Status', required: true, options } ) } );

			expect( wrapper.findComponent( CdxSelect ).props( 'menuItems' ) ).toEqual( [
				{ value: 'open', label: 'Open' },
				{ value: 'closed', label: 'Closed' },
			] );
		} );

		it( 'is not offered by the multi-select', async () => {
			const wrapper = newWrapper( { property: newSelectProperty( { name: 'Status', options, multiple: true } ) } );

			await wrapper.findComponent( CdxMultiselectLookup ).vm.$emit( 'input', '' );

			expect( wrapper.findComponent( CdxMultiselectLookup ).props( 'menuItems' ) ).toEqual( [
				{ value: 'open', label: 'Open' },
				{ value: 'closed', label: 'Closed' },
			] );
		} );
	} );

	describe( 'emptying a single select', () => {
		function wrapperHoldingOpen( required: boolean ): VueWrapper {
			return newWrapper( {
				modelValue: newStringValue( 'open' ),
				property: newSelectProperty( {
					name: 'Status',
					required,
					options: [ { id: 'open', label: 'Open' }, { id: 'closed', label: 'Closed' } ],
				} ),
			} );
		}

		function offeredLabels( wrapper: VueWrapper ): string[] {
			return wrapper.findAll( '[role="option"]' ).map( ( option ) => option.text() );
		}

		it( 'is offered first where the property is optional', () => {
			expect( offeredLabels( wrapperHoldingOpen( false ) ) ).toEqual( [ 'neowiki-select-not-set', 'Open', 'Closed' ] );
		} );

		it( 'is not offered where the property is required', () => {
			expect( offeredLabels( wrapperHoldingOpen( true ) ) ).toEqual( [ 'Open', 'Closed' ] );
		} );

		it( 'leaves the field without a value, showing its placeholder', async () => {
			const wrapper = wrapperHoldingOpen( false );

			await wrapper.findAll( '[role="option"]' )[ 0 ].trigger( 'click' );

			expect( ( wrapper.vm as any ).getCurrentValue() ).toBeUndefined();
			expect( wrapper.emitted( 'update:modelValue' ) ).toEqual( [ [ undefined ] ] );
			expect( wrapper.find( '[role="combobox"]' ).text() ).toBe( 'neowiki-select-placeholder' );
		} );
	} );

	// The Schema editor's initial value field stays open while an option is renamed there.
	it( 'shows the current label of a chosen option', async () => {
		const property = newSelectProperty( {
			name: 'Status',
			multiple: true,
			options: [ { id: 'open', label: 'Open' }, { id: 'closed', label: 'Closed' }, { id: 'archived', label: 'Archived' } ],
		} );
		const wrapper = newWrapper( { property, modelValue: newStringValue( 'closed' ) } );

		await wrapper.setProps( {
			property: { ...property, options: [ property.options[ 0 ], { id: 'closed', label: 'Shut' }, property.options[ 2 ] ] },
		} );

		expect( wrapper.findComponent( CdxMultiselectLookup ).props( 'inputChips' ) ).toEqual( [ { value: 'closed', label: 'Shut' } ] );
	} );

	it( 'does not flag an empty required select before the user has chosen', () => {
		const wrapper = newWrapper();

		expect( wrapper.findComponent( CdxField ).props( 'status' ) ).toBe( 'default' );
		expect( wrapper.findComponent( CdxField ).props( 'messages' ) ).toEqual( {} );
	} );

	it( 'still surfaces a server-sourced violation on the select', () => {
		const wrapper = newWrapper( {
			serverViolations: [
				{ propertyName: 'Status', code: 'required', args: [], severity: 'error', valuePartIndex: null },
			],
		} );

		expect( wrapper.findComponent( CdxField ).props( 'status' ) ).toBe( 'error' );
		expect( wrapper.findComponent( CdxField ).props( 'messages' ) ).toHaveProperty( 'error', 'neowiki-field-required' );
	} );

	it( 'shows a warning violation with the warning status', () => {
		const wrapper = newWrapper( {
			serverViolations: [
				{ propertyName: 'Status', code: 'invalid-option', args: [ 'bogus' ], severity: 'warning', valuePartIndex: 0 },
			],
		} );

		expect( wrapper.findComponent( CdxField ).props( 'status' ) ).toBe( 'warning' );
		expect( wrapper.findComponent( CdxField ).props( 'messages' ) ).toHaveProperty( 'warning', 'neowiki-field-invalid-option' );
	} );

	describe( 'clearing server violations', () => {
		it( 'clears a part-indexed violation using its own index', async () => {
			const wrapper = newWrapper( {
				serverViolations: [
					{ propertyName: 'Status', code: 'invalid-option', args: [ 'bogus' ], severity: 'error', valuePartIndex: 0 },
				],
			} );

			wrapper.findComponent( CdxSelect ).vm.$emit( 'update:selected', 'open' );
			await wrapper.vm.$nextTick();

			// SelectType emits invalid-option per part, and the parent drops violations by exact
			// valuePartIndex match, so a null here would never clear an indexed one.
			expect( wrapper.emitted( 'clear-server-violation' ) ).toEqual( [
				[ { propertyName: 'Status', valuePartIndex: 0 } ],
			] );
		} );

		it( 'does not emit when the property has no violation', async () => {
			const wrapper = newWrapper( {
				serverViolations: [
					{ propertyName: 'Other', code: 'required', args: [], severity: 'error', valuePartIndex: null },
				],
			} );

			wrapper.findComponent( CdxSelect ).vm.$emit( 'update:selected', 'open' );
			await wrapper.vm.$nextTick();

			expect( wrapper.emitted( 'clear-server-violation' ) ).toBeUndefined();
		} );

		it( 'clears a field-level (null-index) violation on the property', async () => {
			const wrapper = newWrapper( {
				serverViolations: [
					{ propertyName: 'Status', code: 'required', args: [], severity: 'error', valuePartIndex: null },
				],
			} );

			wrapper.findComponent( CdxSelect ).vm.$emit( 'update:selected', 'open' );
			await wrapper.vm.$nextTick();

			// A required violation carries valuePartIndex: null; the parent drops by exact match,
			// so the clear must carry null too or the stale error outlives the user's fix.
			expect( wrapper.emitted( 'clear-server-violation' ) ).toEqual( [
				[ { propertyName: 'Status', valuePartIndex: null } ],
			] );
		} );

		it( 'clears every violation on a multi-select via the chips path, each by its own index', async () => {
			const wrapper = newWrapper( {
				property: newSelectProperty( {
					name: 'Status',
					multiple: true,
					options: [
						{ id: 'open', label: 'Open' },
						{ id: 'closed', label: 'Closed' },
						{ id: 'archived', label: 'Archived' },
					],
				} ),
				serverViolations: [
					{ propertyName: 'Status', code: 'invalid-option', args: [ 'a' ], severity: 'error', valuePartIndex: 0 },
					{ propertyName: 'Status', code: 'invalid-option', args: [ 'b' ], severity: 'error', valuePartIndex: 2 },
				],
			} );

			wrapper.findComponent( CdxMultiselectLookup ).vm.$emit(
				'update:input-chips', [ { value: 'open', label: 'Open' } ],
			);
			await flushPromises();

			// The multi path clears through the chips watcher (nextTick + emitPending guard).
			// Gapped indices 0 and 2: a positional counter would emit 0 and 1, stranding index 2.
			// v-model:input-chips is two-way and may echo, so assert presence rather than exact order.
			const cleared = wrapper.emitted( 'clear-server-violation' );
			expect( cleared ).toContainEqual( [ { propertyName: 'Status', valuePartIndex: 0 } ] );
			expect( cleared ).toContainEqual( [ { propertyName: 'Status', valuePartIndex: 2 } ] );
		} );
	} );

	it( 'offers the property\'s description behind an info button named after the field', () => {
		const wrapper = newWrapper( { label: 'Status', property: newSelectProperty( { name: 'status', options: [ { id: 'open', label: 'Open' } ], description: 'Whether it trades' } ) } );

		expect( offeredInfo( wrapper ) ).toEqual( [ { name: 'neowiki-info-button-labelStatus', text: 'Whether it trades' } ] );
	} );

	it( 'gives its field the property\'s description too, for screen readers', () => {
		const wrapper = newWrapper( { label: 'Status', property: newSelectProperty( { name: 'status', options: [ { id: 'open', label: 'Open' } ], description: 'Whether it trades' } ) } );

		expect( fieldDescription( wrapper ) ).toContain( 'Whether it trades' );
	} );

	it( 'offers no info button for a property without a description', () => {
		const wrapper = newWrapper( { property: newSelectProperty( { name: 'status', options: [ { id: 'open', label: 'Open' } ] } ) } );

		expect( offeredInfo( wrapper ) ).toEqual( [] );
	} );

} );
