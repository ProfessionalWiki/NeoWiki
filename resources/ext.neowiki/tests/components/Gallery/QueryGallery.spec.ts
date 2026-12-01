import { flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import QueryGallery from '@/components/Gallery/QueryGallery.vue';
import type { SparqlQueryRunner, SparqlResults } from '@/application/SparqlQueryRunner';
import { createI18nMock, setupMwMock } from '../../VueTestHelpers.ts';

const $i18n = createI18nMock();

const QUERY = 'SELECT ?item ?title ?image ?page WHERE { }';

function uri( value: string ): { type: string; value: string } {
	return { type: 'uri', value };
}

function literal( value: string ): { type: string; value: string } {
	return { type: 'literal', value };
}

const twoArtworks: SparqlResults = {
	head: { vars: [ 'item', 'title', 'image', 'page' ] },
	results: {
		bindings: [
			{
				item: uri( 'https://wiki.example/entity/s1demo5sssssss2' ),
				title: literal( 'The Milkmaid' ),
				image: uri( 'https://example.com/milkmaid.jpg' ),
				page: literal( 'The Milkmaid' ),
			},
			{
				item: uri( 'https://wiki.example/entity/s1demo5sssssss3' ),
				title: literal( 'The Night Watch' ),
				image: uri( 'https://example.com/night-watch.jpg' ),
			},
		],
	},
};

describe( 'QueryGallery', () => {

	beforeEach( () => {
		setupMwMock( { functions: [ 'message', 'msg', 'config', 'language' ] } );
		( globalThis as any ).mw.util = {
			getUrl: vi.fn( ( title: string ) => `/wiki/${ title }` ),
		};
	} );

	function runnerAnswering( results: SparqlResults ): SparqlQueryRunner & { run: ReturnType<typeof vi.fn> } {
		return { run: vi.fn().mockResolvedValue( results ) };
	}

	async function mountGallery( queryRunner: SparqlQueryRunner, size?: number ): Promise<VueWrapper> {
		const wrapper = mount( QueryGallery, {
			props: { query: QUERY, queryRunner, size },
			global: { mocks: { $i18n } },
		} );
		await flushPromises();
		return wrapper;
	}

	it( 'runs its query', async () => {
		const runner = runnerAnswering( twoArtworks );

		await mountGallery( runner );

		expect( runner.run ).toHaveBeenCalledWith( QUERY );
	} );

	it( 'shows an image for each result', async () => {
		const wrapper = await mountGallery( runnerAnswering( twoArtworks ) );

		expect( wrapper.findAll( '.ext-neowiki-gallery__image' ).map( ( img ) => img.attributes( 'src' ) ) )
			.toEqual( [ 'https://example.com/milkmaid.jpg', 'https://example.com/night-watch.jpg' ] );
	} );

	it( 'gives each image its title as alternative text', async () => {
		const wrapper = await mountGallery( runnerAnswering( twoArtworks ) );

		expect( wrapper.find( '.ext-neowiki-gallery__image' ).attributes( 'alt' ) ).toBe( 'The Milkmaid' );
	} );

	it( 'links a title to the page the result names', async () => {
		const wrapper = await mountGallery( runnerAnswering( twoArtworks ) );

		const link = wrapper.findAll( '.ext-neowiki-gallery__title a' )[ 0 ];
		expect( link.text() ).toBe( 'The Milkmaid' );
		expect( link.attributes( 'href' ) ).toBe( '/wiki/The Milkmaid' );
	} );

	it( 'links a title to its Subject when the result names no page', async () => {
		const wrapper = await mountGallery( runnerAnswering( twoArtworks ) );

		expect( wrapper.findAll( '.ext-neowiki-gallery__title a' )[ 1 ].attributes( 'href' ) )
			.toBe( '/wiki/Special:Subject/s1demo5sssssss3' );
	} );

	it( 'shows an unlinked title when the result names neither page nor Subject', async () => {
		const wrapper = await mountGallery( runnerAnswering( {
			head: { vars: [ 'title', 'image' ] },
			results: { bindings: [ { title: literal( 'Lone' ), image: uri( 'https://example.com/lone.jpg' ) } ] },
		} ) );

		expect( wrapper.find( '.ext-neowiki-gallery__title' ).text() ).toBe( 'Lone' );
		expect( wrapper.find( '.ext-neowiki-gallery__title a' ).exists() ).toBe( false );
	} );

	it( 'shows a caption below the title', async () => {
		const wrapper = await mountGallery( runnerAnswering( {
			head: { vars: [ 'title', 'image', 'caption' ] },
			results: { bindings: [ {
				title: literal( 'The Kiss' ),
				image: uri( 'https://example.com/kiss.jpg' ),
				caption: literal( 'Gustav Klimt, 1908' ),
			} ] },
		} ) );

		expect( wrapper.find( '.ext-neowiki-gallery__caption' ).text() ).toBe( 'Gustav Klimt, 1908' );
	} );

	it( 'says so when the query finds nothing', async () => {
		const wrapper = await mountGallery( runnerAnswering( {
			head: { vars: [ 'title', 'image' ] },
			results: { bindings: [] },
		} ) );

		expect( wrapper.find( '.ext-neowiki-gallery__empty' ).text() ).toBe( 'neowiki-gallery-empty' );
		expect( wrapper.find( '.ext-neowiki-gallery__grid' ).exists() ).toBe( false );
	} );

	it( 'says which columns are missing when the query selects no title or image', async () => {
		const wrapper = await mountGallery( runnerAnswering( {
			head: { vars: [ 'item' ] },
			results: { bindings: [] },
		} ) );

		expect( wrapper.find( '.ext-neowiki-gallery__error' ).text() ).toBe( 'neowiki-gallery-error-missing-columns' );
	} );

	it( 'sizes its thumbnails to the size it is given', async () => {
		const wrapper = await mountGallery( runnerAnswering( twoArtworks ), 240 );

		expect( ( wrapper.element as HTMLElement ).style.getPropertyValue( '--ext-neowiki-gallery-size' ) ).toBe( '240px' );
	} );

	it( 'leaves its thumbnails at the default size when given none', async () => {
		const wrapper = await mountGallery( runnerAnswering( twoArtworks ) );

		expect( ( wrapper.element as HTMLElement ).style.getPropertyValue( '--ext-neowiki-gallery-size' ) ).toBe( '' );
	} );

	it( 'shows why a query failed', async () => {
		vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
		const runner = { run: vi.fn().mockRejectedValue( new Error( 'Parse error at line 1' ) ) };

		const wrapper = await mountGallery( runner );

		expect( wrapper.find( '.ext-neowiki-gallery__error' ).text() )
			.toBe( 'neowiki-gallery-error-query-failedParse error at line 1' );
	} );

} );
