// @vitest-environment node
/* eslint-disable security/detect-non-literal-fs-filename -- the paths are the test's own temporary directory */
import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import type { Rollup } from 'vite';
import { resourceLoaderModules } from '../resourceLoaderModules';

const BASE = 'ext.neowiki';
const EDITING = 'ext.neowiki.editing';
const PAGES = 'ext.neowiki.pages';
const LATER = 'ext.neowiki.later';
const ENTRIES = { [ BASE ]: 'base.ts', [ EDITING ]: 'editing.ts' };
const EDITOR_TITLE = 'neowiki-editor-title';

const SOURCES = {
	'base.ts': `
		import { CdxButton } from '@wikimedia/codex';
		import { store } from './store';
		export function baseButton() { return CdxButton; }
		export function countUp() { store.count++; }
		export function openEditor() { return import( './Editor' ).then( ( editor ) => editor.editorButton() ); }
		export function editorCount() { return import( './Editor' ).then( ( editor ) => editor.count() ); }
	`,
	'Editor.ts': `
		import { CdxButton } from '@wikimedia/codex';
		import { store } from './store';
		export function editorButton() { return CdxButton; }
		export function count() { return store.count; }
	`,
	'store.ts': 'export const store = { count: 0 };',
	'editing.ts': "export * from './Editor';",
};

interface BuiltModules {
	[ moduleName: string ]: string;
}

let directories: string[] = [];

afterEach( () => {
	directories.forEach( ( directory ) => rmSync( directory, { recursive: true, force: true } ) );
	directories = [];
} );

async function buildModules(
	sources: Record<string, string>,
	{
		entries = ENTRIES,
		codex = { components: [ 'CdxButton' ], icons: [] },
		messages = {},
		rootThroughSymlink = false,
		minify = false,
	}: {
		entries?: Record<string, string>;
		codex?: { components: string[]; icons: string[] };
		messages?: Record<string, string[]>;
		rootThroughSymlink?: boolean;
		minify?: boolean;
	} = {},
): Promise<BuiltModules> {
	const root = mkdtempSync( join( tmpdir(), 'resource-loader-modules-' ) );
	directories.push( root );
	// Resolves packages such as Codex as the real build does.
	symlinkSync( fileURLToPath( new URL( '../node_modules', import.meta.url ) ), join( root, 'node_modules' ) );
	Object.entries( sources ).forEach( ( [ file, source ] ) => writeFileSync( join( root, file ), source ) );

	const output = await build( {
		root: rootThroughSymlink ? symlinkTo( root ) : root,
		configFile: false,
		logLevel: 'silent',
		plugins: [ resourceLoaderModules( {
			codexComponents: codex.components,
			icons: codex.icons,
			messages,
			messageKeys: [ EDITOR_TITLE ],
		} ) ],
		build: {
			write: false,
			minify,
			lib: {
				entry: entries,
				fileName: ( _format, entryName ) => `${ entryName }.js`,
				formats: [ 'cjs' ],
			},
		},
	} ) as Rollup.RollupOutput[];

	const chunks = output.flatMap( ( result ) => result.output )
		.filter( ( file ): file is Rollup.OutputChunk => file.type === 'chunk' );

	return Object.fromEntries( chunks.map( ( chunk ) => [ chunk.fileName.replace( /\.js$/, '' ), chunk.code ] ) );
}

function symlinkTo( directory: string ): string {
	const link = join( mkdtempSync( join( tmpdir(), 'resource-loader-modules-link-' ) ), 'root' );
	directories.push( dirname( link ) );
	symlinkSync( directory, link );
	return link;
}

let sharedBuild: Promise<BuiltModules> | undefined;
let sharedBuildWithLaterEntry: Promise<BuiltModules> | undefined;
let sharedBuildWithPages: Promise<BuiltModules> | undefined;

// One build serves every test of SOURCES: building is the slow part, and each test runs the result afresh.
function sourcesBuilt(): Promise<BuiltModules> {
	sharedBuild ??= buildModules( SOURCES );
	return sharedBuild;
}

