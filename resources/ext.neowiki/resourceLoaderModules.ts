import { createHash } from 'node:crypto';
import { relative, resolve } from 'node:path';
import type { LibraryOptions, Plugin, Rollup } from 'vite';

interface Options {
	/** What the first module's CodexModule bundles. */
	codexComponents: string[];
	icons: string[];
	/** By module name, the messages each module lists. */
	messages: Record<string, string[]>;
	/** The extension's message keys, by which the build tells a message from any other string in the code. */
	messageKeys: string[];
}

/**
 * Builds the frontend as ResourceLoader modules, one per build.lib entry and named like it, each depending on the
 * entries before it. The first holds what its entry imports statically; each later module, what its entry imports
 * statically that no module before it holds. What any of them imports lazily comes with the module whose entry imports
 * it, which loads on the first import().
 *
 * All use the Codex copy the first module's CodexModule bundles: Codex components reach each other through injection
 * keys, which a second copy would not share.
 *
 * Each module lists the messages its code uses, and its code uses only messages that it or a module before it lists,
 * so a reader downloads only the messages of the modules their page loads. The build sees a message by its key written
 * out in the code. Where the code puts a key together, as in `neowiki-field-${ code }`, the part written out before the
 * rest counts as a use of every message whose key starts with it.
 */
export function resourceLoaderModules( options: Options ): Plugin {
	let root = '';
	let modules: { name: string; entry: string }[] = [];
	let codexModuleId = '';
	let iconsModuleId = '';
	let moduleOf = new Map<string, string>();

	return {
		name: 'resource-loader-modules',
		apply: 'build',
		// Ahead of Vite's resolver, which would bundle the libraries ResourceLoader provides.
		enforce: 'pre',

		config: () => ( {
			build: {
				rollupOptions: {
					// An entry's module also exports what other modules import from it.
					preserveEntrySignatures: 'allow-extension',
					output: {
						manualChunks: ( id: string ) => moduleOf.get( id ),
						minifyInternalExports: true,
					},
				},
			},
		} ),

		configResolved( config ) {
			root = config.root;
			const entries = ( config.build.lib as LibraryOptions ).entry as Record<string, string>;
			modules = Object.entries( entries ).map( ( [ name, entry ] ) => ( { name, entry: resolve( root, entry ) } ) );
			// Named after what an import missing from them must be added to.
			codexModuleId = `\0extension.json ${ modules[ 0 ].name } codexComponents`;
			iconsModuleId = `\0extension.json ${ modules[ 0 ].name } icons`;
		},

		resolveId( source ) {
			if ( source === '@wikimedia/codex' ) {
				return codexModuleId;
			}

			if ( source === '@wikimedia/codex-icons' ) {
				return iconsModuleId;
			}

			return null;
		},

		load( id ) {
			if ( id === codexModuleId ) {
				return namedExportsOf( '../../../codex.js', options.codexComponents );
			}

			if ( id === iconsModuleId ) {
				return namedExportsOf( '../../../icons.json', options.icons );
			}

			return null;
		},

		async buildEnd( error ) {
			if ( error !== undefined ) {
				return;
			}

			// Module ids are as Rollup resolved them, which a path given through a symbolic link is not.
			const [ first, ...later ] = await Promise.all( modules.map( async ( module ) => (
				{ name: module.name, entry: ( await this.resolve( module.entry ) )!.id }
			) ) );
			const staticImportsOf = ( id: string ): readonly string[] => this.getModuleInfo( id )!.importedIds;
			const lazyImportsOf = ( id: string ): readonly string[] => this.getModuleInfo( id )!.dynamicallyImportedIds;

			// Only the first module's CodexModule holds the files these require.
			moduleOf = new Map( [ [ codexModuleId, first.name ], [ iconsModuleId, first.name ] ] );
			const importerOf = importersFrom( first.entry, staticImportsOf, moduleOf );
			const firstIds = [ ...importerOf.keys() ];
			firstIds.forEach( ( id ) => moduleOf.set( id, first.name ) );

			const lazyInFirst = firstIds.find( ( id ) => this.getModuleInfo( id )!.dynamicImporters
				.some( ( importer ) => moduleOf.get( importer ) === first.name ) );

			if ( lazyInFirst !== undefined ) {
				const chain = importChain( lazyInFirst, importerOf ).map( ( id ) => relative( root, id ) ).join( ' → ' );
				this.error( `${ first.name } imports lazily what it also imports statically, through ${ chain }. ` +
					'Import it lazily there too, or its module loads for readers who never need it.' );
			}

			const heldIds = [ ...firstIds ];
			later.forEach( ( module ) => importersFrom( module.entry, staticImportsOf, moduleOf ).forEach( ( _importer, id ) => {
				moduleOf.set( id, module.name );
				heldIds.push( id );
			} ) );

			heldIds.forEach( ( id ) => {
				const unheld = lazyImportsOf( id ).find( ( lazy ) => !moduleOf.has( lazy ) );

				if ( unheld !== undefined ) {
					this.error( `${ relative( root, id ) } imports ${ relative( root, unheld ) } lazily, but no module's ` +
						'entry imports it. Import it from the entry of the module it should come with.' );
				}
			} );

			// The core messages a module lists count too, such as the label of a cancel button.
			const messageKeys = [ ...new Set( [ ...options.messageKeys, ...Object.values( options.messages ).flat() ] ) ];
			const moduleNames = modules.map( ( module ) => module.name );
			const usedBy = new Map<string, Set<string>>( moduleNames.map( ( name ) => [ name, new Set() ] ) );

			heldIds.forEach( ( id ) => {
				const module = moduleOf.get( id )!;
				const listed = new Set( moduleNames.slice( 0, moduleNames.indexOf( module ) + 1 )
					.flatMap( ( name ) => options.messages[ name ] ?? [] ) );
				const used = messagesIn( this.getModuleInfo( id )?.code ?? '', messageKeys );
				const unlisted = used.find( ( key ) => !listed.has( key ) );

				used.forEach( ( key ) => usedBy.get( module )!.add( key ) );

				if ( unlisted !== undefined ) {
					this.error( `${ relative( root, id.split( '?' )[ 0 ] ) } uses the message ${ unlisted }, which neither ` +
						`${ module } nor a module before it lists. Add it to the messages of ${ module }.` );
				}
			} );

			moduleNames.forEach( ( name ) => {
				const unused = ( options.messages[ name ] ?? [] ).find( ( key ) => !usedBy.get( name )!.has( key ) );

				if ( unused !== undefined ) {
					this.error( `${ name } lists the message ${ unused }, which its code does not use. Move it to the ` +
						'module whose code uses it, or drop it.' );
				}
			} );
		},

		// Rollup calls this only for an import() across chunks, and so across ResourceLoader modules.
		renderDynamicImport( { targetChunk } ) {
			if ( targetChunk === null ) {
				return null;
			}

			// The comma drops the import's own path. Promise.resolve() gives what import() gives, not mw.loader's jQuery
			// promise.
			return {
				left: '( ',
				right: `, Promise.resolve( mw.loader.using( '${ targetChunk.name }' ).then( function ( require ) { ` +
					`return require( '${ targetChunk.name }' ); } ) ) )`,
			};
		},

		// ResourceLoader serves a module's current code whatever version is asked for, so a page holding the first
		// module from before an upgrade can get a later one from the new build, which names the first's code otherwise.
		intro( chunk ) {
			const first = modules[ 0 ].name;

			return chunk.name === first ? '' : `if ( require( '${ first }' ).neoWikiBuild !== '${ BUILD_ID_PLACEHOLDER }' ) { ` +
				`throw new Error( '${ chunk.name } comes from another build of NeoWiki than ${ first }: reload the page.' ); }`;
		},

		outro( chunk ) {
			return chunk.name === modules[ 0 ].name ? `exports.neoWikiBuild = '${ BUILD_ID_PLACEHOLDER }';` : '';
		},

		renderChunk( code, _chunk, _options, { chunks } ) {
			return {
				code: Object.values( chunks ).reduce(
					( rendered, module ) => rendered.split( `require('./${ module.fileName }')` ).join( `require( '${ module.name }' )` ),
					code,
				),
				map: null,
			};
		},

		// What ships decides the id: the modules name each other's code by what the bundler and minifier make of the
		// sources. The id is as long as its placeholder, which keeps the source maps true.
		generateBundle( _options, bundle ) {
			const chunks = Object.values( bundle ).filter( ( file ): file is Rollup.OutputChunk => file.type === 'chunk' );
			const id = createHash( 'sha256' ).update( chunks.map( ( chunk ) => chunk.code ).sort().join( '\0' ) )
				.digest( 'hex' ).slice( 0, BUILD_ID_PLACEHOLDER.length );

			chunks.forEach( ( chunk ) => {
				chunk.code = chunk.code.split( BUILD_ID_PLACEHOLDER ).join( id );
			} );
		},
	};
}

