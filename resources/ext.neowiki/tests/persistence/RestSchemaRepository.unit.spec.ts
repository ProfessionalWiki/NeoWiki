import { describe, expect, it, vi, type Mock } from 'vitest';
import { RestSchemaRepository } from '@/persistence/RestSchemaRepository.ts';
import { SchemaSerializer } from '@/persistence/SchemaSerializer.ts';
import { SchemaDeserializer } from '@/persistence/SchemaDeserializer.ts';
import type { HttpClient } from '@/infrastructure/HttpClient/HttpClient.ts';
import { newSchema } from '@/TestHelpers.ts';

const PLACE_JSON = { schema: { description: 'A place', subjectsAreControlled: true, propertyDefinitions: {} } };

function answering( body: unknown, status = 200 ): Mock {
	return vi.fn( async () => new Response( JSON.stringify( body ), { status } ) );
}

function newRepository( get: Mock ): RestSchemaRepository {
	return new RestSchemaRepository(
		'https://example.com/rest.php',
		{ get } as unknown as HttpClient,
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

} );
