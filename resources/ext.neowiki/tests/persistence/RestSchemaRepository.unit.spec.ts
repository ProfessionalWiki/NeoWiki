import { describe, expect, it, vi, type Mock } from 'vitest';
import { RestSchemaRepository } from '@/persistence/RestSchemaRepository.ts';
import { SchemaSerializer } from '@/persistence/SchemaSerializer.ts';
import { SchemaDeserializer } from '@/persistence/SchemaDeserializer.ts';
import type { HttpClient } from '@/infrastructure/HttpClient/HttpClient.ts';
import { PropertyDefinitionList } from '@/domain/PropertyDefinitionList.ts';
import { newNumberProperty } from '@/domain/propertyTypes/Number.ts';
import { newNumberValue } from '@/domain/Value.ts';
import { newSchema } from '@/TestHelpers.ts';

const PLACE_JSON = { schema: { description: 'A place', subjectsAreControlled: true, propertyDefinitions: {} } };

function answering( body: unknown, status = 200 ): Mock {
	return vi.fn( async () => new Response( JSON.stringify( body ), { status } ) );
}

function newRepository( get: Mock ): RestSchemaRepository {
	return newRepositoryUsing( { get } );
}

function newRepositoryUsing( httpClient: { get?: Mock; post?: Mock } ): RestSchemaRepository {
	return new RestSchemaRepository(
		'https://example.com/rest.php',
		httpClient as unknown as HttpClient,
		new SchemaSerializer(),
		new SchemaDeserializer(),
		{ savePage: async () => ( { success: true, message: '' } ) },
	);
}

describe( 'RestSchemaRepository', () => {

	describe( 'findSchema', () => {

		it( 'reads the Schema by its name', async () => {
			const get = answering( PLACE_JSON );

			const schema = await newRepository( get ).findSchema( 'Name/Place' );

			expect( get.mock.calls[ 0 ][ 0 ] ).toBe( 'https://example.com/rest.php/neowiki/v0/schema/Name%2FPlace' );
			expect( schema?.getName() ).toBe( 'Name/Place' );
			expect( schema?.subjectsAreControlled() ).toBe( true );
		} );

		it( 'answers null for a Schema the wiki does not have', async () => {
			expect( await newRepository( answering( { schema: null } ) ).findSchema( 'Nowhere' ) ).toBeNull();
		} );

		it( 'answers null for a malformed Schema', async () => {
			vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
			const malformed = { schema: { propertyDefinitions: { ' ': { type: 'text' } } } };

			expect( await newRepository( answering( malformed ) ).findSchema( 'Place' ) ).toBeNull();
		} );

		it( 'answers null where the server refuses the name, as Apache does by default for one with a slash', async () => {
			expect( await newRepository( answering( {}, 404 ) ).findSchema( 'Exhibitions/2024' ) ).toBeNull();
		} );

		it( 'rejects when the read fails', async () => {
			await expect( newRepository( answering( {}, 500 ) ).findSchema( 'Place' ) ).rejects.toThrow();
		} );

		it( 'shares one request among reads of a Schema at the same time', async () => {
			const get = answering( PLACE_JSON );
			const repository = newRepository( get );

			await Promise.all( [ repository.findSchema( 'Place' ), repository.findSchema( 'Place' ) ] );

			expect( get ).toHaveBeenCalledTimes( 1 );
		} );

		it( 'reads the Schema again once an earlier read is done', async () => {
			const get = answering( PLACE_JSON );
			const repository = newRepository( get );
			await repository.findSchema( 'Place' );

			await repository.findSchema( 'Place' );

			expect( get ).toHaveBeenCalledTimes( 2 );
		} );

		it( 'joins no read from before a save', async () => {
			const get = vi.fn().mockReturnValue( new Promise( () => {
				// Left in flight.
			} ) );
			const repository = newRepository( get );
			repository.findSchema( 'Place' );
			await repository.saveSchema( newSchema( { title: 'Place' } ) );

			repository.findSchema( 'Place' );

			expect( get ).toHaveBeenCalledTimes( 2 );
		} );

	} );

	describe( 'validateInitialValues', () => {

		const schema = newSchema( {
			title: 'Artwork',
			properties: new PropertyDefinitionList( [
				newNumberProperty( { name: 'Height', maximum: 5, default: newNumberValue( 9 ) } ),
			] ),
		} );

		it( 'sends the Schema and answers the violations the wiki finds', async () => {
			const post = answering( { violations: [ { propertyName: 'Height', code: 'max-value', args: [ 5 ], severity: 'warning' } ] } );

			const violations = await newRepositoryUsing( { post } ).validateInitialValues( schema );

			const [ url, payload ] = post.mock.calls[ 0 ];
			expect( url ).toBe( 'https://example.com/rest.php/neowiki/v0/schema/validate' );
			expect( payload.schema.propertyDefinitions.Height ).toMatchObject( { type: 'number', maximum: 5, default: 9 } );
			expect( violations ).toEqual( [
				{ propertyName: 'Height', code: 'max-value', args: [ 5 ], severity: 'warning', valuePartIndex: null },
			] );
		} );

		it( 'answers no violations when the wiki answers with an error page', async () => {
			const post = vi.fn( async () => new Response( '<html>', { status: 502 } ) );

			expect( await newRepositoryUsing( { post } ).validateInitialValues( schema ) ).toEqual( [] );
		} );

		it( 'answers no violations when the wiki cannot be reached', async () => {
			const post = vi.fn().mockRejectedValue( new Error( 'offline' ) );

			expect( await newRepositoryUsing( { post } ).validateInitialValues( schema ) ).toEqual( [] );
		} );

	} );

} );
