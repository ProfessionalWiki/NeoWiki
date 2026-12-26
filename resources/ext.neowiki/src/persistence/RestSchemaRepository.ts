import { Schema, type SchemaName } from '@/domain/Schema';
import type { HttpClient } from '@/infrastructure/HttpClient/HttpClient';
import type { SchemaRepository } from '@/application/SchemaRepository';
import type { SchemaSummaryPage } from '@/application/SchemaLookup';
import { SchemaSerializer } from '@/persistence/SchemaSerializer.ts';
import { SchemaDeserializer } from '@/persistence/SchemaDeserializer.ts';
import { PageSaver } from '@/persistence/PageSaver.ts';
import { requestViolations } from '@/persistence/requestViolations.ts';
import type { SubjectViolation } from '@/domain/SubjectViolation.ts';

export class RestSchemaRepository implements SchemaRepository {

	private readonly findsInFlight = new Map<SchemaName, Promise<Schema | null>>();

	public constructor(
		private readonly mediaWikiRestApiUrl: string,
		private readonly httpClient: HttpClient,
		private readonly serializer: SchemaSerializer,
		private readonly deserializer: SchemaDeserializer,
		private readonly pageSaver: PageSaver,
	) {
	}

	public async getSchema( schemaName: SchemaName ): Promise<Schema> {
		// MediaWiki sends a page with a Last-Modified date but no max-age, so browsers may answer
		// a read from their cache with a version older than the latest edit.
		const response = await this.httpClient.get(
			`${ this.mediaWikiRestApiUrl }/v1/page/Schema:${ encodeURIComponent( schemaName ) }`,
			{ headers: { 'Cache-Control': 'no-cache' } },
		);

		if ( !response.ok ) {
			throw new Error( 'Error fetching schema' );
		}

		const data = await response.json();
		const schema = JSON.parse( data.source );

		if ( schema.propertyDefinitions === undefined ) {
			throw new Error( 'Schema propertyDefinitions is undefined' );
		}

		return this.deserializer.deserialize( schemaName, schema );
	}

	// Shared while in flight, as every picker of a form asks for its target Schemas when it mounts.
	public findSchema( schemaName: SchemaName ): Promise<Schema | null> {
		const inFlight = this.findsInFlight.get( schemaName );

		if ( inFlight !== undefined ) {
			return inFlight;
		}

		const request = this.fetchSchema( schemaName ).finally( () => {
			if ( this.findsInFlight.get( schemaName ) === request ) {
				this.findsInFlight.delete( schemaName );
			}
		} );
		this.findsInFlight.set( schemaName, request );

		return request;
	}

	private async fetchSchema( schemaName: SchemaName ): Promise<Schema | null> {
		const response = await this.httpClient.get(
			`${ this.mediaWikiRestApiUrl }/neowiki/v0/schema/${ encodeURIComponent( schemaName ) }`,
		);

		// The endpoint itself never answers 404. The server in front does for a name it lets no URL hold, such as one
		// with a slash on Apache by default.
		if ( response.status === 404 ) {
			return null;
		}

		if ( !response.ok ) {
			throw new Error( 'Error fetching schema' );
		}

		const { schema } = await response.json();

		if ( schema === null ) {
			return null;
		}

		try {
			return this.deserializer.deserialize( schemaName, schema );
		} catch ( error ) {
			console.error( `The Schema ${ schemaName } is malformed:`, error );
			return null;
		}
	}

	public async getSchemaNames( search: string ): Promise<string[]> {
		const response = await this.httpClient.get(
			`${ this.mediaWikiRestApiUrl }/neowiki/v0/schema-names/${ search }`,
		);

		if ( !response.ok ) {
			throw new Error( 'Error fetching schemas' );
		}

		return await response.json();
	}

	public async getSchemaSummaries( cursor: string | null, limit: number ): Promise<SchemaSummaryPage> {
		const cursorParam = cursor === null ? '' : `&cursor=${ encodeURIComponent( cursor ) }`;
		const response = await this.httpClient.get(
			`${ this.mediaWikiRestApiUrl }/neowiki/v0/schemas?limit=${ limit }${ cursorParam }`,
		);

		if ( !response.ok ) {
			throw new Error( 'Error fetching schema summaries' );
		}

		return await response.json();
	}

	public async saveSchema( schema: Schema, comment?: string ): Promise<void> {
		const status = await this.pageSaver.savePage(
			`Schema:${ encodeURIComponent( schema.getName() ) }`,
			this.serializeSchema( schema ),
			comment || 'Update schema via NeoWiki REST API',
			'NeoWikiSchema',
		).finally( () => this.findsInFlight.delete( schema.getName() ) );

		if ( !status.success ) {
			throw new Error( status.message );
		}
	}

	public async validateInitialValues( schema: Schema ): Promise<SubjectViolation[]> {
		return requestViolations(
			this.httpClient,
			`${ this.mediaWikiRestApiUrl }/neowiki/v0/schema/validate`,
			{ schema: this.serializer.schemaToJson( schema ) },
		);
	}

	private serializeSchema( schema: Schema ): string {
		return this.serializer.serializeSchema( schema );
	}

}
