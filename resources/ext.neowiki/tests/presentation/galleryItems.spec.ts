import { describe, expect, it } from 'vitest';
import { galleryItemsFromSparqlResults } from '@/presentation/galleryItems';
import type { SparqlResults } from '@/application/SparqlQueryRunner';

function results( vars: string[], ...rows: Record<string, string>[] ): SparqlResults {
	return {
		head: { vars },
		results: {
			bindings: rows.map( ( row ) => Object.fromEntries(
				Object.entries( row ).map( ( [ name, value ] ) => [
					name,
					{ type: value.startsWith( 'http' ) ? 'uri' : 'literal', value },
				] ),
			) ),
		},
	};
}

describe( 'galleryItemsFromSparqlResults', () => {

	it( 'takes each row\'s title and image', () => {
		expect( galleryItemsFromSparqlResults( results(
			[ 'title', 'image' ],
			{ title: 'The Kiss', image: 'https://example.com/kiss.jpg' },
		) ) ).toEqual( [ { title: 'The Kiss', imageUrl: 'https://example.com/kiss.jpg' } ] );
	} );

	it( 'is null when the query does not select a title', () => {
		expect( galleryItemsFromSparqlResults( results( [ 'image' ] ) ) ).toBeNull();
	} );

	it( 'is null when the query does not select an image', () => {
		expect( galleryItemsFromSparqlResults( results( [ 'title' ] ) ) ).toBeNull();
	} );

	it( 'leaves out a row without an image', () => {
		expect( galleryItemsFromSparqlResults( results(
			[ 'title', 'image' ],
			{ title: 'Lost Sketch' },
			{ title: 'The Kiss', image: 'https://example.com/kiss.jpg' },
		) ) ).toEqual( [ { title: 'The Kiss', imageUrl: 'https://example.com/kiss.jpg' } ] );
	} );

	it( 'leaves out a row without a title', () => {
		expect( galleryItemsFromSparqlResults( results(
			[ 'title', 'image' ],
			{ image: 'https://example.com/kiss.jpg' },
		) ) ).toEqual( [] );
	} );

	it( 'takes the page to link to from the page column', () => {
		expect( galleryItemsFromSparqlResults( results(
			[ 'title', 'image', 'page' ],
			{ title: 'The Kiss', image: 'https://example.com/kiss.jpg', page: 'The Kiss (Klimt)' },
		) )?.[ 0 ].pageName ).toBe( 'The Kiss (Klimt)' );
	} );

	it( 'takes the Subject ID from the item column\'s Subject IRI', () => {
		expect( galleryItemsFromSparqlResults( results(
			[ 'item', 'title', 'image' ],
			{ item: 'https://wiki.example/entity/sEpfwJLoABDZ18D', title: 'The Kiss', image: 'https://example.com/kiss.jpg' },
		) )?.[ 0 ].subjectId ).toBe( 'sEpfwJLoABDZ18D' );
	} );

	it( 'takes no Subject ID from an item that is no Subject IRI', () => {
		expect( galleryItemsFromSparqlResults( results(
			[ 'item', 'title', 'image' ],
			{ item: 'https://other.example/thing/1', title: 'The Kiss', image: 'https://example.com/kiss.jpg' },
		) )?.[ 0 ].subjectId ).toBeUndefined();
	} );

	it( 'takes a caption from the caption column', () => {
		expect( galleryItemsFromSparqlResults( results(
			[ 'title', 'image', 'caption' ],
			{ title: 'The Kiss', image: 'https://example.com/kiss.jpg', caption: 'Gustav Klimt, 1908' },
		) )?.[ 0 ].caption ).toBe( 'Gustav Klimt, 1908' );
	} );

} );