// Base code imports the editor and a page lazily, each held by a module of its own, and the editor imports the page
// lazily too.
function sourcesWithPagesBuilt(): Promise<BuiltModules> {
	sharedBuildWithPages ??= buildModules(
		{
			...SOURCES,
			'base.ts': `${ SOURCES[ 'base.ts' ] }
				export function openPage() { return import( './Page' ).then( ( page ) => page.pageName() ); }
			`,
			'Editor.ts': `${ SOURCES[ 'Editor.ts' ] }
				export function openPage() { return import( './Page' ).then( ( page ) => page.pageName() ); }
			`,
			'Page.ts': "import { store } from './store'; export function pageName() { return 'Page ' + store.count; }",
			'pages.ts': "export * from './Page';",
		},
		{ entries: { ...ENTRIES, [ PAGES ]: 'pages.ts' } },
	);
	return sharedBuildWithPages;
}

function sourcesWithLaterEntryBuilt(): Promise<BuiltModules> {
	sharedBuildWithLaterEntry ??= buildModules(
		{
			...SOURCES,
			'later.ts': `
				import { store } from './store';
				import { laterOnly } from './laterOnly';
				export function count() { return store.count + laterOnly; }
				export function openEditor() { return import( './Editor' ).then( ( editor ) => editor.editorButton() ); }
			`,
			'laterOnly.ts': 'export const laterOnly = 0;',
		},
		{ entries: { ...ENTRIES, [ LATER ]: 'later.ts' } },
	);
	return sharedBuildWithLaterEntry;
}

/**
 * Runs built modules as ResourceLoader would: only the base module's CodexModule bundles Codex and its icons. A module
 * requires the modules it depends on by name as it runs; any other module must have loaded already.
 */
function inResourceLoader( modules: BuiltModules ): { require: ( name: string ) => any; loaded: string[] } {
	const exportsByModule = new Map<string, unknown>();
	const loaded: string[] = [];
	let running = 0;

	function codexCopyOf( moduleName: string ): object {
		return new Proxy( {}, { get: ( _target, component ) => ( { component, copyOf: moduleName } ) } );
	}

	function requireLoaded( moduleName: string ): unknown {
		if ( running === 0 && !exportsByModule.has( moduleName ) ) {
			throw new Error( `${ moduleName } is not loaded` );
		}

		return load( moduleName );
	}

	function load( moduleName: string ): any {
		if ( !( moduleName in modules ) ) {
			throw new Error( `Unknown module ${ moduleName }` );
		}

		if ( !exportsByModule.has( moduleName ) ) {
			loaded.push( moduleName );
			const module = { exports: {} };
			const files: Record<string, unknown> = moduleName === BASE ? {
				'../../../codex.js': codexCopyOf( moduleName ),
				'../../../icons.json': codexCopyOf( moduleName ),
			} : {};
			const requireInModule = ( id: string ): unknown => id in files ? files[ id ] : requireLoaded( id );
			running++;
			try {
				// eslint-disable-next-line no-new-func -- running built code is what the test is about
				new Function( 'require', 'module', 'exports', 'mw', modules[ moduleName ] )(
					requireInModule, module, module.exports, mw,
				);
			} finally {
				running--;
			}
			exportsByModule.set( moduleName, module.exports );
		}

		return exportsByModule.get( moduleName );
	}

	const mw = {
		loader: {
			using: ( moduleName: string ) => Promise.resolve().then( () => {
				load( moduleName );
				return requireLoaded;
			} ),
		},
	};

	return { require: load, loaded };
}

