import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Component, h } from 'vue';
import { mount } from '@vue/test-utils';
import * as publicApi from '@/public-api';
import TextInput from '@/components/Value/TextInput.vue';
import { PropertyDefinitionList } from '@/domain/PropertyDefinitionList.ts';
import { newTextProperty } from '@/domain/propertyTypes/Text.ts';
import { newSchema } from '@/TestHelpers.ts';
import { createTestWrapper, lazyComponentsRendered, setupMwMock } from './VueTestHelpers.ts';

vi.mock( '@/neowiki', () => ( {} ) );

const redHerbResources = resolve( process.cwd(), '../../tests/RedHerb/resources' );

function namesRedHerbUses(): string[] {
	const sources = readdirSync( redHerbResources, { recursive: true, encoding: 'utf8' } )
		.filter( ( file ) => file.endsWith( '.js' ) || file.endsWith( '.vue' ) )
		// eslint-disable-next-line security/detect-non-literal-fs-filename -- RedHerb's own files, listed above
		.map( ( file ) => readFileSync( resolve( redHerbResources, file ), 'utf8' ) )
		.join( '\n' );

	return [ ...new Set( Array.from( sources.matchAll( /\bnw\.(\w+)/g ), ( match ) => match[ 1 ] ) ) ];
}

// A lazily loaded component hands the ref its parent holds on it to the component it loads: mounted as the root, it
// would leave the test wrapper without a component.
function hosted( component: Component, props: Record<string, unknown> = {} ): Component {
	return { render: () => h( component, props ) };
}

describe( 'public API', () => {

	it( 'exports every name RedHerb uses', () => {
		const missing = namesRedHerbUses().filter( ( name ) => !( name in publicApi ) );

		expect( missing ).toEqual( [] );
	} );

	it( 'renders the Subject editor it exports once the editing code has loaded', async () => {
		setupMwMock();
		const schema = newSchema( { properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Founded by' } ) ] ) } );

		const wrapper = createTestWrapper( hosted( publicApi.SubjectEditor, { statements: schema.blankStatements(), schema } ), {} );
		await lazyComponentsRendered();

		expect( wrapper.findComponent( TextInput ).props( 'label' ) ).toBe( 'Founded by' );
	} );

} );

describe( 'public API without the editing code', () => {

	it.each( [
		[ 'SubjectEditor', '@/components/SubjectEditor/SubjectEditor.vue' ],
		[ 'SubjectEditorDialog', '@/components/SubjectEditor/SubjectEditorDialog.vue' ],
	] as const )( 'tells the viewer to reload the page when its %s renders', async ( exportName, file ) => {
		setupMwMock();
		vi.resetModules();
		vi.doMock( file, () => {
			throw new Error( 'ext.neowiki.editing failed to load' );
		} );
		onTestFinished( () => vi.doUnmock( file ) );
		const freshApi = await import( '@/public-api' );

		// Without a handler, Vue's development build throws a loader's error, where its production build only logs it.
		mount( hosted( freshApi[ exportName ] ), { global: { config: { errorHandler: () => undefined } } } );
		await lazyComponentsRendered();

		expect( mw.notify ).toHaveBeenCalledWith( 'neowiki-editor-load-error', expect.objectContaining( { type: 'error' } ) );
	} );

} );
