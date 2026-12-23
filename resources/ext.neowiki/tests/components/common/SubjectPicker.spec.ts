import { mount, VueWrapper, flushPromises } from '@vue/test-utils';
import { defineComponent, nextTick, shallowRef, type Ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import SubjectPicker from '@/components/common/SubjectPicker.vue';
import { createPinia, setActivePinia } from 'pinia';
import { useSubjectStore } from '@/stores/SubjectStore.ts';
import { CdxLookup, CdxMessage } from '@wikimedia/codex';
import type { MenuItemData } from '@wikimedia/codex';
import { createI18nMock, setupMwMock } from '../../VueTestHelpers.ts';
import { newSchema, newSubject } from '@/TestHelpers.ts';
import { Subject } from '@/domain/Subject.ts';
import { Service } from '@/NeoWikiServices.ts';
import type { SubjectLabelResult, SubjectLabelSearch } from '@/domain/SubjectLabelSearch.ts';
import { SubjectCreationKey, type SubjectCreation } from '@/components/common/SubjectCreation.ts';
import type { SubjectPermissionHints } from '@/application/SubjectPermissionHints.ts';
import { InMemorySchemaLookup } from '@/application/SchemaLookup.ts';
import type { Schema } from '@/domain/Schema.ts';
import { DependentSubjectEditingKey, type DependentSubjectEditing } from '@/components/SubjectEditor/DependentSubjectEditing.ts';

const $i18n = createI18nMock();

const CdxLookupWithVModel = defineComponent( {
	// The no-results slot is rendered inside a marker element so a test can tell an empty slot
	// from an absent one, which is what distinguishes Codex's message from the picker's own item.
	template: '<div><span class="no-results-slot"><slot name="no-results" /></span></div>',
	props: {
		selected: { type: String, default: null },
		inputValue: { type: [ String, Number ], default: '' },
		menuItems: { type: Array, default: () => [] },
		startIcon: { type: [ String, Object ], default: undefined },
		placeholder: { type: String, default: '' },
		status: { type: String, default: 'default' },
		ariaLabel: { type: String, default: undefined },
	},
	emits: [ 'update:selected', 'update:input-value', 'input', 'blur' ],
} );

function silence(): void {
	return undefined;
}

describe( 'SubjectPicker', () => {
	let pinia: ReturnType<typeof createPinia>;
	let subjectStore: any;
	let mockSubjectLabelSearch: SubjectLabelSearch;
	let schemaLookup: InMemorySchemaLookup;
	let mayEditControlledSubjects: boolean;

	function permissionHints(): Partial<SubjectPermissionHints> {
		return { canEditControlledSubjects: async () => mayEditControlledSubjects };
	}

	function createWrapper( props: Partial<InstanceType<typeof SubjectPicker>['$props']> = {} ): VueWrapper {
		return mount( SubjectPicker, {
			props: {
				selected: null,
				targetSchemas: [ 'Product' ],
				...props,
			},
			global: {
				mocks: { $i18n },
				plugins: [ pinia ],
				provide: {
					[ Service.SubjectLabelSearch ]: mockSubjectLabelSearch,
					[ Service.SchemaRepository ]: schemaLookup,
					[ Service.SubjectPermissionHints ]: permissionHints(),
				},
				stubs: { CdxLookup: true },
			},
		} );
	}

	// The creation capability reaches the picker the way its host supplies it: through provide,
	// absent for a host that cannot carry a Subject the wiki does not hold yet.
	function createWrapperWithVModel(
		props: Partial<InstanceType<typeof SubjectPicker>['$props']> = {},
		subjectCreation: SubjectCreation | undefined = undefined,
	): VueWrapper {
		return mount( SubjectPicker, {
			props: {
				selected: null,
				targetSchemas: [ 'Product' ],
				...props,
			},
			global: {
				mocks: { $i18n },
				plugins: [ pinia ],
				provide: {
					[ Service.SubjectLabelSearch ]: mockSubjectLabelSearch,
					[ Service.SchemaRepository ]: schemaLookup,
					[ Service.SubjectPermissionHints ]: permissionHints(),
					...( subjectCreation === undefined ? {} : { [ SubjectCreationKey as symbol ]: subjectCreation } ),
				},
				stubs: { CdxLookup: CdxLookupWithVModel },
			},
		} );
	}

	function labellessSubject( id: string, displayName: string, schemaName: string ): Subject {
		return newSubject( { id, label: null, displayName, schemaName } );
	}

	function wikiHolds( subject: Subject ): void {
		subjectStore.getOrFetchSubject = vi.fn().mockResolvedValue( subject );
	}

	// The page defaults to the Subject's own label, as a page titled after its Main Subject has, so
	// a test names the page only where telling namesakes apart is what it is about. That default is
	// also the shape the picker shows no page for, which is why the tests below name their own.
	function searchReturns( results: { id: string; label: string; pageTitle?: string }[] ): void {
		( mockSubjectLabelSearch.searchSubjectLabels as ReturnType<typeof vi.fn> ).mockResolvedValue(
			results.map( ( result ) => ( { ...result, pageTitle: result.pageTitle ?? result.label } ) ),
		);
	}

	function neverAnswersFor( schemaName: string ): Mock {
		return vi.spyOn( schemaLookup, 'findSchema' ).mockImplementation( ( name ) =>
			name === schemaName ? new Promise( silence ) : Promise.resolve( newSchema( { title: name } ) ) );
	}

	function menuItemsOf( wrapper: VueWrapper ): MenuItemData[] {
		return wrapper.findComponent( CdxLookupWithVModel ).props( 'menuItems' ) as MenuItemData[];
	}

	function menuLabelsOf( wrapper: VueWrapper ): string[] {
		return menuItemsOf( wrapper ).map( ( item ) => String( item.label ) );
	}

	// Only the field's value: the picker ignores CdxLookup's `input` event, which Codex also emits for
	// text it writes itself. Typing waits for the name the picker writes into the field on mount, as
	// anyone typing in the browser does.
	async function type( wrapper: VueWrapper, text: string ): Promise<void> {
		await flushPromises();
		wrapper.findComponent( CdxLookup ).vm.$emit( 'update:input-value', text );
		await flushPromises();
	}

	beforeEach( () => {
		setupMwMock();
		pinia = createPinia();
		setActivePinia( pinia );

		subjectStore = useSubjectStore();
		subjectStore.getOrFetchSubject = vi.fn().mockRejectedValue( new Error( 'not found' ) );

		mockSubjectLabelSearch = {
			searchSubjectLabels: vi.fn().mockResolvedValue( [] ),
		};
		mayEditControlledSubjects = false;
		schemaLookup = new InMemorySchemaLookup( [] );
	} );

	it( 'searches the Subjects of every target Schema', async () => {
		const wrapper = createWrapper( { targetSchemas: [ 'Company', 'Person' ] } );

		await type( wrapper, 'acme' );

		expect( mockSubjectLabelSearch.searchSubjectLabels ).toHaveBeenCalledWith( 'acme', [ 'Company', 'Person' ] );
	} );

	// An omitted prop arrives as undefined, which is what the picker reads as "no Schema in
	// particular" — the state Special:Subject's own picker is in.
	it( 'searches every Schema when it is given no target Schema', async () => {
		const wrapper = createWrapper( { targetSchemas: undefined } );

		await type( wrapper, 'acme' );

		expect( mockSubjectLabelSearch.searchSubjectLabels ).toHaveBeenCalledWith( 'acme', undefined );
	} );

	// No Schema is a different thing from no Schema in particular: a relation whose target Schemas
	// are all another Source's leaves this wiki no Subject to search.
	it( 'searches nothing when it is given no target Schema of this wiki', async () => {
		searchReturns( [ { id: 's1demo1aaaaaaa1', label: 'ACME Inc.' } ] );

		const wrapper = createWrapper( { targetSchemas: [] } );

		await type( wrapper, 'acme' );

		expect( mockSubjectLabelSearch.searchSubjectLabels ).not.toHaveBeenCalled();
		expect( wrapper.findComponent( CdxLookup ).props( 'menuItems' ) ).toEqual( [] );
	} );

	it( 'populates menu items from search results', async () => {
		searchReturns( [
			{ id: 's1demo1aaaaaaa1', label: 'ACME Inc.' },
			{ id: 's1demo5sssssss1', label: 'Professional Wiki GmbH' },
		] );

		const wrapper = createWrapper( { targetSchemas: [ 'Company' ] } );
		const lookup = wrapper.findComponent( CdxLookup );

		await type( wrapper, 'a' );

		expect( lookup.props( 'menuItems' ) ).toEqual( [
			{ label: 'ACME Inc.', value: 's1demo1aaaaaaa1' },
			{ label: 'Professional Wiki GmbH', value: 's1demo5sssssss1' },
		] );
	} );

	describe( 'telling namesakes apart', () => {
		// Brackets no locale uses, so only an id put through core's parentheses message satisfies the
		// assertions below: hardcoded brackets would read as that message's own default.
		beforeEach( () => {
			setupMwMock( { messages: { parentheses: ( id: string ) => `<<${ id }>>` } } );
		} );

		// setupMwMock stubs a global, which vi.restoreAllMocks does not put back.
		afterEach( () => {
			vi.unstubAllGlobals();
		} );

		async function searchedItems( results: { id: string; label: string; pageTitle?: string }[] ): Promise<MenuItemData[]> {
			searchReturns( results );

			const wrapper = createWrapperWithVModel();
			await type( wrapper, 'a' );

			return menuItemsOf( wrapper );
		}

		it( 'puts the page on the second line and the bracketed id beside the label', async () => {
			const items = await searchedItems( [
				{ id: 'sEpfwJLnxyQy6vR', label: 'Appellation', pageTitle: 'Rembrandt' },
				{ id: 'sEpfwJLnuwcxvuJ', label: 'Appellation', pageTitle: 'Rembrandt' },
			] );

			expect( items ).toEqual( [
				{
					value: 'sEpfwJLnxyQy6vR',
					label: 'Appellation',
					description: 'Rembrandt',
					supportingText: '<<sEpfwJLnxyQy6vR>>',
				},
				{
					value: 'sEpfwJLnuwcxvuJ',
					label: 'Appellation',
					description: 'Rembrandt',
					supportingText: '<<sEpfwJLnuwcxvuJ>>',
				},
			] );
		} );

		it( 'shows a row nobody can confuse with its label alone', async () => {
			const items = await searchedItems( [
				{ id: 's1demo1aaaaaaa1', label: 'Vincent van Gogh', pageTitle: 'Vincent van Gogh' },
			] );

			expect( items ).toEqual( [ { value: 's1demo1aaaaaaa1', label: 'Vincent van Gogh' } ] );
		} );
	} );

	it( 'clears menu items when input is empty', async () => {
		searchReturns( [ { id: 's1demo1aaaaaaa2', label: 'Foo' } ] );

		const wrapper = createWrapper();
		const lookup = wrapper.findComponent( CdxLookup );

		await type( wrapper, 'Foo' );
		expect( lookup.props( 'menuItems' ) ).toHaveLength( 1 );

		await type( wrapper, '' );
		expect( lookup.props( 'menuItems' ) ).toEqual( [] );
	} );

	it( 'shows empty results when API returns no matches', async () => {
		const wrapper = createWrapper();
		const lookup = wrapper.findComponent( CdxLookup );

		await type( wrapper, 'zzzzz' );

		expect( lookup.props( 'menuItems' ) ).toEqual( [] );
	} );

	it( 'shows empty results when API call fails', async () => {
		( mockSubjectLabelSearch.searchSubjectLabels as ReturnType<typeof vi.fn> ).mockRejectedValue( new Error( 'Network error' ) );

		const wrapper = createWrapper();
		const lookup = wrapper.findComponent( CdxLookup );

		await type( wrapper, 'test' );

		expect( lookup.props( 'menuItems' ) ).toEqual( [] );
	} );

	it( 'emits update:selected when a subject is selected', () => {
		const wrapper = createWrapper();
		const lookup = wrapper.findComponent( CdxLookup );

		lookup.vm.$emit( 'update:selected', 's1demo1aaaaaaa2' );

		expect( wrapper.emitted( 'update:selected' ) ).toEqual( [ [ 's1demo1aaaaaaa2' ] ] );
	} );

	it( 'emits blur with false when CdxLookup blurs with no text', () => {
		const wrapper = createWrapper();
		const lookup = wrapper.findComponent( CdxLookup );

		lookup.vm.$emit( 'blur' );

		expect( wrapper.emitted( 'blur' ) ).toEqual( [ [ false ] ] );
	} );

	it( 'displays label for a pre-selected subject', async () => {
		const subject = newSubject( { id: 's1demo1aaaaaaa1', label: 'ACME Inc.', schemaName: 'Company' } );
		subjectStore.getOrFetchSubject = vi.fn().mockResolvedValue( subject );

		const wrapper = createWrapper( { selected: 's1demo1aaaaaaa1' } );
		await flushPromises();

		const lookup = wrapper.findComponent( CdxLookup );
		expect( lookup.props( 'inputValue' ) ).toBe( 'ACME Inc.' );
	} );

	it( 'displays the derived name for a pre-selected subject that has no label', async () => {
		const subject = newSubject( { id: 's1demo1aaaaaaa1', label: null, displayName: 'Acme Anvil', schemaName: 'Company' } );
		subjectStore.getOrFetchSubject = vi.fn().mockResolvedValue( subject );

		const wrapper = createWrapper( { selected: 's1demo1aaaaaaa1' } );
		await flushPromises();

		expect( wrapper.findComponent( CdxLookup ).props( 'inputValue' ) ).toBe( 'Acme Anvil' );
	} );

	it( 'falls back to raw SubjectId when subject lookup fails', async () => {
		subjectStore.getOrFetchSubject = vi.fn().mockRejectedValue( new Error( 'not found' ) );

		const wrapper = createWrapper( { selected: 'sABCDEFGHJKLMNP' } );
		await flushPromises();

		const lookup = wrapper.findComponent( CdxLookup );
		expect( lookup.props( 'inputValue' ) ).toBe( 'sABCDEFGHJKLMNP' );
	} );

	it( 'discards stale search results when a newer request completes first', async () => {
		let resolveFirst: ( value: SubjectLabelResult[] ) => void;
		const firstCallPromise = new Promise<SubjectLabelResult[]>( ( resolve ) => {
			resolveFirst = resolve;
		} );

		( mockSubjectLabelSearch.searchSubjectLabels as ReturnType<typeof vi.fn> )
			.mockReturnValueOnce( firstCallPromise )
			.mockResolvedValueOnce( [
				{ id: 's1demo5sssssss1', label: 'Second Result', pageTitle: 'Second Result' },
			] );

		const wrapper = createWrapper( { targetSchemas: [ 'Company' ] } );
		const lookup = wrapper.findComponent( CdxLookup );

		await type( wrapper, 'first' );
		await type( wrapper, 'second' );

		expect( lookup.props( 'menuItems' ) ).toEqual( [
			{ label: 'Second Result', value: 's1demo5sssssss1' },
		] );

		resolveFirst!( [ { id: 's1demo1aaaaaaa1', label: 'Stale Result', pageTitle: 'Stale Result' } ] );
		await flushPromises();

		expect( lookup.props( 'menuItems' ) ).toEqual( [
			{ label: 'Second Result', value: 's1demo5sssssss1' },
		] );
	} );

	it( 'does not propagate a null selection reported by Codex', async () => {
		subjectStore.getOrFetchSubject = vi.fn().mockResolvedValue(
			newSubject( { id: 's1demo1aaaaaaa1', label: 'ACME Inc.', schemaName: 'Company' } ),
		);

		const wrapper = createWrapperWithVModel( { selected: 's1demo1aaaaaaa1' } );
		await flushPromises();

		const lookup = wrapper.findComponent( CdxLookupWithVModel );
		lookup.vm.$emit( 'update:input-value', 'ACME In' );
		lookup.vm.$emit( 'update:selected', null );
		await flushPromises();

		expect( wrapper.emitted( 'update:selected' ) ).toBeUndefined();
	} );

	it( 'shows error message on blur with text but no selection', async () => {
		const wrapper = createWrapperWithVModel();
		await flushPromises();
		const lookup = wrapper.findComponent( CdxLookupWithVModel );

		lookup.vm.$emit( 'update:input-value', 'some text' );
		await flushPromises();

		lookup.vm.$emit( 'blur' );
		await wrapper.vm.$nextTick();

		expect( wrapper.findComponent( CdxMessage ).exists() ).toBe( true );
	} );

	it( 'emits blur with true when text is present but no selection', async () => {
		const wrapper = createWrapperWithVModel();
		await flushPromises();
		const lookup = wrapper.findComponent( CdxLookupWithVModel );

		lookup.vm.$emit( 'update:input-value', 'unmatched' );
		await flushPromises();

		lookup.vm.$emit( 'blur' );

		expect( wrapper.emitted( 'blur' ) ).toEqual( [ [ true ] ] );
	} );

	it( 'clears error when subject is selected', async () => {
		const wrapper = createWrapperWithVModel();
		await flushPromises();
		const lookup = wrapper.findComponent( CdxLookupWithVModel );

		lookup.vm.$emit( 'update:input-value', 'some text' );
		await flushPromises();
		lookup.vm.$emit( 'blur' );
		await wrapper.vm.$nextTick();

		expect( wrapper.findComponent( CdxMessage ).exists() ).toBe( true );

		lookup.vm.$emit( 'update:selected', 's1demo1aaaaaaa1' );
		await wrapper.vm.$nextTick();

		expect( wrapper.findComponent( CdxMessage ).exists() ).toBe( false );
	} );

	it( 'clears error when user types again', async () => {
		const wrapper = createWrapperWithVModel();
		await flushPromises();
		const lookup = wrapper.findComponent( CdxLookupWithVModel );

		lookup.vm.$emit( 'update:input-value', 'some text' );
		await flushPromises();
		lookup.vm.$emit( 'blur' );
		await wrapper.vm.$nextTick();

		expect( wrapper.findComponent( CdxMessage ).exists() ).toBe( true );

		lookup.vm.$emit( 'update:input-value', 'new text' );
		await wrapper.vm.$nextTick();

		expect( wrapper.findComponent( CdxMessage ).exists() ).toBe( false );
	} );

	it( 'sets status to error when there is unmatched text', async () => {
		const wrapper = createWrapperWithVModel();
		await flushPromises();
		const lookup = wrapper.findComponent( CdxLookupWithVModel );

		lookup.vm.$emit( 'update:input-value', 'some text' );
		await flushPromises();
		lookup.vm.$emit( 'blur' );
		await wrapper.vm.$nextTick();

		expect( lookup.props( 'status' ) ).toBe( 'error' );
	} );

	it( 'does not show error when input is cleared and blurred', async () => {
		const wrapper = createWrapperWithVModel();
		await flushPromises();
		const lookup = wrapper.findComponent( CdxLookupWithVModel );

		lookup.vm.$emit( 'update:input-value', 'some text' );
		await flushPromises();
		lookup.vm.$emit( 'blur' );
		await wrapper.vm.$nextTick();

		expect( wrapper.findComponent( CdxMessage ).exists() ).toBe( true );

		await type( wrapper, '' );
		lookup.vm.$emit( 'blur' );
		await wrapper.vm.$nextTick();

		expect( wrapper.findComponent( CdxMessage ).exists() ).toBe( false );
		expect( lookup.props( 'status' ) ).toBe( 'default' );
	} );

	it( 'exposes focus method', () => {
		const CdxLookupStub = {
			template: '<div><input /></div>',
		};

		const wrapper = mount( SubjectPicker, {
			props: {
				selected: null,
				targetSchemas: [ 'Product' ],
			},
			global: {
				mocks: { $i18n },
				plugins: [ pinia ],
				provide: {
					[ Service.SubjectLabelSearch ]: mockSubjectLabelSearch,
					[ Service.SchemaRepository ]: schemaLookup,
				},
				stubs: { CdxLookup: CdxLookupStub },
			},
		} );

		const input = wrapper.find( 'input' );
		const focusSpy = vi.spyOn( input.element, 'focus' );

		( wrapper.vm as any ).focus();

		expect( focusSpy ).toHaveBeenCalled();
	} );

	// Whatever the suffix offers acts on the target, so it is handed the target's own name to say
	// so with. The field's text is not that name: it is the user's from their first keystroke.
	describe( 'the target\'s name, for the suffix', () => {
		// What Codex really does to a filled lookup on the first keystroke that matches neither the
		// selected item's label nor its value: it drops its own selection. The plain `type` helper
		// above omits that, so a suffix gated on it would look reachable here and vanish in a browser.
		async function typeOver( wrapper: VueWrapper, text: string ): Promise<void> {
			const lookup = wrapper.findComponent( CdxLookupWithVModel );
			lookup.vm.$emit( 'update:input-value', text );
			lookup.vm.$emit( 'update:selected', null );
			await flushPromises();
		}

		function mountWithSelectedProbe( selected: string ): VueWrapper {
			return mount( SubjectPicker, {
				props: { selected, targetSchemas: [ 'Company' ] },
				global: {
					plugins: [ pinia ],
					provide: { [ Service.SubjectLabelSearch ]: mockSubjectLabelSearch, [ Service.SchemaRepository ]: schemaLookup },
					mocks: { $i18n },
					stubs: { CdxLookup: CdxLookupWithVModel },
				},
				slots: {
					suffix: '<template #suffix="{ shownTarget }"><span class="probe">{{ shownTarget }}</span></template>',
				},
			} );
		}

		// The name is fetched, so the first render has an empty field.
		it( 'shows no target until the name has landed in the field', async () => {
			wikiHolds( labellessSubject( 's1demo1aaaaaaa1', 'ACME Inc.', 'Company' ) );
			const wrapper = mountWithSelectedProbe( 's1demo1aaaaaaa1' );

			expect( wrapper.find( '.probe' ).text() ).toBe( '' );

			await flushPromises();

			expect( wrapper.find( '.probe' ).text() ).toBe( 's1demo1aaaaaaa1' );
		} );

		// Whitespace is text the user typed, yet trims away to nothing.
		it( 'shows no target while the field holds only whitespace', async () => {
			wikiHolds( labellessSubject( 's1demo1aaaaaaa1', 'ACME Inc.', 'Company' ) );
			const wrapper = mountWithSelectedProbe( 's1demo1aaaaaaa1' );
			await flushPromises();

			await typeOver( wrapper, ' ' );

			expect( wrapper.find( '.probe' ).text() ).toBe( '' );
		} );

		// A label an import left padded is still the name the field is showing.
		it( 'shows the target whose stored name carries surrounding whitespace', async () => {
			wikiHolds( labellessSubject( 's1demo1aaaaaaa1', ' ACME Inc. ', 'Company' ) );
			const wrapper = mountWithSelectedProbe( 's1demo1aaaaaaa1' );

			await flushPromises();

			expect( wrapper.find( '.probe' ).text() ).toBe( 's1demo1aaaaaaa1' );
		} );

		// What makes rejecting Codex's own selection a real distinction rather than a claim: it drops
		// that selection on text it cannot match, while the field still shows the target's name.
		it( 'keeps showing the target when Codex drops its selection alone', async () => {
			wikiHolds( labellessSubject( 's1demo1aaaaaaa1', 'ACME Inc.', 'Company' ) );
			const wrapper = mountWithSelectedProbe( 's1demo1aaaaaaa1' );
			await flushPromises();

			wrapper.findComponent( CdxLookupWithVModel ).vm.$emit( 'update:selected', null );
			await flushPromises();

			expect( wrapper.find( '.probe' ).text() ).toBe( 's1demo1aaaaaaa1' );
		} );

		// The field goes on showing the old target's name until the fetch for the new one lands.
		it( 'shows no target while a newly set one is still being named', async () => {
			wikiHolds( labellessSubject( 's1demo1aaaaaaa1', 'ACME Inc.', 'Company' ) );
			const wrapper = mountWithSelectedProbe( 's1demo1aaaaaaa1' );
			await flushPromises();
			subjectStore.getOrFetchSubject = vi.fn( () => new Promise<never>( () => {
				// The fetch for the new target never lands.
			} ) );

			await wrapper.setProps( { selected: 's1demo5sssssss1' } );

			expect( wrapper.find( '.probe' ).text() ).toBe( '' );
		} );

		it( 'shows the stored target while the field is displaying it', async () => {
			wikiHolds( labellessSubject( 's1demo1aaaaaaa1', 'ACME Inc.', 'Company' ) );
			const wrapper = mountWithSelectedProbe( 's1demo1aaaaaaa1' );
			await flushPromises();

			expect( wrapper.find( '.probe' ).text() ).toBe( 's1demo1aaaaaaa1' );
		} );

		// The relation still points where it did; what the field shows is what the suffix follows.
		it( 'shows no target while the user types over the field', async () => {
			wikiHolds( labellessSubject( 's1demo1aaaaaaa1', 'ACME Inc.', 'Company' ) );
			const wrapper = mountWithSelectedProbe( 's1demo1aaaaaaa1' );
			await flushPromises();

			await typeOver( wrapper, 'Acme Eur' );

			expect( wrapper.find( '.probe' ).text() ).toBe( '' );
		} );

		function mountWithNameProbe( selected: string ): VueWrapper {
			return mount( SubjectPicker, {
				props: { selected, targetSchemas: [ 'Company' ] },
				global: {
					plugins: [ pinia ],
					provide: { [ Service.SubjectLabelSearch ]: mockSubjectLabelSearch, [ Service.SchemaRepository ]: schemaLookup },
					mocks: { $i18n },
					stubs: { CdxLookup: CdxLookupWithVModel },
				},
				slots: {
					suffix: '<template #suffix="{ targetName }"><span class="probe">{{ targetName }}</span></template>',
				},
			} );
		}

		it( 'hands the suffix the name of the selected subject', async () => {
			wikiHolds( labellessSubject( 's1demo1aaaaaaa1', 'ACME Inc.', 'Company' ) );

			const wrapper = mountWithNameProbe( 's1demo1aaaaaaa1' );
			await flushPromises();

			expect( wrapper.find( '.probe' ).text() ).toBe( 'ACME Inc.' );
		} );

		// The name is what the suffix's control says it acts on, and the control acts on whatever
		// `selected` now holds. A fetch for the new target can take as long as the network does, so
		// the old name must go the moment the selection does, not when its replacement lands.
		it( 'stops naming the previous target as soon as the selection changes', async () => {
			wikiHolds( labellessSubject( 's1demo1aaaaaaa1', 'ACME Inc.', 'Company' ) );
			const wrapper = mountWithNameProbe( 's1demo1aaaaaaa1' );
			await flushPromises();
			subjectStore.getOrFetchSubject = vi.fn( () => new Promise<never>( () => {
				// The fetch for the new target never lands.
			} ) );

			await wrapper.setProps( { selected: 's1demo5sssssss1' } );

			expect( wrapper.find( '.probe' ).text() ).not.toBe( 'ACME Inc.' );
		} );

		// The pick is recorded here before the parent answers with a new `selected`, so the name has
		// to be settled here too: until the answer lands the suffix would otherwise still be
		// naming the target this pick replaced.
		it( 'names the newly picked target without waiting for the parent', async () => {
			wikiHolds( labellessSubject( 's1demo1aaaaaaa1', 'ACME Inc.', 'Company' ) );
			const wrapper = mountWithNameProbe( 's1demo1aaaaaaa1' );
			await flushPromises();
			searchReturns( [ { id: 's1demo5sssssss1', label: 'Beta Corp' } ] );
			await type( wrapper, 'Beta' );

			wrapper.findComponent( CdxLookupWithVModel ).vm.$emit( 'update:selected', 's1demo5sssssss1' );
			await nextTick();

			expect( wrapper.find( '.probe' ).text() ).toBe( 'Beta Corp' );
		} );

		it( 'keeps that name while the user types over the field', async () => {
			wikiHolds( labellessSubject( 's1demo1aaaaaaa1', 'ACME Inc.', 'Company' ) );
			const wrapper = mountWithNameProbe( 's1demo1aaaaaaa1' );
			await flushPromises();

			await typeOver( wrapper, 'Acme Eur' );

			expect( wrapper.find( '.probe' ).text() ).toBe( 'ACME Inc.' );
		} );
	} );

	describe( 'finding the target by its id', () => {
		const TARGET_ID = 's1demo1aaaaaaa1';
		const OTHER_ID = 's1demo5sssssss1';

		it( 'offers the Subject an entered id names, under its display name', async () => {
			wikiHolds( labellessSubject( TARGET_ID, 'ACME Inc.', 'Company' ) );
			const wrapper = createWrapperWithVModel( { targetSchemas: [ 'Company' ] } );

			await type( wrapper, TARGET_ID );

			expect( menuItemsOf( wrapper ) ).toEqual( [ { label: 'ACME Inc.', value: TARGET_ID } ] );
		} );

		it( 'searches no labels once an id has named a usable Subject', async () => {
			wikiHolds( labellessSubject( TARGET_ID, 'ACME Inc.', 'Company' ) );
			const wrapper = createWrapperWithVModel( { targetSchemas: [ 'Company' ] } );

			await type( wrapper, TARGET_ID );

			expect( mockSubjectLabelSearch.searchSubjectLabels ).not.toHaveBeenCalled();
		} );

		// An id is fifteen base58 characters, which is also the shape of an ordinary word: typing
		// one must still search labels, or a Subject named after such a word becomes unfindable.
		it( 'searches labels for an id-shaped word that names no Subject', async () => {
			searchReturns( [ { id: TARGET_ID, label: 'Straightforward Solutions' } ] );
			const wrapper = createWrapperWithVModel( { targetSchemas: [ 'Company' ] } );

			await type( wrapper, 'straightforward' );

			expect( menuItemsOf( wrapper ) ).toEqual( [
				{ label: 'Straightforward Solutions', value: TARGET_ID },
			] );
		} );

		it( 'searches labels for an id naming a Subject of another Schema', async () => {
			wikiHolds( labellessSubject( TARGET_ID, 'Ada Lovelace', 'Person' ) );
			searchReturns( [ { id: OTHER_ID, label: 'Acme Anvils' } ] );
			const wrapper = createWrapperWithVModel( { targetSchemas: [ 'Company' ] } );

			await type( wrapper, TARGET_ID );

			expect( menuItemsOf( wrapper ) ).toEqual( [ { label: 'Acme Anvils', value: OTHER_ID } ] );
		} );

		it( 'offers the Subject an entered id names when it follows any of the target Schemas', async () => {
			wikiHolds( labellessSubject( TARGET_ID, 'Ada Lovelace', 'Person' ) );
			const wrapper = createWrapperWithVModel( { targetSchemas: [ 'Company', 'Person', 'Organization' ] } );

			await type( wrapper, TARGET_ID );

			expect( menuItemsOf( wrapper ) ).toEqual( [ { label: 'Ada Lovelace', value: TARGET_ID } ] );
		} );

		it( 'offers nothing for an id naming a Subject of another Schema', async () => {
			wikiHolds( labellessSubject( TARGET_ID, 'Ada Lovelace', 'Person' ) );
			const wrapper = createWrapperWithVModel( { targetSchemas: [ 'Company' ] } );

			await type( wrapper, TARGET_ID );

			expect( menuItemsOf( wrapper ) ).toEqual( [] );
		} );

		// With no Schema to match against, there is no Schema an id can name the wrong Subject of.
		it( 'offers the Subject an id names whatever its Schema, given no target Schema', async () => {
			wikiHolds( labellessSubject( TARGET_ID, 'Ada Lovelace', 'Person' ) );
			const wrapper = createWrapperWithVModel( { targetSchemas: undefined } );

			await type( wrapper, TARGET_ID );

			expect( menuItemsOf( wrapper ) ).toEqual( [ { label: 'Ada Lovelace', value: TARGET_ID } ] );
		} );

		it( 'searches labels for a padded name without its padding', async () => {
			const wrapper = createWrapperWithVModel( { targetSchemas: [ 'Company' ] } );

			await type( wrapper, '  Acme  ' );

			expect( mockSubjectLabelSearch.searchSubjectLabels ).toHaveBeenCalledWith( 'Acme', [ 'Company' ] );
		} );

		it( 'reads the Subject named by a pasted id despite the whitespace around it', async () => {
			wikiHolds( labellessSubject( TARGET_ID, 'ACME Inc.', 'Company' ) );
			const wrapper = createWrapperWithVModel( { targetSchemas: [ 'Company' ] } );

			await type( wrapper, `  ${ TARGET_ID }\n` );

			expect( menuItemsOf( wrapper ) ).toEqual( [ { label: 'ACME Inc.', value: TARGET_ID } ] );
		} );

		it( 'ignores an id lookup that lands after the field was cleared', async () => {
			let answerLookup: ( subject: Subject ) => void;
			subjectStore.getOrFetchSubject = vi.fn().mockReturnValue(
				new Promise<Subject>( ( resolve ) => {
					answerLookup = resolve;
				} ),
			);
			const wrapper = createWrapperWithVModel( { targetSchemas: [ 'Company' ] } );

			await type( wrapper, TARGET_ID );
			await type( wrapper, '' );
			answerLookup!( labellessSubject( TARGET_ID, 'ACME Inc.', 'Company' ) );
			await flushPromises();

			expect( menuItemsOf( wrapper ) ).toEqual( [] );
		} );
	} );

	describe( 'a relation to Controlled Subjects', () => {

		const MAN = { id: 's1man1aaaaaaaa1', label: 'Man' };
		const WOMAN = { id: 's1woman1aaaaaa1', label: 'Woman' };

		function hostCreatingNothing(): SubjectCreation {
			return { create: async () => null, drafts: () => [] };
		}

		beforeEach( () => {
			setupMwMock( {
				messages: {
					'neowiki-subject-picker-create': ( schema: string ) => `Create a new ${ schema }`,
					'neowiki-subject-picker-loading': 'Loading…',
				},
			} );
			schemaLookup = new InMemorySchemaLookup( [
				newSchema( { title: 'Gender', subjectsAreControlled: true } ),
				newSchema( { title: 'Person' } ),
			] );
		} );

		async function mountedPicker(
			targetSchemas: string[],
			subjectCreation: SubjectCreation | undefined = undefined,
		): Promise<VueWrapper> {
			const wrapper = createWrapperWithVModel( { targetSchemas }, subjectCreation );
			await flushPromises();
			return wrapper;
		}

		it( 'offers no create option for a target Schema with Controlled Subjects to a user without the right to edit them', async () => {
			const wrapper = await mountedPicker( [ 'Gender', 'Person' ], hostCreatingNothing() );

			expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Create a new Person' ] );
		} );

		it( 'offers the create option for a target Schema with Controlled Subjects to a user with the right to edit them', async () => {
			mayEditControlledSubjects = true;

			const wrapper = await mountedPicker( [ 'Gender', 'Person' ], hostCreatingNothing() );

			expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Create a new Gender', 'Create a new Person' ] );
		} );

		it( 'offers no create option for typed text until every target Schema is read', async () => {
			neverAnswersFor( 'Gender' );
			const wrapper = await mountedPicker( [ 'Person', 'Gender' ], hostCreatingNothing() );

			await type( wrapper, 'Wo' );

			expect( menuLabelsOf( wrapper ) ).toEqual( [] );
		} );

		it( 'offers the create options of the target Schemas it is given later', async () => {
			const wrapper = await mountedPicker( [ 'Gender' ], hostCreatingNothing() );

			await wrapper.setProps( { targetSchemas: [ 'Gender', 'Person' ] } );
			await flushPromises();

			expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Create a new Person' ] );
		} );

		it( 'lists the Subjects of the target Schemas it is left with once one is taken away', async () => {
			schemaLookup = new InMemorySchemaLookup( [
				newSchema( { title: 'Gender', subjectsAreControlled: true } ),
				newSchema( { title: 'Color', subjectsAreControlled: true } ),
			] );
			mockSubjectLabelSearch.searchSubjectLabels = async ( _search, schemas ) => ( schemas ?? [] )
				.map( ( name ) => ( { id: `s1${ name.toLowerCase().padEnd( 13, '1' ) }`, label: `A ${ name }`, pageTitle: name } ) );
			const wrapper = await mountedPicker( [ 'Gender', 'Color' ] );

			await wrapper.setProps( { targetSchemas: [ 'Gender' ] } );
			await flushPromises();

			expect( menuLabelsOf( wrapper ) ).toEqual( [ 'A Gender' ] );
		} );

		it( 'narrows the listed Subjects as the user types', async () => {
			const wrapper = await mountedPicker( [ 'Gender' ] );
			searchReturns( [ WOMAN ] );

			await type( wrapper, 'Wo' );

			expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Woman' ] );
			expect( mockSubjectLabelSearch.searchSubjectLabels ).toHaveBeenLastCalledWith( 'Wo', [ 'Gender' ], 50 );
		} );

		it( 'lists nothing before anything is typed when a target Schema has Subjects that are not controlled', async () => {
			searchReturns( [ WOMAN ] );

			const wrapper = await mountedPicker( [ 'Gender', 'Person' ] );

			expect( menuLabelsOf( wrapper ) ).toEqual( [] );
		} );

		it( 'shows an unpickable loading entry until the Subjects are listed', async () => {
			( mockSubjectLabelSearch.searchSubjectLabels as ReturnType<typeof vi.fn> )
				.mockReturnValue( new Promise( silence ) );

			const wrapper = await mountedPicker( [ 'Gender' ] );

			expect( menuItemsOf( wrapper ) ).toMatchObject( [ { label: 'Loading…', disabled: true } ] );
		} );

		// Codex opens an empty field's menu on focus only when the Lookup was built with items, which the
		// list arrives too late to be.
		it( 'opens the menu on focus with the Subjects listed when every target Schema has Controlled Subjects', async () => {
			searchReturns( [ MAN, WOMAN ] );
			const wrapper = mount( SubjectPicker, {
				props: { selected: null, targetSchemas: [ 'Gender' ] },
				attachTo: document.body,
				global: {
					mocks: { $i18n },
					plugins: [ pinia ],
					provide: {
						[ Service.SubjectLabelSearch ]: mockSubjectLabelSearch,
						[ Service.SchemaRepository ]: schemaLookup,
						[ Service.SubjectPermissionHints ]: permissionHints(),
					},
				},
			} );
			await flushPromises();

			await wrapper.find( 'input' ).trigger( 'focus' );
			await nextTick();

			expect( wrapper.find( 'input' ).attributes( 'aria-expanded' ) ).toBe( 'true' );
			expect( wrapper.findAll( '[role="option"]' ).map( ( option ) => option.text() ) ).toEqual( [ 'Man', 'Woman' ] );
			wrapper.unmount();
		} );

	} );

	describe( 'reading its target Schemas', () => {

		function mountedIn( editing: DependentSubjectEditing, targetSchemas: string[] ): VueWrapper {
			return mount( SubjectPicker, {
				props: { selected: null, targetSchemas },
				global: {
					mocks: { $i18n },
					plugins: [ pinia ],
					provide: {
						[ Service.SubjectLabelSearch ]: mockSubjectLabelSearch,
						[ Service.SchemaRepository ]: schemaLookup,
						[ Service.SubjectPermissionHints ]: permissionHints(),
						[ DependentSubjectEditingKey as symbol ]: editing,
					},
					stubs: { CdxLookup: CdxLookupWithVModel },
				},
			} );
		}

		function editorHolding( ...schemas: Schema[] ): DependentSubjectEditing {
			return {
				schema: ( name: string ) => schemas.find( ( schema ) => schema.getName() === name ),
			} as Partial<DependentSubjectEditing> as DependentSubjectEditing;
		}

		it( 'reads each once', async () => {
			const findSchema = neverAnswersFor( 'Company' );

			createWrapperWithVModel( { targetSchemas: [ 'Person', 'Company' ] } );
			await flushPromises();

			expect( findSchema.mock.calls.flat().sort() ).toEqual( [ 'Company', 'Person' ] );
		} );

		it( 'offers the create option for one that does not load', async () => {
			vi.spyOn( schemaLookup, 'findSchema' ).mockRejectedValue( new Error( 'not found' ) );

			const wrapper = createWrapperWithVModel( { targetSchemas: [ 'Person' ] }, { create: async () => null, drafts: () => [] } );
			await flushPromises();

			expect( menuItemsOf( wrapper ).map( ( item ) => item.value ) ).toEqual( [ expect.stringContaining( 'Person' ) ] );
		} );

		it( 'reads only those the editor around it does not hold', async () => {
			const findSchema = vi.spyOn( schemaLookup, 'findSchema' );

			mountedIn( editorHolding( newSchema( { title: 'Person' } ) ), [ 'Person', 'Company' ] );
			await flushPromises();

			expect( findSchema.mock.calls ).toEqual( [ [ 'Company' ] ] );
		} );

		it( 'lists the Controlled Subjects of a Schema the editor around it holds', async () => {
			searchReturns( [ { id: 's1man1aaaaaaaa1', label: 'Man' } ] );

			const wrapper = mountedIn( editorHolding( newSchema( { title: 'Gender', subjectsAreControlled: true } ) ), [ 'Gender' ] );
			await flushPromises();

			expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Man' ] );
		} );

	} );

	describe( 'creating the target on the spot', () => {
		const attachedWrappers: VueWrapper[] = [];

		const EXISTING_TARGET_ID = 's1target1aaaaa1';
		const DRAFT_ID = 's1draft1aaaaaa1';
		const OTHER_DRAFT_ID = 's1draft2bbbbbb1';

		beforeEach( () => {
			setupMwMock( {
				messages: {
					'neowiki-subject-picker-create': ( schema: string ) => `Create a new ${ schema }`,
					'neowiki-subject-picker-create-named': ( text: string, schema: string ) =>
						`Create "${ text }" as a new ${ schema }`,
					'neowiki-subject-picker-no-results': 'No matches found',
				},
			} );
		} );

		afterEach( () => {
			attachedWrappers.splice( 0 ).forEach( ( wrapper ) => wrapper.unmount() );
			vi.restoreAllMocks();
		} );

		function subjectNamed( id: string, name: string, schemaName: string ): Subject {
			return newSubject( { id, label: name, schemaName } );
		}

		function createdSubject( label: string | null, displayName: string ): Subject {
			return newSubject( { id: 's1demo1aaaaaaa1', label, displayName, schemaName: 'Product' } );
		}

		type SubjectCreator = ( schemaName: string, label: string | null ) => Promise<Subject | null>;

		function creatorReturning( subject: Subject | null ): Mock<SubjectCreator> {
			return vi.fn<SubjectCreator>().mockResolvedValue( subject );
		}

		function creatorThrowing(): Mock<SubjectCreator> {
			return vi.fn<SubjectCreator>().mockRejectedValue( new Error( 'the host could not create it' ) );
		}

		// Its Subject arrives only once the test calls finish, so the picker can be observed while the
		// creation is still in flight.
		function creatorPending(): { create: Mock<SubjectCreator>; finish: ( subject: Subject | null ) => void } {
			let finish!: ( subject: Subject | null ) => void;
			const create = vi.fn<SubjectCreator>().mockReturnValue(
				new Promise<Subject | null>( ( resolve ) => {
					finish = resolve;
				} ),
			);
			return { create, finish };
		}

		// Stands in for the editor hosting the picker: it keeps the Subjects invented this session in
		// a ref, as the editor does, so the picker sees a rename the same way it would there, and it
		// answers only for the Schema it was asked about, as the editor does.
		function hostOffering(
			create: Mock<SubjectCreator>,
			drafts: Ref<readonly Subject[]> = shallowRef( [] ),
		): SubjectCreation {
			return {
				// What the editor creates joins its drafts, which is the only place a name for such a
				// Subject can come from: the wiki has never been told it exists.
				create: async ( schemaName, label ) => {
					const subject = await create( schemaName, label );
					drafts.value = subject === null ? drafts.value : [ ...drafts.value, subject ];
					return subject;
				},
				drafts: ( schemaName ) => drafts.value.filter( ( draft ) => draft.getSchemaName() === schemaName ),
			};
		}

		// Awaited, because the picker resolves the label of its committed Subject on mount and
		// writes the answer into the field: typing before that lands would be overwritten by it.
		async function createWrapperOffering(
			subjectCreation: SubjectCreation,
			props: Partial<InstanceType<typeof SubjectPicker>['$props']> = {},
		): Promise<VueWrapper> {
			const wrapper = createWrapperWithVModel( props, subjectCreation );
			await flushPromises();
			return wrapper;
		}

		// A picker whose relation already points at a Subject the wiki holds, which is what puts the
		// name of that Subject in the field before the user does anything.
		async function createWrapperHolding( targetName: string, subjectCreation: SubjectCreation ): Promise<VueWrapper> {
			subjectStore.getOrFetchSubject = vi.fn().mockResolvedValue(
				subjectNamed( EXISTING_TARGET_ID, targetName, 'Company' ),
			);

			return createWrapperOffering( subjectCreation, { selected: EXISTING_TARGET_ID, targetSchemas: [ 'Company' ] } );
		}

		function lastMenuLabelOf( wrapper: VueWrapper ): string {
			const labels = menuLabelsOf( wrapper );
			return labels[ labels.length - 1 ];
		}

		function inputTextOf( wrapper: VueWrapper ): string {
			return String( wrapper.findComponent( CdxLookupWithVModel ).props( 'inputValue' ) );
		}

		function statusOf( wrapper: VueWrapper ): string {
			return String( wrapper.findComponent( CdxLookupWithVModel ).props( 'status' ) );
		}

		async function leaveField( wrapper: VueWrapper ): Promise<void> {
			wrapper.findComponent( CdxLookupWithVModel ).vm.$emit( 'blur' );
			await nextTick();
		}

		// Picked by its position rather than by the sentinel value the component uses internally,
		// so the test states what the user does: choose the last entry, the create one.
		async function chooseLastMenuItem( wrapper: VueWrapper ): Promise<void> {
			const items = menuItemsOf( wrapper );
			wrapper.findComponent( CdxLookupWithVModel ).vm.$emit( 'update:selected', items[ items.length - 1 ].value );
			await flushPromises();
		}

		async function chooseMenuItemLabelled( wrapper: VueWrapper, label: string ): Promise<void> {
			const item = menuItemsOf( wrapper ).find( ( candidate ) => candidate.label === label );
			expect( item, `no menu item labelled ${ label }` ).toBeDefined();
			wrapper.findComponent( CdxLookupWithVModel ).vm.$emit( 'update:selected', item!.value );
			await flushPromises();
		}

		async function chooseFirstMenuItem( wrapper: VueWrapper ): Promise<void> {
			wrapper.findComponent( CdxLookupWithVModel ).vm.$emit( 'update:selected', menuItemsOf( wrapper )[ 0 ].value );
			await flushPromises();
		}

		function searchNeverAnswers(): void {
			( mockSubjectLabelSearch.searchSubjectLabels as ReturnType<typeof vi.fn> ).mockReturnValue(
				new Promise<SubjectLabelResult[]>( () => {
					// Left in flight, so the menu is observed while the search is still running.
				} ),
			);
		}

		it( 'lists nothing but the search results when the host cannot create Subjects', async () => {
			searchReturns( [ { id: 's1demo1aaaaaaa1', label: 'ACME Inc.' } ] );
			const wrapper = createWrapperWithVModel();
			await flushPromises();

			await type( wrapper, 'ac' );

			expect( menuItemsOf( wrapper ) ).toEqual( [ { label: 'ACME Inc.', value: 's1demo1aaaaaaa1' } ] );
		} );

		it( 'leaves the menu empty before anything is typed when the host cannot create Subjects', async () => {
			const wrapper = createWrapperWithVModel();
			await flushPromises();

			expect( menuItemsOf( wrapper ) ).toEqual( [] );
		} );

		it( 'lets Codex report a fruitless search when the host cannot create Subjects', async () => {
			const wrapper = createWrapperWithVModel();
			await flushPromises();

			await type( wrapper, 'zzz' );

			expect( wrapper.find( '.no-results-slot' ).text() ).toBe( 'neowiki-subject-picker-no-results' );
		} );

		it( 'offers the create option before anything is typed', async () => {
			const wrapper = await createWrapperOffering( hostOffering( creatorReturning( null ) ) );

			expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Create a new Product' ] );
		} );

		it( 'names the target Schema in the create option by its label in the reader\'s language', async () => {
			schemaLookup = new InMemorySchemaLookup( [ newSchema( { title: 'Product', labels: { en: 'Merchandise' } } ) ] );

			const wrapper = await createWrapperOffering( hostOffering( creatorReturning( null ) ) );

			expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Create a new Merchandise' ] );
		} );

		it( 'offers no create option without a target Schema', async () => {
			const wrapper = await createWrapperOffering(
				hostOffering( creatorReturning( null ) ),
				{ targetSchemas: undefined },
			);

			expect( menuLabelsOf( wrapper ) ).toEqual( [] );
		} );

		// What the host would mint is a local Subject, which is not of the Schema referenced. The
		// offer would name no Schema at all, the relation targeting only another Source's.
		it( 'offers no create option without a target Schema of this wiki', async () => {
			const wrapper = await createWrapperOffering(
				hostOffering( creatorReturning( null ) ),
				{ targetSchemas: [] },
			);

			expect( menuLabelsOf( wrapper ) ).toEqual( [] );
		} );

		it( 'lists the create option after the search results', async () => {
			searchReturns( [
				{ id: 's1demo1aaaaaaa1', label: 'ACME Inc.' },
				{ id: 's1demo5sssssss1', label: 'Acme Anvils' },
			] );
			const wrapper = await createWrapperOffering( hostOffering( creatorReturning( null ) ) );

			await type( wrapper, 'ac' );

			expect( menuLabelsOf( wrapper ) ).toEqual( [
				'ACME Inc.',
				'Acme Anvils',
				'Create "ac" as a new Product',
			] );
		} );

		it( 'lists the Subject an id names above the create option, in place of the fruitless search', async () => {
			wikiHolds( subjectNamed( EXISTING_TARGET_ID, 'Acme Anvil', 'Product' ) );
			const wrapper = await createWrapperOffering( hostOffering( creatorReturning( null ) ) );

			await type( wrapper, EXISTING_TARGET_ID );

			expect( menuLabelsOf( wrapper ) ).toEqual( [
				'Acme Anvil',
				`Create "${ EXISTING_TARGET_ID }" as a new Product`,
			] );
		} );

		it( 'offers creating a Subject of each target Schema', async () => {
			const wrapper = await createWrapperOffering(
				hostOffering( creatorReturning( null ) ),
				{ targetSchemas: [ 'Company', 'Person' ] },
			);

			expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Create a new Company', 'Create a new Person' ] );
		} );

		it( 'names the typed text in the create option of each target Schema', async () => {
			const wrapper = await createWrapperOffering(
				hostOffering( creatorReturning( null ) ),
				{ targetSchemas: [ 'Company', 'Person' ] },
			);

			await type( wrapper, 'Ada' );

			expect( menuLabelsOf( wrapper ) ).toEqual( [
				'No matches found',
				'Create "Ada" as a new Company',
				'Create "Ada" as a new Person',
			] );
		} );

		it( 'names the typed text and the schema in the create option once the user has typed', async () => {
			const wrapper = await createWrapperOffering(
				hostOffering( creatorReturning( null ) ),
				{ targetSchemas: [ 'Company' ] },
			);

			await type( wrapper, 'Widget Co' );

			expect( lastMenuLabelOf( wrapper ) ).toBe( 'Create "Widget Co" as a new Company' );
		} );

		it( 'reports the fruitless search as an unpickable entry above the create option', async () => {
			const wrapper = await createWrapperOffering( hostOffering( creatorReturning( null ) ) );

			await type( wrapper, 'zzz' );

			expect( menuItemsOf( wrapper )[ 0 ] ).toEqual( {
				value: '__no_results__',
				label: 'No matches found',
				disabled: true,
			} );
		} );

		it( 'reports a fruitless search for an id no readable Subject has', async () => {
			subjectStore.getOrFetchSubject = vi.fn().mockRejectedValue( new Error( 'not found' ) );
			const wrapper = await createWrapperOffering( hostOffering( creatorReturning( null ) ) );

			await type( wrapper, EXISTING_TARGET_ID );

			expect( menuLabelsOf( wrapper ) ).toEqual( [
				'No matches found',
				`Create "${ EXISTING_TARGET_ID }" as a new Product`,
			] );
		} );

		it( 'leaves the fruitless search to its own entry rather than the Codex slot', async () => {
			const wrapper = await createWrapperOffering( hostOffering( creatorReturning( null ) ) );

			await type( wrapper, 'zzz' );

			expect( wrapper.find( '.no-results-slot' ).text() ).toBe( '' );
		} );

		it( 'reports no fruitless search while one is still running', async () => {
			searchNeverAnswers();
			const wrapper = await createWrapperOffering( hostOffering( creatorReturning( null ) ) );

			await type( wrapper, 'zzz' );

			expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Create "zzz" as a new Product' ] );
		} );

		it( 'reports no selection when the unpickable entry of a fruitless search is chosen', async () => {
			const wrapper = await createWrapperOffering( hostOffering( creatorReturning( null ) ) );
			await type( wrapper, 'zzz' );

			await chooseFirstMenuItem( wrapper );

			expect( wrapper.emitted( 'update:selected' ) ).toBeUndefined();
		} );

		it( 'creates a Subject of the target Schema named after the typed text', async () => {
			const create = creatorReturning( createdSubject( 'Widget X', 'Widget X' ) );
			const wrapper = await createWrapperOffering( hostOffering( create ), { targetSchemas: [ 'Company' ] } );

			await type( wrapper, 'Widget X' );
			await chooseLastMenuItem( wrapper );

			expect( create ).toHaveBeenCalledWith( 'Company', 'Widget X' );
		} );

		it( 'creates a Subject of the target Schema whose create option is chosen', async () => {
			const create = creatorReturning( createdSubject( 'Ada', 'Ada' ) );
			const wrapper = await createWrapperOffering(
				hostOffering( create ),
				{ targetSchemas: [ 'Company', 'Person', 'Organization' ] },
			);

			await type( wrapper, 'Ada' );
			await chooseMenuItemLabelled( wrapper, 'Create "Ada" as a new Person' );

			expect( create ).toHaveBeenCalledWith( 'Person', 'Ada' );
		} );

		it( 'trims the typed text before naming the new Subject', async () => {
			const create = creatorReturning( createdSubject( 'Widget X', 'Widget X' ) );
			const wrapper = await createWrapperOffering( hostOffering( create ) );

			await type( wrapper, '  Widget X  ' );
			await chooseLastMenuItem( wrapper );

			expect( create ).toHaveBeenCalledWith( 'Product', 'Widget X' );
		} );

		it( 'leaves the new Subject unnamed when nothing was typed', async () => {
			const create = creatorReturning( createdSubject( null, 'Product' ) );
			const wrapper = await createWrapperOffering( hostOffering( create ) );

			await chooseLastMenuItem( wrapper );

			expect( create ).toHaveBeenCalledWith( 'Product', null );
		} );

		it( 'leaves the new Subject unnamed when only whitespace was typed', async () => {
			const create = creatorReturning( createdSubject( null, 'Product' ) );
			const wrapper = await createWrapperOffering( hostOffering( create ) );

			await type( wrapper, '   ' );
			await chooseLastMenuItem( wrapper );

			expect( create ).toHaveBeenCalledWith( 'Product', null );
		} );

		it( 'reports no selection while the Subject is still being created', async () => {
			const neverSettles = vi.fn<SubjectCreator>().mockReturnValue( new Promise<Subject | null>( () => {
				// Left in flight, so the picker is observed while the creation is still running.
			} ) );
			const wrapper = await createWrapperOffering( hostOffering( neverSettles ) );

			await chooseLastMenuItem( wrapper );

			expect( wrapper.emitted( 'update:selected' ) ).toBeUndefined();
		} );

		it( 'reports the created Subject as the selection', async () => {
			const wrapper = await createWrapperOffering(
				hostOffering( creatorReturning( createdSubject( 'Widget X', 'Widget X' ) ) ),
			);

			await type( wrapper, 'Widget X' );
			await chooseLastMenuItem( wrapper );

			expect( wrapper.emitted( 'update:selected' ) ).toEqual( [ [ 's1demo1aaaaaaa1' ] ] );
		} );

		it( 'shows the display name of the created Subject in the field', async () => {
			const wrapper = await createWrapperOffering(
				hostOffering( creatorReturning( createdSubject( null, 'Product' ) ) ),
			);

			await chooseLastMenuItem( wrapper );

			expect( inputTextOf( wrapper ) ).toBe( 'Product' );
		} );

		it( 'reports no selection when the creation is abandoned', async () => {
			const wrapper = await createWrapperOffering( hostOffering( creatorReturning( null ) ) );

			await type( wrapper, 'Widget X' );
			await chooseLastMenuItem( wrapper );

			expect( wrapper.emitted( 'update:selected' ) ).toBeUndefined();
		} );

		it( 'keeps the typed text in the field when the creation is abandoned', async () => {
			const wrapper = await createWrapperOffering( hostOffering( creatorReturning( null ) ) );

			await type( wrapper, 'Widget X' );
			await chooseLastMenuItem( wrapper );

			expect( inputTextOf( wrapper ) ).toBe( 'Widget X' );
		} );

		// A Subject created here has not been written yet, so nothing can look it up.
		it( 'keeps showing the created Subject once the host commits it, without looking it up', async () => {
			const wrapper = await createWrapperOffering(
				hostOffering( creatorReturning( createdSubject( 'Widget X', 'Widget X' ) ) ),
			);

			await type( wrapper, 'Widget X' );
			await chooseLastMenuItem( wrapper );
			await wrapper.setProps( { selected: 's1demo1aaaaaaa1' } );
			await flushPromises();

			expect( inputTextOf( wrapper ) ).toBe( 'Widget X' );
			expect( subjectStore.getOrFetchSubject ).not.toHaveBeenCalled();
		} );

		it( 'keeps a creation that lands after the field was cleared', async () => {
			const { create, finish } = creatorPending();
			const wrapper = await createWrapperOffering( hostOffering( create ) );
			await type( wrapper, 'Widget Co' );
			await chooseLastMenuItem( wrapper );

			await type( wrapper, '' );
			finish( createdSubject( 'Widget Co', 'Widget Co' ) );
			await flushPromises();

			expect( wrapper.emitted( 'update:selected' ) ).toEqual( [ [ 's1demo1aaaaaaa1' ] ] );
		} );

		it( 'keeps a creation that lands after the field was cleared while a search was still out', async () => {
			const { create, finish } = creatorPending();
			searchNeverAnswers();
			const wrapper = await createWrapperOffering( hostOffering( create ) );
			await type( wrapper, 'Widget Co' );
			await chooseLastMenuItem( wrapper );

			await type( wrapper, '' );
			finish( createdSubject( 'Widget Co', 'Widget Co' ) );
			await flushPromises();

			expect( wrapper.emitted( 'update:selected' ) ).toEqual( [ [ 's1demo1aaaaaaa1' ] ] );
		} );

		it( 'keeps what a search still out finds when the creation is refused', async () => {
			let answerSearch: ( results: SubjectLabelResult[] ) => void = silence;
			( mockSubjectLabelSearch.searchSubjectLabels as ReturnType<typeof vi.fn> ).mockReturnValue(
				new Promise<SubjectLabelResult[]>( ( resolve ) => {
					answerSearch = resolve;
				} ),
			);
			const wrapper = await createWrapperOffering( hostOffering( creatorReturning( null ) ) );
			await type( wrapper, 'Widget' );
			await chooseLastMenuItem( wrapper );

			answerSearch( [ { id: 's1demo5sssssss1', label: 'Widget Co', pageTitle: 'Widget Co' } ] );
			await flushPromises();

			expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Widget Co', 'Create "Widget" as a new Product' ] );
		} );

		it( 'drops what a search still out finds once the creation has landed', async () => {
			let answerSearch: ( results: SubjectLabelResult[] ) => void = silence;
			( mockSubjectLabelSearch.searchSubjectLabels as ReturnType<typeof vi.fn> ).mockReturnValue(
				new Promise<SubjectLabelResult[]>( ( resolve ) => {
					answerSearch = resolve;
				} ),
			);
			const wrapper = await createWrapperOffering(
				hostOffering( creatorReturning( createdSubject( 'Widget Co', 'Widget Co' ) ) ),
			);
			await type( wrapper, 'Widget' );
			await chooseLastMenuItem( wrapper );

			answerSearch( [ { id: 's1demo5sssssss1', label: 'Widget Ltd', pageTitle: 'Widget Ltd' } ] );
			await flushPromises();

			expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Widget Co', 'Create a new Product' ] );
		} );

		it( 'abandons a creation that lands after another Subject has been selected', async () => {
			const { create, finish } = creatorPending();
			searchReturns( [ { id: 's1demo5sssssss1', label: 'ACME Inc.' } ] );
			const wrapper = await createWrapperOffering( hostOffering( create ) );
			await type( wrapper, 'wid' );
			await chooseLastMenuItem( wrapper );

			await type( wrapper, 'acme' );
			await chooseFirstMenuItem( wrapper );
			finish( createdSubject( 'Widget X', 'Widget X' ) );
			await flushPromises();

			expect( wrapper.emitted( 'update:selected' ) ).toEqual( [ [ 's1demo5sssssss1' ] ] );
		} );

		describe( 'with a target already selected', () => {
			it( 'offers creating an unnamed Subject rather than one named after the target', async () => {
				const wrapper = await createWrapperHolding( 'ACME Inc.', hostOffering( creatorReturning( null ) ) );

				expect( lastMenuLabelOf( wrapper ) ).toBe( 'Create a new Company' );
			} );

			it( 'searches again when the target name is typed back after other text', async () => {
				const wrapper = await createWrapperHolding( 'ACME Inc.', hostOffering( creatorReturning( null ) ) );

				await type( wrapper, 'Widget Co' );
				await type( wrapper, 'ACME Inc.' );

				expect( mockSubjectLabelSearch.searchSubjectLabels ).toHaveBeenLastCalledWith( 'ACME Inc.', [ 'Company' ] );
			} );

			it( 'names the create option after text typed over the target', async () => {
				const wrapper = await createWrapperHolding( 'ACME Inc.', hostOffering( creatorReturning( null ) ) );

				await type( wrapper, 'Widget Co' );

				expect( lastMenuLabelOf( wrapper ) ).toBe( 'Create "Widget Co" as a new Company' );
			} );

			it( 'keeps reporting the target when the creation is abandoned', async () => {
				const wrapper = await createWrapperHolding( 'ACME Inc.', hostOffering( creatorReturning( null ) ) );

				await chooseLastMenuItem( wrapper );

				expect( wrapper.emitted( 'update:selected' ) ).toBeUndefined();
			} );

			it( 'keeps showing the target in the field when the creation is abandoned', async () => {
				const wrapper = await createWrapperHolding( 'ACME Inc.', hostOffering( creatorReturning( null ) ) );

				await chooseLastMenuItem( wrapper );

				expect( inputTextOf( wrapper ) ).toBe( 'ACME Inc.' );
			} );

			it( 'reports no unmatched text on leaving the field after an abandoned creation', async () => {
				const wrapper = await createWrapperHolding( 'ACME Inc.', hostOffering( creatorReturning( null ) ) );

				await chooseLastMenuItem( wrapper );
				await leaveField( wrapper );

				expect( wrapper.emitted( 'blur' ) ).toEqual( [ [ false ] ] );
			} );

			it( 'keeps the field out of the error status after an abandoned creation', async () => {
				const wrapper = await createWrapperHolding( 'ACME Inc.', hostOffering( creatorReturning( null ) ) );

				await chooseLastMenuItem( wrapper );
				await leaveField( wrapper );

				expect( statusOf( wrapper ) ).toBe( 'default' );
			} );

			it( 'keeps reporting the target when the creation throws', async () => {
				// The picker logs the host's failure; the test asserts on the field, not on the console.
				vi.spyOn( console, 'error' ).mockImplementation( silence );
				const wrapper = await createWrapperHolding( 'ACME Inc.', hostOffering( creatorThrowing() ) );

				await chooseLastMenuItem( wrapper );

				expect( wrapper.emitted( 'update:selected' ) ).toBeUndefined();
			} );

			it( 'keeps showing the target in the field when the creation throws', async () => {
				// The picker logs the host's failure; the test asserts on the field, not on the console.
				vi.spyOn( console, 'error' ).mockImplementation( silence );
				const wrapper = await createWrapperHolding( 'ACME Inc.', hostOffering( creatorThrowing() ) );

				await chooseLastMenuItem( wrapper );

				expect( inputTextOf( wrapper ) ).toBe( 'ACME Inc.' );
			} );

			it( 'keeps the field out of the error status when the creation throws', async () => {
				// The picker logs the host's failure; the test asserts on the field, not on the console.
				vi.spyOn( console, 'error' ).mockImplementation( silence );
				const wrapper = await createWrapperHolding( 'ACME Inc.', hostOffering( creatorThrowing() ) );

				await chooseLastMenuItem( wrapper );
				await leaveField( wrapper );

				expect( statusOf( wrapper ) ).toBe( 'default' );
			} );
		} );

		describe( 'with Subjects invented earlier in the session', () => {
			// Shallow, so the Subjects keep their type: ref() unwraps a class into a bare object.
			function draftsHolding( ...drafts: Subject[] ): Ref<readonly Subject[]> {
				return shallowRef<readonly Subject[]>( drafts );
			}

			// Two unsaved Subjects of one Schema are named alike by default, so without telling them
			// apart the menu offers rows nobody can choose between - the case this picker's
			// disambiguation exists for, reached without the wiki holding anything at all.
			it( 'tells two label-less drafts of one Schema apart by their ids', async () => {
				const drafts = draftsHolding(
					labellessSubject( 's1draft1aaaaaa1', 'Company', 'Company' ),
					labellessSubject( 's1draft2bbbbbb1', 'Company', 'Company' ),
				);
				const wrapper = await createWrapperOffering(
					hostOffering( creatorReturning( null ), drafts ),
					{ targetSchemas: [ 'Company' ] },
				);

				await type( wrapper, 'Comp' );

				expect( menuItemsOf( wrapper ).slice( 0, 2 ) ).toEqual( [
					{ value: 's1draft1aaaaaa1', label: 'Company', supportingText: '(s1draft1aaaaaa1)' },
					{ value: 's1draft2bbbbbb1', label: 'Company', supportingText: '(s1draft2bbbbbb1)' },
				] );
			} );

			// A draft is on no page, so the page the saved namesake sits on is what separates them.
			it( 'names the page of a saved Subject a draft shares its label with', async () => {
				searchReturns( [ { id: 's1demo1aaaaaaa1', label: 'Anvil Co', pageTitle: 'Anvil Co of Ohio' } ] );
				const drafts = draftsHolding( subjectNamed( DRAFT_ID, 'Anvil Co', 'Company' ) );
				const wrapper = await createWrapperOffering(
					hostOffering( creatorReturning( null ), drafts ),
					{ targetSchemas: [ 'Company' ] },
				);

				await type( wrapper, 'Anvil' );

				expect( menuItemsOf( wrapper ).slice( 0, 2 ) ).toEqual( [
					{ value: DRAFT_ID, label: 'Anvil Co' },
					{ value: 's1demo1aaaaaaa1', label: 'Anvil Co', description: 'Anvil Co of Ohio' },
				] );
			} );

			it( 'lists the session drafts of its own Schema above the search results', async () => {
				searchReturns( [ { id: 's1demo1aaaaaaa1', label: 'ACME Inc.' } ] );
				const drafts = draftsHolding( subjectNamed( DRAFT_ID, 'Anvil Co', 'Company' ) );
				const wrapper = await createWrapperOffering(
					hostOffering( creatorReturning( null ), drafts ),
					{ targetSchemas: [ 'Company' ] },
				);

				await type( wrapper, 'a' );

				expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Anvil Co', 'ACME Inc.', 'Create "a" as a new Company' ] );
			} );

			// The picker names Subjects bare on purpose: a menu label becomes the field's own text,
			// which the user can edit and which feeds the offer to create under what they typed.
			// Marking it would put the bracketed id on the way into a stored label.
			it( 'names a label-less draft bare, without the generated-name marker', async () => {
				const drafts = draftsHolding(
					newSubject( { id: DRAFT_ID, label: null, displayNameIsGenerated: true, schemaName: 'Company' } ),
				);
				const wrapper = await createWrapperOffering(
					hostOffering( creatorReturning( null ), drafts ),
					{ targetSchemas: [ 'Company' ] },
				);

				expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Company', 'Create a new Company' ] );
			} );

			it( 'lists the session drafts of every target Schema', async () => {
				const drafts = draftsHolding(
					subjectNamed( DRAFT_ID, 'Anvil Co', 'Company' ),
					subjectNamed( OTHER_DRAFT_ID, 'Ada', 'Person' ),
				);
				const wrapper = await createWrapperOffering(
					hostOffering( creatorReturning( null ), drafts ),
					{ targetSchemas: [ 'Company', 'Person' ] },
				);

				expect( menuLabelsOf( wrapper ) ).toEqual( [
					'Anvil Co',
					'Ada',
					'Create a new Company',
					'Create a new Person',
				] );
			} );

			it( 'leaves out the session drafts of another Schema', async () => {
				const drafts = draftsHolding(
					subjectNamed( DRAFT_ID, 'Anvil Co', 'Company' ),
					subjectNamed( OTHER_DRAFT_ID, 'Widget X', 'Product' ),
				);
				const wrapper = await createWrapperOffering(
					hostOffering( creatorReturning( null ), drafts ),
					{ targetSchemas: [ 'Company' ] },
				);

				expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Anvil Co', 'Create a new Company' ] );
			} );

			it( 'reports a chosen session draft as the selection', async () => {
				const drafts = draftsHolding( subjectNamed( DRAFT_ID, 'Anvil Co', 'Company' ) );
				const wrapper = await createWrapperOffering(
					hostOffering( creatorReturning( null ), drafts ),
					{ targetSchemas: [ 'Company' ] },
				);

				await chooseFirstMenuItem( wrapper );

				expect( wrapper.emitted( 'update:selected' ) ).toEqual( [ [ DRAFT_ID ] ] );
			} );

			it( 'matches the session drafts against the typed text regardless of case', async () => {
				const drafts = draftsHolding(
					subjectNamed( DRAFT_ID, 'Anvil Co', 'Company' ),
					subjectNamed( OTHER_DRAFT_ID, 'Zeta Ltd', 'Company' ),
				);
				const wrapper = await createWrapperOffering(
					hostOffering( creatorReturning( null ), drafts ),
					{ targetSchemas: [ 'Company' ] },
				);

				await type( wrapper, 'anv' );

				expect( menuLabelsOf( wrapper ) ).toEqual( [ 'Anvil Co', 'Create "anv" as a new Company' ] );
			} );

			it( 'renames the field when the host renames the draft it points at', async () => {
				const drafts = draftsHolding( subjectNamed( DRAFT_ID, 'Company', 'Company' ) );
				const wrapper = await createWrapperOffering(
					hostOffering( creatorReturning( null ), drafts ),
					{ selected: DRAFT_ID, targetSchemas: [ 'Company' ] },
				);

				drafts.value = [ subjectNamed( DRAFT_ID, 'Anvil Co', 'Company' ) ];
				await nextTick();

				expect( inputTextOf( wrapper ) ).toBe( 'Anvil Co' );
			} );
		} );

		// Mounted with the real Codex component, for what Codex decides on its own: the stub has
		// none of its watchers.
		async function mountInCodex(
			subjectCreation: SubjectCreation,
			props: Partial<InstanceType<typeof SubjectPicker>['$props']> = {},
		): Promise<VueWrapper> {
			const wrapper = mount( SubjectPicker, {
				props: { selected: null, targetSchemas: [ 'Product' ], ...props },
				attachTo: document.body,
				global: {
					mocks: { $i18n },
					plugins: [ pinia ],
					provide: {
						[ Service.SubjectLabelSearch ]: mockSubjectLabelSearch,
						[ Service.SchemaRepository ]: schemaLookup,
						[ SubjectCreationKey as symbol ]: subjectCreation,
					},
				},
			} );
			attachedWrappers.push( wrapper );
			await flushPromises();
			return wrapper;
		}

		// Whether an empty field's menu opens on focus is decided by Codex, from the items the
		// Lookup was built with.
		it( 'opens the menu on focus with an empty field so the create option can be picked without typing', async () => {
			const wrapper = await mountInCodex( hostOffering( creatorReturning( null ) ) );

			await wrapper.find( 'input' ).trigger( 'focus' );
			await nextTick();

			expect( wrapper.find( 'input' ).attributes( 'aria-expanded' ) ).toBe( 'true' );
			expect( wrapper.findAll( '[role="option"]' ).map( ( option ) => option.text() ) )
				.toEqual( [ 'Create a new Product' ] );
		} );

		async function typeInField( wrapper: VueWrapper, text: string ): Promise<void> {
			const input = wrapper.find( 'input' );
			await input.trigger( 'focus' );
			await input.setValue( text );
			await flushPromises();
		}

		async function chooseFirstOption( wrapper: VueWrapper ): Promise<void> {
			await wrapper.findAll( '[role="option"]' )[ 0 ].trigger( 'click' );
			await flushPromises();
		}

		// The create option is the last one, as in the stubbed tests above.
		async function chooseLastOption( wrapper: VueWrapper ): Promise<void> {
			const options = wrapper.findAll( '[role="option"]' );
			await options[ options.length - 1 ].trigger( 'click' );
			await flushPromises();
		}

		function fieldTextOf( wrapper: VueWrapper ): string {
			return wrapper.find( 'input' ).element.value;
		}

		describe( 'replacing the target in the real Codex Lookup', () => {
			async function mountHoldingTarget( subjectCreation: SubjectCreation ): Promise<VueWrapper> {
				wikiHolds( subjectNamed( EXISTING_TARGET_ID, 'ACME Inc.', 'Product' ) );
				return mountInCodex( subjectCreation, { selected: EXISTING_TARGET_ID } );
			}

			it( 'reports a Subject created over the target as the selection', async () => {
				const wrapper = await mountHoldingTarget(
					hostOffering( creatorReturning( createdSubject( 'Zurich Depot', 'Zurich Depot' ) ) ),
				);

				await typeInField( wrapper, 'Zurich Depot' );
				await chooseLastOption( wrapper );

				expect( wrapper.emitted( 'update:selected' ) ).toEqual( [ [ 's1demo1aaaaaaa1' ] ] );
			} );

			// Typed with padding, which the field keeps unless the created Subject's name replaces it.
			it( 'shows a Subject created over the target in the field', async () => {
				const wrapper = await mountHoldingTarget(
					hostOffering( creatorReturning( createdSubject( 'Zurich Depot', 'Zurich Depot' ) ) ),
				);

				await typeInField( wrapper, '  Zurich Depot  ' );
				await chooseLastOption( wrapper );

				expect( fieldTextOf( wrapper ) ).toBe( 'Zurich Depot' );
			} );

			it( 'keeps the text typed over the target when the creation is abandoned', async () => {
				const wrapper = await mountHoldingTarget( hostOffering( creatorReturning( null ) ) );

				await typeInField( wrapper, 'Zurich Depot' );
				await chooseLastOption( wrapper );

				expect( fieldTextOf( wrapper ) ).toBe( 'Zurich Depot' );
			} );

			it( 'keeps the text typed over the target when the creation throws', async () => {
				// The picker logs the host's failure; the test asserts on the field, not on the console.
				vi.spyOn( console, 'error' ).mockImplementation( silence );
				const wrapper = await mountHoldingTarget( hostOffering( creatorThrowing() ) );

				await typeInField( wrapper, 'Zurich Depot' );
				await chooseLastOption( wrapper );

				expect( fieldTextOf( wrapper ) ).toBe( 'Zurich Depot' );
			} );

			it( 'flags text typed over the target as unmatched on leaving the field', async () => {
				const wrapper = await mountHoldingTarget( hostOffering( creatorReturning( null ) ) );

				await typeInField( wrapper, 'Zurich Depot' );
				await wrapper.find( 'input' ).trigger( 'blur' );

				expect( wrapper.emitted( 'blur' ) ).toEqual( [ [ true ] ] );
			} );

			it( 'empties the relation when the target is cleared without being typed over', async () => {
				const wrapper = await mountHoldingTarget( hostOffering( creatorReturning( null ) ) );

				await typeInField( wrapper, '' );

				expect( wrapper.emitted( 'update:selected' ) ).toEqual( [ [ null ] ] );
			} );

			it( 'empties the relation when the text typed over the target is cleared', async () => {
				const wrapper = await mountHoldingTarget( hostOffering( creatorReturning( null ) ) );

				await typeInField( wrapper, 'Zu' );
				await typeInField( wrapper, '' );

				expect( wrapper.emitted( 'update:selected' ) ).toEqual( [ [ null ] ] );
			} );
		} );

		describe( 'picking in the real Codex Lookup', () => {
			const PICKED_ID = 's1demo5sssssss1';

			it( 'searches once for text that a pick then replaces with its label', async () => {
				searchReturns( [ { id: PICKED_ID, label: 'ACME Inc.' } ] );
				const wrapper = await mountInCodex( hostOffering( creatorReturning( null ) ) );

				await typeInField( wrapper, 'acme' );
				await chooseFirstOption( wrapper );

				expect( mockSubjectLabelSearch.searchSubjectLabels ).toHaveBeenCalledTimes( 1 );
			} );

			// Typed as the picked Subject's label, so the pick changes no text: Codex writes nothing into
			// the field and emits nothing for it.
			it( 'abandons a pending creation once another Subject is picked', async () => {
				const { create, finish } = creatorPending();
				searchReturns( [ { id: PICKED_ID, label: 'Widget Co' } ] );
				const wrapper = await mountInCodex( hostOffering( create ) );

				await typeInField( wrapper, 'Widget Co' );
				await chooseLastOption( wrapper );
				await chooseFirstOption( wrapper );
				finish( createdSubject( 'Widget Co', 'Widget Co' ) );
				await flushPromises();

				expect( wrapper.emitted( 'update:selected' ) ).toEqual( [ [ PICKED_ID ] ] );
			} );

			// Codex blanks a field holding other text when its selection turns to an item the menu does
			// not list, as the host's target is. That is Codex writing, not the user emptying the field.
			it( 'keeps a target the host sets over text the user had typed', async () => {
				const wrapper = await mountInCodex( hostOffering( creatorReturning( null ) ) );
				wikiHolds( subjectNamed( EXISTING_TARGET_ID, 'ACME Inc.', 'Product' ) );

				await typeInField( wrapper, 'Zu' );
				await wrapper.setProps( { selected: EXISTING_TARGET_ID } );
				await flushPromises();

				expect( wrapper.emitted( 'update:selected' ) ).toBeUndefined();
			} );
		} );
	} );

} );