const BUILD_ID_PLACEHOLDER = 'neowiki-build-id';

function messagesIn( code: string, messageKeys: string[] ): string[] {
	const literals = new Set( [ ...code.matchAll( /["'`]([\w.-]+)["'`]/g ) ].map( ( match ) => match[ 1 ] ) );
	const prefixes = [ ...code.matchAll( /`([\w.-]+-)\$\{|["']([\w.-]+-)["']\s*\+/g ) ]
		.map( ( match ) => match[ 1 ] ?? match[ 2 ] );

	return messageKeys.filter( ( key ) => literals.has( key ) || prefixes.some( ( prefix ) => key.startsWith( prefix ) ) );
}

/**
 * The library ResourceLoader bundles holds only the names listed for it, so the build refuses an import of any other.
 */
function namedExportsOf( file: string, names: string[] ): string {
	return [
		`const library = require( '${ file }' );`,
		...names.map( ( name ) => `export const ${ name } = library.${ name };` ),
	].join( '\n' );
}

/**
 * Each module the entry reaches through importsOf and no module holds yet, with the module that first imported it.
 */
function importersFrom(
	entry: string,
	importsOf: ( id: string ) => readonly string[],
	moduleOf: Map<string, string>,
): Map<string, string|null> {
	const importerOf = new Map<string, string|null>( moduleOf.has( entry ) ? [] : [ [ entry, null ] ] );
	const queue = [ ...importerOf.keys() ];

	for ( let id = queue.shift(); id !== undefined; id = queue.shift() ) {
		for ( const imported of importsOf( id ) ) {
			if ( !importerOf.has( imported ) && !moduleOf.has( imported ) ) {
				importerOf.set( imported, id );
				queue.push( imported );
			}
		}
	}

	return importerOf;
}

function importChain( id: string, importerOf: Map<string, string|null> ): string[] {
	const importer = importerOf.get( id ) ?? null;

	return importer === null ? [ id ] : [ ...importChain( importer, importerOf ), id ];
}
