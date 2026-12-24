import { beforeEach, describe, expect, it } from 'vitest';
import { shallowMount } from '@vue/test-utils';
import { h } from 'vue';
import * as lazyEditors from '@/components/lazyEditors.ts';
import { editorOpening } from '@/presentation/EditorOpening.ts';
import { lazyComponentsRendered, setupMwMock } from '../VueTestHelpers.ts';

describe( 'lazyEditors', () => {

	beforeEach( () => {
		setupMwMock( { functions: [ 'msg', 'notify' ] } );
	} );

	// An editor's code loads once per file, so each editor gets one test.
	it.each( Object.entries( lazyEditors ) )( 'keeps the editor opening while the code of %s loads', async ( _name, editor ) => {
		shallowMount( { render: () => h( editor ) }, {
			global: {
				// The name Vue gives what loads the editor, which renders for a stub to stand in for the editor.
				stubs: { AsyncComponentWrapper: false },
				// The editors' required props are left out.
				config: { warnHandler: () => undefined },
			},
		} );
		const whileLoading = editorOpening.inProgress.value;
		await lazyComponentsRendered();

		expect( whileLoading, 'the opening ended before the code loaded' ).toBe( true );
		expect( editorOpening.inProgress.value, 'the opening outlasted the code' ).toBe( false );
	} );

} );
