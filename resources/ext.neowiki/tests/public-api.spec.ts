import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import * as publicApi from '@/public-api';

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

describe( 'public API', () => {

	it( 'exports every name RedHerb uses', () => {
		const missing = namesRedHerbUses().filter( ( name ) => !( name in publicApi ) );

		expect( missing ).toEqual( [] );
	} );

} );
