import { afterEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import EditorOpeningBar from '@/components/common/EditorOpeningBar.vue';
import { accessibleName, createI18nMock, holdAnotherEditorOpening } from '../../VueTestHelpers.ts';

enableAutoUnmount( afterEach );

describe( 'EditorOpeningBar', () => {

	function mountBar(): void {
		mount( EditorOpeningBar, { attachTo: document.body, global: { mocks: { $i18n: createI18nMock() } } } );
	}

	function progressBarNames(): string[] {
		return Array.from( document.querySelectorAll( '[role="progressbar"]' ) ).map( accessibleName );
	}

	it( 'shows a progress bar while an editor is opening', async () => {
		mountBar();

		holdAnotherEditorOpening();
		await nextTick();

		expect( progressBarNames() ).toEqual( [ 'neowiki-editor-opening' ] );
	} );

	it( 'shows no progress bar while no editor is opening', () => {
		mountBar();

		expect( progressBarNames() ).toEqual( [] );
	} );

} );
