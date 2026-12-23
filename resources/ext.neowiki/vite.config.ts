import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { resourceLoaderModules } from './resourceLoaderModules';

const BASE_MODULE = 'ext.neowiki';
const EDITING_MODULE = 'ext.neowiki.editing';
const PAGES_MODULE = 'ext.neowiki.pages';
const MODEL_BUNDLES_MODULE = 'ext.neowiki.modelBundles';

// Named after the ResourceLoader modules they build, each depending on those before it.
const entries: Record<string, string> = {
	[ BASE_MODULE ]: 'src/public-api.ts',
	[ EDITING_MODULE ]: 'src/editing.ts',
	[ PAGES_MODULE ]: 'src/pages.ts',
	[ MODEL_BUNDLES_MODULE ]: 'modelBundles/src/modelBundles.ts',
};

interface ResourceModule {
	codexComponents?: string[];
	packageFiles?: ( string | { name?: string; callbackParam?: string[] } )[];
	messages?: string[];
}

function repositoryJson<T>( path: string ): T {
	// eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed paths within the repository
	return JSON.parse( readFileSync( new URL( `../../${ path }`, import.meta.url ), 'utf8' ) ) as T;
}

type ExtensionJson = { ResourceModules: Record<string, ResourceModule> };

const resourceModules: Record<string, ResourceModule> = {
	...repositoryJson<ExtensionJson>( 'extension.json' ).ResourceModules,
	...repositoryJson<ExtensionJson>( 'extension-model-bundles.json' ).ResourceModules,
};
const baseModule = resourceModules[ BASE_MODULE ];
const iconsFile = baseModule.packageFiles!.find(
	( file ): file is { name?: string; callbackParam?: string[] } => typeof file !== 'string' && file.name === 'icons.json',
)!;

export default defineConfig( {
	plugins: [
		vue(),
		resourceLoaderModules( {
			codexComponents: baseModule.codexComponents!,
			icons: iconsFile.callbackParam!,
			messages: Object.fromEntries( Object.keys( entries ).map( ( name ) => [ name, resourceModules[ name ].messages ?? [] ] ) ),
			messageKeys: [ 'i18n/en.json', 'i18n/modelBundles/en.json' ]
				.flatMap( ( path ) => Object.keys( repositoryJson<Record<string, unknown>>( path ) ) ),
		} ),
	],
	resolve: {
		alias: {
			'@': fileURLToPath( new URL( './src', import.meta.url ) ),
		},
	},
	build: {
		lib: {
			entry: entries,
			name: 'NeoWiki',
			fileName: ( _format, entryName ) => `${ entryName }.js`,
			formats: [ 'cjs' ],
		},
		rollupOptions: {
			external: [ 'vue', 'pinia', 'neo' ],
			output: {
				globals: {
					pinia: 'Pinia',
					vue: 'Vue',
				},
				format: 'cjs',
				exports: 'named',
				// Each module's styles, named like it. Vite also asks for a name without the entry, only for its folder.
				assetFileNames: ( assetInfo ) => {
					const module = Object.keys( entries ).find( ( name ) => assetInfo.originalFileNames.includes( entries[ name ] ) );
					return module === undefined ? '[name].[ext]' : `${ module }.css`;
				},
				sourcemapBaseUrl: 'http://localhost:8484/extensions/NeoWiki/resources/ext.neowiki/dist/',
			},
		},
		target: 'es2015',
		cssCodeSplit: true,
		sourcemap: true,
		minify: true,
	},
} );
