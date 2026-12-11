import { flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { nextTick, ref, type Ref } from 'vue';
import RelationAttributesEditor from '@/components/SchemaEditor/Property/RelationAttributesEditor.vue';
import { newRelationProperty, RelationProperty } from '@/domain/propertyTypes/Relation';
import { AttributesEditorProps } from '@/components/SchemaEditor/Property/AttributesEditorContract.ts';
import { SchemaCreation, SchemaCreationKey } from '@/components/common/SchemaCreation.ts';
import { ErrorsRevealedKey } from '@/components/SchemaEditor/ErrorsRevealed.ts';
import { Service } from '@/NeoWikiServices.ts';
import { Schema } from '@/domain/Schema.ts';
import { newSchema } from '@/TestHelpers.ts';
import {
	createI18nMock,
	pickSeverity,
	precedes,
	providingSeverityEditing,
	type RecordedSeverityEditing,
	setupMwMock,
	severityEditingOf,
} from '../../../VueTestHelpers.ts';

const TargetSchemasInputStub = {
	props: { modelValue: Array, offersCreation: Boolean },
	emits: [ 'update:modelValue', 'create' ],
	template: '<div class="target-schemas-input-stub"></div>',
};

function relationProperty( overrides: Partial<RelationProperty> = {} ): RelationProperty {
	return { ...newRelationProperty( {} ), targetSchemas: [ 'Product' ], ...overrides };
}

describe( 'RelationAttributesEditor', () => {
	let canCreateSchemas: boolean;
	// What the dialog holding the editor provides; undefined where none does.
	let schemaCreation: SchemaCreation | undefined;
	let finishCreation: ( schema: Schema | null ) => void;
	// What the Schema editor holding the editor provides.
	let errorsRevealed: Ref<boolean>;
	let severityEditing: RecordedSeverityEditing;

	beforeEach( () => {
		setupMwMock( {
			messages: {
				'neowiki-property-editor-target-schema-required': 'At least one target schema is required.',
			},
			functions: [ 'config', 'message' ],
		} );

		canCreateSchemas = true;
		errorsRevealed = ref( false );
		schemaCreation = {
			create: vi.fn( () => new Promise<Schema | null>( ( resolve ) => {
				finishCreation = resolve;
			} ) ),
		};
	} );

	function newWrapper( props: Partial<AttributesEditorProps<RelationProperty>> = {} ): VueWrapper {
		const property = props.property ?? relationProperty();
		severityEditing = severityEditingOf( property );

		return mount( RelationAttributesEditor, {
			props: { property },
			global: {
				mocks: { $i18n: createI18nMock() },
				stubs: { TargetSchemasInput: TargetSchemasInputStub },
				provide: {
					[ Service.SchemaPermissionHints ]: { canCreateSchemas: async () => canCreateSchemas },
					[ ErrorsRevealedKey as symbol ]: errorsRevealed,
					...providingSeverityEditing( severityEditing ),
					...( schemaCreation === undefined ? {} : { [ SchemaCreationKey as symbol ]: schemaCreation } ),
				},
			},
		} );
	}

	describe( 'rendering', () => {
		it( 'renders the target-schemas and multiple controls', () => {
			const wrapper = newWrapper();

			expect( wrapper.findComponent( TargetSchemasInputStub ).exists() ).toBe( true );
			expect( wrapper.find( 'input[type="checkbox"]' ).exists() ).toBe( true );
		} );

		it( 'puts the multiple-values choice before the target schemas, as every type puts its number of values first', () => {
			const wrapper = newWrapper();

			expect( precedes(
				wrapper.get( 'input[type="checkbox"]' ).element,
				wrapper.getComponent( TargetSchemasInputStub ).element,
			) ).toBe( true );
		} );

		it( 'passes the current target schemas to the target-schemas field', () => {
			const targetSchemas = [ 'Office', { source: 'otherwiki', name: 'Person' } ];
			const wrapper = newWrapper( {
				property: relationProperty( { targetSchemas } ),
			} );

			expect( wrapper.findComponent( TargetSchemasInputStub ).props( 'modelValue' ) ).toEqual( targetSchemas );
		} );
	} );

	describe( 'emitting updates', () => {
		it( 'emits the target schemas the field reports', async () => {
			const wrapper = newWrapper();

			await wrapper.findComponent( TargetSchemasInputStub ).vm.$emit( 'update:modelValue', [ 'Product', 'Office' ] );

			expect( wrapper.emitted( 'update:property' )?.[ 0 ] ).toEqual( [ { targetSchemas: [ 'Product', 'Office' ] } ] );
		} );

		it( 'emits multiple when the checkbox is toggled', async () => {
			const wrapper = newWrapper();

			await wrapper.find( 'input[type="checkbox"]' ).setValue( true );

			expect( wrapper.emitted( 'update:property' )?.[ 0 ] ).toEqual( [ { multiple: true } ] );
		} );
	} );

	describe( 'creating a target schema from the field', () => {
		async function chooseCreateOffer(
			wrapper: VueWrapper,
			typedName: string,
			targetsDependentSubjects: boolean | null = null,
		): Promise<void> {
			await flushPromises();
			wrapper.findComponent( TargetSchemasInputStub ).vm.$emit( 'create', typedName, targetsDependentSubjects );
			await flushPromises();
		}

		it( 'is offered to a user who may create schemas', async () => {
			const wrapper = newWrapper();
			await flushPromises();

			expect( wrapper.findComponent( TargetSchemasInputStub ).props( 'offersCreation' ) ).toBe( true );
		} );

		it( 'is not offered to a user who may not create schemas', async () => {
			canCreateSchemas = false;
			const wrapper = newWrapper();
			await flushPromises();

			expect( wrapper.findComponent( TargetSchemasInputStub ).props( 'offersCreation' ) ).toBe( false );
		} );

		it( 'is not offered where no dialog can stack the schema creator', async () => {
			schemaCreation = undefined;
			const wrapper = newWrapper();
			await flushPromises();

			expect( wrapper.findComponent( TargetSchemasInputStub ).props( 'offersCreation' ) ).toBe( false );
		} );

		function creationAskedFor(): { initialName: unknown; subjectsAreDependent: unknown } {
			expect( schemaCreation!.create ).toHaveBeenCalledOnce();
			const [ initialName, subjectsAreDependent ] = ( schemaCreation!.create as Mock ).mock.calls[ 0 ];

			return { initialName, subjectsAreDependent };
		}

		it( 'opens the schema creator on the name typed in the field', async () => {
			const wrapper = newWrapper();

			await chooseCreateOffer( wrapper, 'Artist' );

			expect( creationAskedFor().initialName ).toBe( 'Artist' );
		} );

		it( 'opens the schema creator decided on the kind of Subjects the targets have', async () => {
			const wrapper = newWrapper();

			await chooseCreateOffer( wrapper, 'Birth', true );

			expect( creationAskedFor().subjectsAreDependent ).toBe( true );
		} );

		it( 'opens the schema creator undecided on the kind where the targets do not say', async () => {
			const wrapper = newWrapper();

			await chooseCreateOffer( wrapper, 'Artist', null );

			expect( creationAskedFor().subjectsAreDependent ).toBeNull();
		} );

		it( 'opens the schema creator when nothing was typed', async () => {
			const wrapper = newWrapper();

			await chooseCreateOffer( wrapper, '' );

			expect( creationAskedFor().initialName ).toBe( '' );
		} );

		// The name typed in the field may have been changed in the creator since.
		it( 'adds the schema created there to the target schemas, under the name the wiki gave it', async () => {
			const wrapper = newWrapper( {
				property: relationProperty( { targetSchemas: [ 'Product', { source: 'otherwiki', name: 'Person' } ] } ),
			} );
			await chooseCreateOffer( wrapper, 'sculpture' );

			finishCreation( newSchema( { title: 'statue' } ) );
			await flushPromises();

			expect( wrapper.emitted( 'update:property' ) ).toEqual( [
				[ { targetSchemas: [ 'Product', { source: 'otherwiki', name: 'Person' }, 'Statue' ] } ],
			] );
		} );

		it( 'leaves the target schemas alone when the schema creator is closed without creating one', async () => {
			const wrapper = newWrapper();
			await chooseCreateOffer( wrapper, 'Artist' );

			finishCreation( null );
			await flushPromises();

			expect( wrapper.emitted( 'update:property' ) ).toBeUndefined();
		} );
	} );

	describe( 'Constraint severity', () => {
		it( 'changes the severity of the single value', async () => {
			const wrapper = newWrapper( { property: relationProperty( { multiple: false } ) } );

			await pickSeverity( wrapper, 'neowiki-property-editor-single-value', 'Error' );

			expect( severityEditing.changes ).toEqual( [ [ 'multiple', 'error' ] ] );
		} );
	} );

	// Codex shows a field's message only while the field is in that message's status, so the text
	// on screen also stands for the status.
	describe( 'validation', () => {
		function leaveTargetSchemasField( wrapper: VueWrapper ): Promise<void> {
			return wrapper.findComponent( TargetSchemasInputStub ).trigger( 'focusout' );
		}

		it( 'shows no error before the user leaves an empty target schemas field', () => {
			const wrapper = newWrapper( {
				property: relationProperty( { targetSchemas: [] } ),
			} );

			expect( wrapper.text() ).not.toContain( 'At least one target schema is required.' );
		} );

		it( 'shows a required error once the user leaves the target schemas field empty', async () => {
			const wrapper = newWrapper( {
				property: relationProperty( { targetSchemas: [] } ),
			} );

			await leaveTargetSchemasField( wrapper );

			expect( wrapper.text() ).toContain( 'At least one target schema is required.' );
		} );

		it( 'clears the required error once a target schema is chosen', async () => {
			const wrapper = newWrapper( {
				property: relationProperty( { targetSchemas: [] } ),
			} );
			await leaveTargetSchemasField( wrapper );

			await wrapper.setProps( { property: relationProperty( { targetSchemas: [ 'Office' ] } ) } );

			expect( wrapper.text() ).not.toContain( 'At least one target schema is required.' );
		} );

		it( 'shows a required error on an untouched empty field once errors are revealed', async () => {
			const wrapper = newWrapper( {
				property: relationProperty( { targetSchemas: [] } ),
			} );

			errorsRevealed.value = true;
			await nextTick();

			expect( wrapper.text() ).toContain( 'At least one target schema is required.' );
		} );

		it( 'clears a revealed required error once a target schema is chosen', async () => {
			errorsRevealed.value = true;
			const wrapper = newWrapper( {
				property: relationProperty( { targetSchemas: [] } ),
			} );

			await wrapper.setProps( { property: relationProperty( { targetSchemas: [ 'Office' ] } ) } );

			expect( wrapper.text() ).not.toContain( 'At least one target schema is required.' );
		} );
	} );

} );
