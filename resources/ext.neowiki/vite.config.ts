import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { resourceLoaderModules } from './resourceLoaderModules';

const READING_MODULE = 'ext.neowiki';
const EDITING_MODULE = 'ext.neowiki.editing';
const PAGES_MODULE = 'ext.neowiki.pages';
const MODEL_BUNDLES_MODULE = 'ext.neowiki.modelBundles';

// Named after the ResourceLoader modules they build, each depending on those before it.
const entries: Record<string, string> = {
	[ READING_MODULE ]: 'src/public-api.ts',
	[ EDITING_MODULE ]: 'src/editing.ts',
	[ PAGES_MODULE ]: 'src/pages.ts',
	[ MODEL_BUNDLES_MODULE ]: 'modelBundles/src/modelBundles.ts',
};

const readingModule = JSON.parse(
	// eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path within the repository
	readFileSync( new URL( '../../extension.json', import.meta.url ), 'utf8' ),
).ResourceModules[ READING_MODULE ];

export default defineConfig( {
	plugins: [
		vue(),
		resourceLoaderModules( {
			codexComponents: readingModule.codexComponents,
			icons: readingModule.packageFiles.find( ( file: { name?: string } ) => file.name === 'icons.json' ).callbackParam,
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
