import { flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { CdxField } from '@wikimedia/codex';
import RelationInput from '@/components/Value/RelationInput.vue';
import SubjectPicker from '@/components/common/SubjectPicker.vue';
import NeoMultiLookupInput from '@/components/common/NeoMultiLookupInput.vue';
import { RelationValue, newRelation } from '@/domain/Value';
import { newRelationProperty, RelationProperty } from '@/domain/propertyTypes/Relation';
import { newTextProperty } from '@/domain/propertyTypes/Text';
import { RelationTargetEditingKey, ValueInputExposes, ValueInputProps } from '@/components/Value/ValueInputContract';
import { SubjectId } from '@/domain/SubjectId.ts';
import { useSubjectStore } from '@/stores/SubjectStore.ts';
import { useSchemaStore } from '@/stores/SchemaStore.ts';
import { Service } from '@/NeoWikiServices.ts';
import { NeoWikiTestServices } from '../../NeoWikiTestServices';
import { createI18nMock, servicesWithTypeNamedIcons, setupMwMock, offeredInfo, fieldDescription } from '../../VueTestHelpers';
import { newSubject } from '@/TestHelpers';

// The same stub with no name resolved yet, for the control's id stand-in.
const SubjectPickerWithoutName = {
	props: {
		selected: { type: String, default: null },
		targetSchemas: { type: Array, default: undefined },
		startIcon: { type: [ String, Object ], default: undefined },
		status: { type: String, default: 'default' },
		ariaLabel: { type: String, default: '' },
	},
	template: '<div><slot name="suffix" :shown-target="selected" :target-name="\'\'"></slot></div>',
};

// A picker holding a target whose field is showing something else - a search the user is running.
const SubjectPickerShowingNoTarget = {
	props: {
		selected: { type: String, default: null },
		targetSchemas: { type: Array, default: undefined },
		startIcon: { type: [ String, Object ], default: undefined },
		status: { type: String, default: 'default' },
		ariaLabel: { type: String, default: '' },
	},
	template: '<div><slot name="suffix" :shown-target="null" :target-name="\'\'"></slot></div>',
};

const SubjectPickerWithSlots = {
	props: {
		selected: { type: String, default: null },
		targetSchemas: { type: Array, default: undefined },
		// A Codex icon is a path string, or an object carrying its language and direction variants.
		startIcon: { type: [ String, Object ], default: undefined },
		status: { type: String, default: 'default' },
		ariaLabel: { type: String, default: '' },
	},
	template: '<div><slot name="suffix" :shown-target="selected" :target-name="selected ? \'Target subject\' : \'\'"></slot></div>',
};

/**
 * Renders the real NeoMultiLookupInput's #input scoped slot (value, onUpdate, onBlur, onFocus,
 * status, ariaLabel) for each modelValue entry, plus a trailing null row — mirroring the always-one-
 * empty-row behaviour of the real component closely enough to test RelationInput's per-row suffix
 * wiring without depending on NeoMultiLookupInput's own normalization logic.
 */
const NeoMultiLookupInputWithSlots = {
	props: {
		modelValue: { type: Array, default: () => [] },
		label: { type: String, default: '' },
	},
	template: '<div>' +
		'<div v-for="( value, index ) in [ ...modelValue, null ]" :key="index">' +
			'<slot ' +
				'name="input" ' +
				':value="value" ' +
				':on-update="() => {}" ' +
				':on-blur="() => {}" ' +
				':on-focus="() => {}" ' +
				'status="default" ' +
				':aria-label="label + \' item \' + ( index + 1 )"' +
			'></slot>' +
		'</div>' +
	'</div>',
};

describe( 'RelationInput', () => {
	beforeEach( () => {
		setupMwMock( { functions: [ 'message' ] } );
	} );

	function newWrapper(
		props: Partial<ValueInputProps<RelationProperty>> = {},
		stubs: Record<string, any> = { SubjectPicker: true, NeoMultiLookupInput: true },
		services: Record<string, unknown> = {},
	): VueWrapper {
		return mount( RelationInput, {
			props: {
				modelValue: undefined,
				label: 'Test Relation',
				property: newRelationProperty( { targetSchemas: [ 'Company' ] } ),
				...props,
			},
			global: {
				provide: { ...NeoWikiTestServices.getServices(), ...services },
				mocks: { $i18n: createI18nMock() },
				stubs,
			},
		} );
	}

	describe( 'rendering', () => {
		it( 'starts the picker with the icon of the property\'s type', () => {
			const wrapper = newWrapper(
				{ property: { ...newRelationProperty( { targetSchemas: [ 'Company' ] } ), type: 'employer' } },
				undefined,
				servicesWithTypeNamedIcons(),
			);

			expect( wrapper.findComponent( SubjectPicker ).props( 'startIcon' ) ).toBe( 'employer icon' );
		} );

		it( 'renders SubjectPicker for single mode', () => {
			const wrapper = newWrapper();

			expect( wrapper.findComponent( SubjectPicker ).exists() ).toBe( true );
			expect( wrapper.findComponent( NeoMultiLookupInput ).exists() ).toBe( false );
		} );

		it( 'renders NeoMultiLookupInput for multiple mode', () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { multiple: true } ),
			} );

			expect( wrapper.findComponent( NeoMultiLookupInput ).exists() ).toBe( true );
			expect( wrapper.findComponent( SubjectPicker ).exists() ).toBe( false );
		} );

	} );

	describe( 'single mode', () => {
		it( 'passes subject ID from initial value to SubjectPicker', () => {
			const wrapper = newWrapper( {
				modelValue: new RelationValue( [ newRelation( undefined, 's1demo1aaaaaaa1' ) ] ),
			} );

			expect( wrapper.findComponent( SubjectPicker ).props( 'selected' ) ).toBe( 's1demo1aaaaaaa1' );
		} );

		it( 'passes null when no initial value', () => {
			const wrapper = newWrapper();

			expect( wrapper.findComponent( SubjectPicker ).props( 'selected' ) ).toBeNull();
		} );

		it( 'passes the target Schemas to SubjectPicker', () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { targetSchemas: [ 'Person', 'Group' ] } ),
			} );

			expect( wrapper.findComponent( SubjectPicker ).props( 'targetSchemas' ) ).toEqual( [ 'Person', 'Group' ] );
		} );

		it( 'passes SubjectPicker only the target Schemas of this wiki', () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( {
					targetSchemas: [ { source: 'otherwiki', name: 'Person' }, 'Group', { source: 'otherwiki', name: 'Place' } ],
				} ),
			} );

			expect( wrapper.findComponent( SubjectPicker ).props( 'targetSchemas' ) ).toEqual( [ 'Group' ] );
		} );

		// An empty list rather than none: a picker given no target Schemas offers Subjects of every Schema.
		it( 'tells SubjectPicker that target Schemas of another Source leave it nothing to search', () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { targetSchemas: [ { source: 'otherwiki', name: 'Person' } ] } ),
			} );

			expect( wrapper.findComponent( SubjectPicker ).props( 'targetSchemas' ) ).toEqual( [] );
		} );

		// The editor picks the field by the type the Statement was written with, and hands it the
		// property as the Schema now defines it.
		it( 'gives SubjectPicker nothing to search for a property the Schema has since made another type', () => {
			const wrapper = newWrapper( {
				property: newTextProperty( { name: 'Owner' } ) as unknown as RelationProperty,
			} );

			expect( wrapper.findComponent( SubjectPicker ).props( 'targetSchemas' ) ).toEqual( [] );
		} );

		it( 'emits RelationValue when subject is selected', async () => {
			const wrapper = newWrapper();

			wrapper.findComponent( SubjectPicker ).vm.$emit( 'update:selected', 's1demo1aaaaaaa1' );
			await wrapper.vm.$nextTick();

			const emitted = wrapper.emitted( 'update:modelValue' )!;
			expect( emitted ).toHaveLength( 1 );

			const value = emitted[ 0 ][ 0 ] as RelationValue;
			expect( value.relations ).toHaveLength( 1 );
			expect( value.relations[ 0 ].target.text ).toBe( 's1demo1aaaaaaa1' );
		} );

		it( 'keeps the Relation ID when its target is picked again', async () => {
			const relation = newRelation( 'r1demo1aaaaaaa1', 's1demo1aaaaaaa1' );
			const wrapper = newWrapper( { modelValue: new RelationValue( [ relation ] ) } );

			wrapper.findComponent( SubjectPicker ).vm.$emit( 'update:selected', 's1demo1aaaaaaa1' );
			await wrapper.vm.$nextTick();

			expect( ( wrapper.emitted( 'update:modelValue' )![ 0 ][ 0 ] as RelationValue ).relations )
				.toEqual( [ relation ] );
		} );

		it( 'emits undefined when selection is cleared', async () => {
			const wrapper = newWrapper( {
				modelValue: new RelationValue( [ newRelation( undefined, 's1demo1aaaaaaa1' ) ] ),
			} );

			wrapper.findComponent( SubjectPicker ).vm.$emit( 'update:selected', null );
			await wrapper.vm.$nextTick();

			expect( wrapper.emitted( 'update:modelValue' )![ 0 ][ 0 ] ).toBeUndefined();
		} );

		it( 'hides validation error before blur for required empty field', () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { required: true } ),
			} );
			const field = wrapper.findComponent( CdxField );

			expect( field.props( 'messages' ) ).toEqual( {} );
			expect( field.props( 'status' ) ).toBe( 'default' );
		} );

		it( 'passes field status to SubjectPicker', () => {
			const clean = newWrapper( {
				property: newRelationProperty( { name: 'Owner', targetSchemas: [ 'Company' ] } ),
			} );
			expect( clean.findComponent( SubjectPicker ).props( 'status' ) ).toBe( 'default' );

			const withViolation = newWrapper( {
				property: newRelationProperty( { name: 'Owner', targetSchemas: [ 'Company' ] } ),
				serverViolations: [
					{ propertyName: 'Owner', code: 'required', args: [], severity: 'error', valuePartIndex: null },
				],
			} );
			expect( withViolation.findComponent( SubjectPicker ).props( 'status' ) ).toBe( 'error' );
		} );

		it( 'suppresses required error when SubjectPicker reports unmatched text', async () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { required: true } ),
			} );

			wrapper.findComponent( SubjectPicker ).vm.$emit( 'blur', true );
			await wrapper.vm.$nextTick();

			const field = wrapper.findComponent( CdxField );
			expect( field.props( 'messages' ) ).toEqual( {} );
			expect( field.props( 'status' ) ).toBe( 'default' );
		} );

		it( 'surfaces a server violation on an untouched single relation', () => {
			const wrapper = newWrapper( {
				// The message can only originate from the server-sourced violation.
				property: newRelationProperty( { name: 'Owner', targetSchemas: [ 'Company' ] } ),
				serverViolations: [
					{ propertyName: 'Owner', code: 'type-mismatch', args: [], severity: 'error', valuePartIndex: null },
				],
			} );

			const field = wrapper.findComponent( CdxField );
			expect( field.props( 'messages' ) ).toEqual( { error: 'neowiki-field-type-mismatch' } );
			expect( field.props( 'status' ) ).toBe( 'error' );
		} );

		it( 'surfaces an unresolvable-source violation, which only the server can detect', () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { name: 'Owner', targetSchemas: [ 'Company' ] } ),
				serverViolations: [
					{
						propertyName: 'Owner',
						code: 'relation-target-unresolvable-source',
						args: [ 'neverinstalled:Q42' ],
						severity: 'error',
						valuePartIndex: 0,
					},
				],
			} );

			const field = wrapper.findComponent( CdxField );
			expect( field.props( 'messages' ) ).toEqual( {
				error: 'neowiki-field-relation-target-unresolvable-sourceneverinstalled:Q42',
			} );
			expect( field.props( 'status' ) ).toBe( 'error' );
		} );

		it( 'keeps a server violation suppressed while the lookup reports unmatched text', async () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { name: 'Owner', targetSchemas: [ 'Company' ] } ),
				serverViolations: [
					{ propertyName: 'Owner', code: 'type-mismatch', args: [], severity: 'error', valuePartIndex: null },
				],
			} );

			wrapper.findComponent( SubjectPicker ).vm.$emit( 'blur', true );
			await wrapper.vm.$nextTick();

			const field = wrapper.findComponent( CdxField );
			expect( field.props( 'messages' ) ).toEqual( {} );
			expect( field.props( 'status' ) ).toBe( 'default' );
		} );
	} );

	describe( 'target editing', () => {
		function mountSingleWithTarget( targetEditing: boolean ): VueWrapper {
			return mount( RelationInput, {
				props: {
					modelValue: new RelationValue( [ newRelation( undefined, 's11111111111111' ) ] ),
					property: newRelationProperty( { multiple: false } ),
					label: 'Author',
				},
				global: {
					provide: {
						...NeoWikiTestServices.getServices(),
						[ RelationTargetEditingKey as symbol ]: targetEditing,
					},
					mocks: { $i18n: createI18nMock() },
					stubs: { SubjectPicker: SubjectPickerWithSlots, NeoMultiLookupInput: true },
				},
			} );
		}

		it( 'offers to open the shown target when target editing is enabled', () => {
			const wrapper = mountSingleWithTarget( true );
			expect( wrapper.find( '.ext-neowiki-relation-input__open-target' ).exists() ).toBe( true );
		} );

		it( 'emits edit-relation-target with the target SubjectId on click', async () => {
			const wrapper = mountSingleWithTarget( true );
			await wrapper.find( '.ext-neowiki-relation-input__open-target' ).trigger( 'click' );

			const emitted = wrapper.emitted( 'edit-relation-target' );
			expect( emitted ).toHaveLength( 1 );
			expect( ( emitted![ 0 ][ 0 ] as SubjectId ).text ).toBe( 's11111111111111' );
		} );

		// The control sits inside the field and carries no text, so what it opens is said in its
		// name alone. The pencil it replaces said only "edit this subject".
		it( 'names the subject it opens', () => {
			const button = mountSingleWithTarget( true ).find( '.ext-neowiki-relation-input__open-target' );

			expect( button.attributes( 'aria-label' ) )
				.toBe( 'neowiki-subject-editor-open-targetTarget subject' );
			expect( button.attributes( 'title' ) )
				.toBe( 'neowiki-subject-editor-open-targetTarget subject' );
		} );

		// Until the picker has resolved the name, the id stands in — or the control would offer a
		// bare "Open" naming nothing.
		it( 'stands in with the id while the target has no name yet', () => {
			const wrapper = mount( RelationInput, {
				props: {
					modelValue: new RelationValue( [ newRelation( undefined, 's11111111111111' ) ] ),
					property: newRelationProperty( { multiple: false } ),
					label: 'Author',
				},
				global: {
					provide: {
						...NeoWikiTestServices.getServices(),
						[ RelationTargetEditingKey as symbol ]: true,
					},
					mocks: { $i18n: createI18nMock() },
					stubs: { SubjectPicker: SubjectPickerWithoutName, NeoMultiLookupInput: true },
				},
			} );

			expect( wrapper.find( '.ext-neowiki-relation-input__open-target' ).attributes( 'aria-label' ) )
				.toBe( 'neowiki-subject-editor-open-targets11111111111111' );
		} );

		// The button follows the field, not the relation: one holds a target while the other shows a search.
		it( 'offers nothing while the picker reports no target on show', () => {
			const wrapper = mount( RelationInput, {
				props: {
					modelValue: new RelationValue( [ newRelation( undefined, 's11111111111111' ) ] ),
					property: newRelationProperty( { multiple: false } ),
					label: 'Author',
				},
				global: {
					provide: {
						...NeoWikiTestServices.getServices(),
						[ RelationTargetEditingKey as symbol ]: true,
					},
					mocks: { $i18n: createI18nMock() },
					stubs: { SubjectPicker: SubjectPickerShowingNoTarget, NeoMultiLookupInput: true },
				},
			} );

			expect( wrapper.find( '.ext-neowiki-relation-input__open-target' ).exists() ).toBe( false );
		} );

		it( 'offers to open the target through the real picker, slot contract and all', async () => {
			const pinia = createPinia();
			setActivePinia( pinia );
			setupMwMock();
			( useSubjectStore() as unknown as { getOrFetchSubject: unknown } ).getOrFetchSubject =
				vi.fn().mockResolvedValue( newSubject( { id: 's11111111111111', label: 'ACME Inc.', schemaName: 'Company' } ) );

			const wrapper = mount( RelationInput, {
				props: {
					modelValue: new RelationValue( [ newRelation( undefined, 's11111111111111' ) ] ),
					property: newRelationProperty( { multiple: false } ),
					label: 'Author',
				},
				global: {
					plugins: [ pinia ],
					provide: {
						...NeoWikiTestServices.getServices(),
						[ RelationTargetEditingKey as symbol ]: true,
					},
					mocks: { $i18n: createI18nMock() },
				},
			} );
			await flushPromises();

			expect( wrapper.find( '.ext-neowiki-relation-input__open-target' ).exists() ).toBe( true );
		} );

		it( 'offers nothing when target editing was not enabled by the host', () => {
			const wrapper = mountSingleWithTarget( false );
			expect( wrapper.find( '.ext-neowiki-relation-input__open-target' ).exists() ).toBe( false );
		} );

		describe( 'of a Controlled Subject', () => {
			async function mountOnATerm( multiple: boolean, mayEditControlledSubjects: boolean ): Promise<VueWrapper> {
				const pinia = createPinia();
				setActivePinia( pinia );
				setupMwMock();
				useSubjectStore().setSubject( newSubject( { id: 's11111111111111', label: 'Woman', schemaName: 'Gender' } ) );
				useSchemaStore().fetchAllSchemaSummaries = vi.fn().mockResolvedValue( [
					{ name: 'Gender', description: '', propertyCount: 1, subjectsAreDependent: false, subjectsAreControlled: true },
				] );

				const wrapper = mount( RelationInput, {
					props: {
						modelValue: new RelationValue( [ newRelation( undefined, 's11111111111111' ) ] ),
						property: newRelationProperty( { multiple, targetSchemas: [ 'Gender' ] } ),
						label: 'Gender',
					},
					global: {
						plugins: [ pinia ],
						provide: {
							...NeoWikiTestServices.getServices(),
							[ Service.SubjectPermissionHints ]: { canEditControlledSubjects: async () => mayEditControlledSubjects },
							[ RelationTargetEditingKey as symbol ]: true,
						},
						mocks: { $i18n: createI18nMock() },
					},
				} );
				await flushPromises();

				return wrapper;
			}

			it.each( [
				[ 'a single', false ],
				[ 'a multiple', true ],
			] )( 'offers no opening of it in %s value field to a user without the right to edit it', async ( _, multiple ) => {
				const wrapper = await mountOnATerm( multiple, false );

				expect( wrapper.find( '.ext-neowiki-relation-input__open-target' ).exists() ).toBe( false );
			} );

			it( 'offers opening it to a user with the right to edit it', async () => {
				const wrapper = await mountOnATerm( false, true );

				expect( wrapper.find( '.ext-neowiki-relation-input__open-target' ).exists() ).toBe( true );
			} );
		} );

		describe( 'multiple mode', () => {
			function mountMultipleWithTarget( targetEditing: boolean ): VueWrapper {
				return mount( RelationInput, {
					props: {
						modelValue: new RelationValue( [ newRelation( undefined, 's11111111111111' ) ] ),
						property: newRelationProperty( { multiple: true } ),
						label: 'Authors',
					},
					global: {
						provide: {
							...NeoWikiTestServices.getServices(),
							[ RelationTargetEditingKey as symbol ]: targetEditing,
						},
						mocks: { $i18n: createI18nMock() },
						stubs: { SubjectPicker: SubjectPickerWithSlots, NeoMultiLookupInput: NeoMultiLookupInputWithSlots },
					},
				} );
			}

			it( 'offers to open only the row with a selected target, not the trailing empty row', () => {
				const wrapper = mountMultipleWithTarget( true );

				// The stub renders one row for the selected target plus a trailing null row, mirroring
				// NeoMultiLookupInput's always-one-empty-row behaviour.
				expect( wrapper.findAll( '.ext-neowiki-relation-input__open-target' ) ).toHaveLength( 1 );
			} );

			it( 'emits edit-relation-target with that row\'s SubjectId on click', async () => {
				const wrapper = mountMultipleWithTarget( true );
				await wrapper.find( '.ext-neowiki-relation-input__open-target' ).trigger( 'click' );

				const emitted = wrapper.emitted( 'edit-relation-target' );
				expect( emitted ).toHaveLength( 1 );
				expect( ( emitted![ 0 ][ 0 ] as SubjectId ).text ).toBe( 's11111111111111' );
			} );

			it( 'names the subject each row opens', () => {
				const wrapper = mountMultipleWithTarget( true );

				expect( wrapper.find( '.ext-neowiki-relation-input__open-target' ).attributes( 'aria-label' ) )
					.toBe( 'neowiki-subject-editor-open-targetTarget subject' );
			} );

			it( 'offers nothing when target editing was not enabled by the host', () => {
				const wrapper = mountMultipleWithTarget( false );
				expect( wrapper.find( '.ext-neowiki-relation-input__open-target' ).exists() ).toBe( false );
			} );
		} );
	} );

	describe( 'multiple mode', () => {
		it( 'passes selected IDs to NeoMultiLookupInput', () => {
			const wrapper = newWrapper( {
				modelValue: new RelationValue( [
					newRelation( undefined, 's1demo1aaaaaaa1' ),
					newRelation( undefined, 's1demo5sssssss1' ),
				] ),
				property: newRelationProperty( { multiple: true } ),
			} );

			expect( wrapper.findComponent( NeoMultiLookupInput ).props( 'modelValue' ) ).toEqual(
				[ 's1demo1aaaaaaa1', 's1demo5sssssss1' ],
			);
		} );

		it( 'passes empty array when no initial value', () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { multiple: true } ),
			} );

			expect( wrapper.findComponent( NeoMultiLookupInput ).props( 'modelValue' ) ).toEqual( [] );
		} );

		it( 'passes the picker of each value the target Schemas of this wiki', () => {
			const wrapper = newWrapper(
				{
					modelValue: new RelationValue( [ newRelation( undefined, 's1demo1aaaaaaa1' ) ] ),
					property: newRelationProperty( {
						multiple: true,
						targetSchemas: [ 'Company', { source: 'otherwiki', name: 'Person' } ],
					} ),
				},
				{ SubjectPicker: SubjectPickerWithSlots, NeoMultiLookupInput: NeoMultiLookupInputWithSlots },
			);

			expect( wrapper.findAllComponents( SubjectPicker ).map( ( picker ) => picker.props( 'targetSchemas' ) ) )
				.toEqual( [ [ 'Company' ], [ 'Company' ] ] );
		} );

		it( 'emits RelationValue when selections change', async () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { multiple: true } ),
			} );

			wrapper.findComponent( NeoMultiLookupInput ).vm.$emit(
				'update:modelValue', [ 's1demo1aaaaaaa1', 's1demo5sssssss1' ],
			);
			await wrapper.vm.$nextTick();

			const emitted = wrapper.emitted( 'update:modelValue' )!;
			expect( emitted ).toHaveLength( 1 );

			const value = emitted[ 0 ][ 0 ] as RelationValue;
			expect( value.relations ).toHaveLength( 2 );
			expect( value.relations[ 0 ].target.text ).toBe( 's1demo1aaaaaaa1' );
			expect( value.relations[ 1 ].target.text ).toBe( 's1demo5sssssss1' );
		} );

		it( 'keeps the IDs of the Relations whose targets stay selected', async () => {
			const wrapper = newWrapper( {
				modelValue: new RelationValue( [
					newRelation( 'r1demo1aaaaaaa1', 's1demo1aaaaaaa1' ),
					newRelation( 'r1demo5rrrrrrr1', 's1demo5sssssss1' ),
				] ),
				property: newRelationProperty( { multiple: true } ),
			} );

			wrapper.findComponent( NeoMultiLookupInput ).vm.$emit(
				'update:modelValue', [ 's1demo1aaaaaaa1', 's1demo5sssssss1', 's1demo9sssssss1' ],
			);
			await wrapper.vm.$nextTick();

			expect( ( wrapper.emitted( 'update:modelValue' )![ 0 ][ 0 ] as RelationValue ).relations ).toEqual( [
				newRelation( 'r1demo1aaaaaaa1', 's1demo1aaaaaaa1' ),
				newRelation( 'r1demo5rrrrrrr1', 's1demo5sssssss1' ),
				newRelation( undefined, 's1demo9sssssss1' ),
			] );
		} );

		it( 'emits undefined when all selections are null', async () => {
			const wrapper = newWrapper( {
				modelValue: new RelationValue( [ newRelation( undefined, 's1demo1aaaaaaa1' ) ] ),
				property: newRelationProperty( { multiple: true } ),
			} );

			wrapper.findComponent( NeoMultiLookupInput ).vm.$emit( 'update:modelValue', [ null ] );
			await wrapper.vm.$nextTick();

			expect( wrapper.emitted( 'update:modelValue' )![ 0 ][ 0 ] ).toBeUndefined();
		} );

		it( 'surfaces a server field-level violation for a multiple relation', () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { name: 'Owners', required: true, multiple: true } ),
				serverViolations: [
					{ propertyName: 'Owners', code: 'required', args: [], severity: 'error', valuePartIndex: null },
				],
			} );

			expect( wrapper.findComponent( CdxField ).props( 'messages' ) ).toEqual(
				{ error: 'neowiki-field-required' },
			);
		} );

		it( 'shows a warning violation with the warning status on a single relation', () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { name: 'Owner', targetSchemas: [ 'Company' ] } ),
				serverViolations: [
					{ propertyName: 'Owner', code: 'relation-target-not-found', args: [], severity: 'warning', valuePartIndex: null },
				],
			} );

			expect( wrapper.findComponent( CdxField ).props( 'status' ) ).toBe( 'warning' );
			expect( wrapper.findComponent( CdxField ).props( 'messages' ) ).toEqual(
				{ warning: 'neowiki-field-relation-target-not-found' },
			);
		} );

		it( 'keeps field status default for a multiple relation even with a violation', () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { name: 'Owners', required: true, multiple: true } ),
				serverViolations: [
					{ propertyName: 'Owners', code: 'required', args: [], severity: 'error', valuePartIndex: null },
				],
			} );

			expect( wrapper.findComponent( CdxField ).props( 'status' ) ).toBe( 'default' );
		} );
	} );

	describe( 'getCurrentValue', () => {
		it( 'returns initial value', () => {
			const value = new RelationValue( [ newRelation( undefined, 's1demo1aaaaaaa1' ) ] );
			const wrapper = newWrapper( { modelValue: value } );

			expect( ( wrapper.vm as unknown as ValueInputExposes ).getCurrentValue() ).toStrictEqual( value );
		} );

		it( 'returns undefined for no value', () => {
			const wrapper = newWrapper();

			expect( ( wrapper.vm as unknown as ValueInputExposes ).getCurrentValue() ).toBeUndefined();
		} );

		it( 'returns updated value after selection', async () => {
			const wrapper = newWrapper();

			wrapper.findComponent( SubjectPicker ).vm.$emit( 'update:selected', 's1demo1aaaaaaa1' );
			await wrapper.vm.$nextTick();

			const currentValue = ( wrapper.vm as unknown as ValueInputExposes ).getCurrentValue() as RelationValue;
			expect( currentValue.relations ).toHaveLength( 1 );
			expect( currentValue.relations[ 0 ].target.text ).toBe( 's1demo1aaaaaaa1' );
		} );
	} );

	describe( 'clearing server violations', () => {
		it( 'clears a part-indexed violation using its own index', async () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { name: 'Owner', targetSchemas: [ 'Company' ] } ),
				serverViolations: [
					{
						propertyName: 'Owner',
						code: 'relation-target-schema-mismatch',
						args: [ 'Company', 'Person' ],
						severity: 'error',
						valuePartIndex: 0,
					},
				],
			} );

			wrapper.findComponent( SubjectPicker ).vm.$emit( 'update:selected', 's1demo1aaaaaaa1' );
			await wrapper.vm.$nextTick();

			// The parent drops violations by exact valuePartIndex match, so a null here would
			// never match index 0 and the error would outlive the fix the user just made.
			expect( wrapper.emitted( 'clear-server-violation' ) ).toEqual( [
				[ { propertyName: 'Owner', valuePartIndex: 0 } ],
			] );
		} );

		it( 'clears every violation on the property, one emit per index', async () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { name: 'Owners', targetSchemas: [ 'Company' ], multiple: true } ),
				serverViolations: [
					{ propertyName: 'Owners', code: 'relation-target-not-found', args: [ 'x' ], severity: 'error', valuePartIndex: 0 },
					{ propertyName: 'Owners', code: 'relation-target-schema-mismatch', args: [], severity: 'error', valuePartIndex: 1 },
				],
			} );

			wrapper.findComponent( NeoMultiLookupInput ).vm.$emit( 'update:modelValue', [ 's1demo1aaaaaaa1' ] );
			await wrapper.vm.$nextTick();

			// This field shows one aggregate error, so clearing only the displayed violation
			// would strand the rest with nothing on screen to explain them.
			expect( wrapper.emitted( 'clear-server-violation' ) ).toEqual( [
				[ { propertyName: 'Owners', valuePartIndex: 0 } ],
				[ { propertyName: 'Owners', valuePartIndex: 1 } ],
			] );
		} );

		it( 'does not emit when the property has no violation', async () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { name: 'Owner', targetSchemas: [ 'Company' ] } ),
				serverViolations: [
					{ propertyName: 'Other', code: 'required', args: [], severity: 'error', valuePartIndex: null },
				],
			} );

			wrapper.findComponent( SubjectPicker ).vm.$emit( 'update:selected', 's1demo1aaaaaaa1' );
			await wrapper.vm.$nextTick();

			expect( wrapper.emitted( 'clear-server-violation' ) ).toBeUndefined();
		} );

		it( 'clears a field-level (null-index) violation on the property', async () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { name: 'Owner', targetSchemas: [ 'Company' ] } ),
				serverViolations: [
					{ propertyName: 'Owner', code: 'required', args: [], severity: 'error', valuePartIndex: null },
				],
			} );

			wrapper.findComponent( SubjectPicker ).vm.$emit( 'update:selected', 's1demo1aaaaaaa1' );
			await wrapper.vm.$nextTick();

			// A required violation carries valuePartIndex: null; the parent drops by exact match,
			// so the clear must carry null too or the stale error outlives the user's fix.
			expect( wrapper.emitted( 'clear-server-violation' ) ).toEqual( [
				[ { propertyName: 'Owner', valuePartIndex: null } ],
			] );
		} );

		it( 'uses the violation index rather than the array position on a gapped multi', async () => {
			const wrapper = newWrapper( {
				property: newRelationProperty( { name: 'Owners', targetSchemas: [ 'Company' ], multiple: true } ),
				serverViolations: [
					{ propertyName: 'Owners', code: 'relation-target-not-found', args: [ 'x' ], severity: 'error', valuePartIndex: 0 },
					{ propertyName: 'Owners', code: 'relation-target-schema-mismatch', args: [], severity: 'error', valuePartIndex: 2 },
				],
			} );

			wrapper.findComponent( NeoMultiLookupInput ).vm.$emit( 'update:modelValue', [ 's1demo1aaaaaaa1' ] );
			await wrapper.vm.$nextTick();

			// Gapped indices 0 and 2: a positional counter would emit 0 and 1, stranding index 2.
			expect( wrapper.emitted( 'clear-server-violation' ) ).toEqual( [
				[ { propertyName: 'Owners', valuePartIndex: 0 } ],
				[ { propertyName: 'Owners', valuePartIndex: 2 } ],
			] );
		} );
	} );

	it( 'offers the property\'s description behind an info button named after the field', () => {
		const wrapper = newWrapper( { label: 'Owner', property: newRelationProperty( { targetSchemas: [ 'Company' ], description: 'Who owns it' } ) } );

		expect( offeredInfo( wrapper ) ).toEqual( [ { name: 'neowiki-info-button-labelOwner', text: 'Who owns it' } ] );
	} );

	it( 'gives its field the property\'s description too, for screen readers', () => {
		const wrapper = newWrapper( { label: 'Owner', property: newRelationProperty( { targetSchemas: [ 'Company' ], description: 'Who owns it' } ) } );

		expect( fieldDescription( wrapper ) ).toContain( 'Who owns it' );
	} );

	it( 'offers no info button for a property without a description', () => {
		const wrapper = newWrapper( { property: newRelationProperty( { targetSchemas: [ 'Company' ] } ) } );

		expect( offeredInfo( wrapper ) ).toEqual( [] );
	} );

} );