describe( 'resourceLoaderModules', () => {

	it( 'runs the base module without loading the editing one', async () => {
		const resourceLoader = inResourceLoader( await sourcesBuilt() );

		resourceLoader.require( BASE );

		expect( resourceLoader.loaded ).toEqual( [ BASE ] );
	} );

	it( 'loads the editing module when base code first imports editor code', async () => {
		const resourceLoader = inResourceLoader( await sourcesBuilt() );

		await resourceLoader.require( BASE ).openEditor();

		expect( resourceLoader.loaded ).toEqual( [ BASE, EDITING ] );
	} );

	it( 'gives editor code the Codex copy of the base module', async () => {
		const resourceLoader = inResourceLoader( await sourcesBuilt() );

		const editorButton = await resourceLoader.require( BASE ).openEditor();

		expect( editorButton ).toEqual( { component: 'CdxButton', copyOf: BASE } );
	} );

	it( 'gives editor code the base module\'s icons, though no base code uses one', async () => {
		const sources = {
			...SOURCES,
			'Editor.ts': "import { cdxIconAdd } from '@wikimedia/codex-icons'; export function editorButton() { return cdxIconAdd; }",
		};
		const resourceLoader = inResourceLoader(
			await buildModules( sources, { codex: { components: [ 'CdxButton' ], icons: [ 'cdxIconAdd' ] } } ),
		);

		expect( await resourceLoader.require( BASE ).openEditor() ).toEqual( { component: 'cdxIconAdd', copyOf: BASE } );
	} );

	it( 'refuses a Codex component the base module does not list', async () => {
		const sources = { ...SOURCES, 'store.ts': "export { CdxDialog as store } from '@wikimedia/codex';" };

		await expect( buildModules( sources ) ).rejects.toThrow( /CdxDialog/ );
	} );

	it( 'refuses an icon the base module does not list', async () => {
		const sources = { ...SOURCES, 'store.ts': "export { cdxIconEdit as store } from '@wikimedia/codex-icons';" };

		await expect( buildModules( sources, { codex: { components: [ 'CdxButton' ], icons: [ 'cdxIconAdd' ] } } ) )
			.rejects.toThrow( /cdxIconEdit/ );
	} );

	it( 'accepts an icon the base module lists', async () => {
		const sources = { ...SOURCES, 'store.ts': "export { cdxIconAdd as store } from '@wikimedia/codex-icons';" };

		await expect( buildModules( sources, { codex: { components: [ 'CdxButton' ], icons: [ 'cdxIconAdd' ] } } ) )
			.resolves.toBeDefined();
	} );

	describe( 'messages', () => {

		const usesEditorTitle = `export function title() { return mw.msg( '${ EDITOR_TITLE }' ); }`;
		const putsTogetherEditorKey = 'export function heading( part ) { return mw.msg( `neowiki-editor-${ part }` ); }';

		function withCode( sources: Record<string, string>, file: string, code: string ): Record<string, string> {
			return { ...sources, [ file ]: `${ sources[ file ] }\n${ code }` };
		}

		const editorUsingTitle = withCode( SOURCES, 'Editor.ts', usesEditorTitle );

		async function buildError( sources: Record<string, string>, messages: Record<string, string[]> ): Promise<string> {
			const error: Error = await buildModules( sources, { messages } ).catch( ( caught ) => caught );

			return error.message;
		}

		it( 'accepts editor code that uses a message its own module lists', async () => {
			await expect( buildModules( editorUsingTitle, { messages: { [ BASE ]: [], [ EDITING ]: [ EDITOR_TITLE ] } } ) )
				.resolves.toBeDefined();
		} );

		it( 'refuses editor code that uses a message neither its module nor one before it lists, naming the module', async () => {
			const error = await buildError( editorUsingTitle, { [ BASE ]: [], [ EDITING ]: [] } );

			expect( error ).toContain( 'Editor.ts' );
			expect( error ).toContain( EDITOR_TITLE );
			expect( error ).toContain( EDITING );
		} );

		it( 'accepts code that uses a message an earlier module lists and uses too', async () => {
			const sources = withCode( editorUsingTitle, 'store.ts', usesEditorTitle );

			await expect( buildModules( sources, { messages: { [ BASE ]: [ EDITOR_TITLE ], [ EDITING ]: [] } } ) )
				.resolves.toBeDefined();
		} );

		it( 'refuses base code that uses a message only a later module lists', async () => {
			const sources = withCode( editorUsingTitle, 'store.ts', usesEditorTitle );

			const error = await buildError( sources, { [ BASE ]: [], [ EDITING ]: [ EDITOR_TITLE ] } );

			expect( error ).toContain( 'store.ts' );
			expect( error ).toContain( EDITOR_TITLE );
		} );

		// Its readers would download a message that only the editors show.
		it( 'refuses a module that lists a message its own code does not use, naming them both', async () => {
			const error = await buildError( editorUsingTitle, { [ BASE ]: [ EDITOR_TITLE ], [ EDITING ]: [] } );

			expect( error ).toContain( BASE );
			expect( error ).toContain( EDITOR_TITLE );
		} );

		it( 'refuses base code that puts together the key of a message only a later module lists', async () => {
			const sources = withCode( editorUsingTitle, 'store.ts', putsTogetherEditorKey );

			const error = await buildError( sources, { [ BASE ]: [], [ EDITING ]: [ EDITOR_TITLE ] } );

			expect( error ).toContain( 'store.ts' );
			expect( error ).toContain( EDITOR_TITLE );
		} );

		it( 'accepts a module that lists a message whose key its code puts together', async () => {
			const sources = withCode( SOURCES, 'store.ts', putsTogetherEditorKey );

			await expect( buildModules( sources, { messages: { [ BASE ]: [ EDITOR_TITLE ], [ EDITING ]: [] } } ) )
				.resolves.toBeDefined();
		} );

	} );

	it( 'refuses base code that statically imports what it imports lazily, naming the imports that do', async () => {
		const sources = {
			...SOURCES,
			'store.ts': "export { count as store } from './Editor';",
			'Editor.ts': 'export function editorButton() { return null; } export function count() { return 0; }',
		};

		const error: Error = await buildModules( sources ).catch( ( caught ) => caught );

		expect( error.message ).toContain( 'store.ts' );
		expect( error.message ).toContain( 'Editor.ts' );
	} );

	it( 'builds the same modules from a root reached through a symbolic link', async () => {
		const modules = await buildModules( SOURCES, { rootThroughSymlink: true } );

		expect( Object.keys( modules ).sort() ).toEqual( [ EDITING, BASE ].sort() );
	} );

	it( 'refuses to run the editing module of another build than the base module\'s', async () => {
		const otherBuild = await buildModules( SOURCES, { minify: true } );
		const resourceLoader = inResourceLoader( { ...await sourcesBuilt(), [ EDITING ]: otherBuild[ EDITING ] } );

		await expect( resourceLoader.require( BASE ).openEditor() ).rejects.toThrow( /reload/ );
	} );

	it( 'loads the module whose entry holds what base code first imports lazily', async () => {
		const resourceLoader = inResourceLoader( await sourcesWithPagesBuilt() );

		await resourceLoader.require( BASE ).openPage();

		expect( resourceLoader.loaded ).toEqual( [ BASE, PAGES ] );
	} );

	it( 'loads the module whose entry holds what editor code imports lazily', async () => {
		const resourceLoader = inResourceLoader( await sourcesWithPagesBuilt() );

		await resourceLoader.require( EDITING ).openPage();

		expect( resourceLoader.loaded ).toContain( PAGES );
	} );

	it( 'refuses base code that imports lazily what no entry holds, naming it', async () => {
		const sources = { ...SOURCES, 'editing.ts': 'export {};' };

		await expect( buildModules( sources ) ).rejects.toThrow( /Editor\.ts/ );
	} );

	it( 'refuses editor code that imports lazily what no entry holds, naming it', async () => {
		const sources = {
			...SOURCES,
			'Editor.ts': `${ SOURCES[ 'Editor.ts' ] } export function openPart() { return import( './EditorPart' ); }`,
			'EditorPart.ts': 'export const part = 1;',
		};

		await expect( buildModules( sources ) ).rejects.toThrow( /EditorPart\.ts/ );
	} );

	it( 'builds a later entry into its own module, which requires only the modules holding what it imports', async () => {
		const resourceLoader = inResourceLoader( await sourcesWithLaterEntryBuilt() );

		resourceLoader.require( LATER );

		expect( resourceLoader.loaded ).toEqual( [ LATER, BASE ] );
	} );

	it( 'leaves to an earlier module what a later entry imports from it lazily', async () => {
		const resourceLoader = inResourceLoader( await sourcesWithLaterEntryBuilt() );

		await resourceLoader.require( LATER ).openEditor();

		expect( resourceLoader.loaded ).toEqual( [ LATER, BASE, EDITING ] );
	} );

} );
