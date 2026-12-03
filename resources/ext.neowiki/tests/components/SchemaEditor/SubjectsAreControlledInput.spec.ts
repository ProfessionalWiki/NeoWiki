import { DOMWrapper, flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import SubjectsAreControlledInput from '@/components/SchemaEditor/SubjectsAreControlledInput.vue';
import { accessibleName, createI18nMock, fieldDescription, offeredInfo } from '../../VueTestHelpers.ts';
import { Service } from '@/NeoWikiServices.ts';

describe( 'SubjectsAreControlledInput', () => {

	async function mountInput( canEditControlledSubjects: boolean, modelValue = false ): Promise<VueWrapper> {
		const wrapper = mount( SubjectsAreControlledInput, {
			props: { modelValue },
			global: {
				mocks: { $i18n: createI18nMock() },
				provide: {
					[ Service.SubjectPermissionHints ]: { canEditControlledSubjects: async () => canEditControlledSubjects },
				},
			},
		} );
		await flushPromises();

		return wrapper;
	}

	function checkbox( wrapper: VueWrapper ): DOMWrapper<HTMLInputElement> {
		return wrapper.find<HTMLInputElement>( 'input[type="checkbox"]' );
	}

	it( 'lets a user with the right to edit Controlled Subjects declare them', async () => {
		const wrapper = await mountInput( true );

		await checkbox( wrapper ).setValue( true );

		expect( wrapper.emitted( 'update:modelValue' ) ).toEqual( [ [ true ] ] );
	} );

	it( 'shows a user without the right what the Schema declares, without letting them change it', async () => {
		const wrapper = await mountInput( false, true );

		expect( checkbox( wrapper ).element.checked ).toBe( true );
		expect( checkbox( wrapper ).element.disabled ).toBe( true );
	} );

	it( 'tells a user with the right what to choose when unsure', async () => {
		const wrapper = await mountInput( true );

		expect( wrapper.text() ).toContain( 'neowiki-schema-editor-controlled-help' );
		expect( wrapper.text() ).not.toContain( 'neowiki-schema-editor-controlled-denied' );
	} );

	it( 'tells a user without the right why they cannot change it', async () => {
		const wrapper = await mountInput( false );

		expect( wrapper.text() ).toContain( 'neowiki-schema-editor-controlled-denied' );
		expect( wrapper.text() ).not.toContain( 'neowiki-schema-editor-controlled-help' );
	} );

	it( 'names its checkbox by the label alone', async () => {
		const wrapper = await mountInput( true );

		expect( accessibleName( checkbox( wrapper ).element ) ).toBe( 'neowiki-schema-editor-controlled' );
	} );

	it( 'gives its checkbox the explanation too, for screen readers', async () => {
		const wrapper = await mountInput( true );

		expect( fieldDescription( wrapper ) ).toContain( 'neowiki-schema-editor-controlled-info' );
	} );

	it( 'offers its explanation behind an info button, also to a user without the right', async () => {
		const wrapper = await mountInput( false );

		expect( offeredInfo( wrapper ) ).toEqual( [
			{ name: 'neowiki-schema-editor-controlled-info-label', text: 'neowiki-schema-editor-controlled-info' },
		] );
	} );

} );
