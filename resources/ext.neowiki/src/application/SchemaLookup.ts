import type { Schema, SchemaName } from '@/domain/Schema';

export interface SchemaSummary {
	name: string;
	description: string;
	propertyCount: number;
	subjectsAreDependent: boolean;
	subjectsAreControlled: boolean;
	/**
	 * Keyed by lowercase language tag. Absent when the Schema has none.
	 */
	labels?: Readonly<Record<string, string>>;
}

export interface SchemaSummaryPage {
	schemas: SchemaSummary[];
	nextCursor: string | null;
}

export interface SchemaLookup {

	/**
	 * The latest revision, for editing. Rejects for a Schema that does not exist.
	 */
	getSchema( schemaName: SchemaName ): Promise<Schema>;
	/**
	 * As the wiki applies it to Subjects. Null for a Schema that does not exist, that the user may not read, that
	 * is malformed or whose name the server refuses; rejects when the read fails.
	 */
	findSchema( schemaName: SchemaName ): Promise<Schema | null>;
	getSchemaNames( search: string ): Promise<string[]>;
	getSchemaSummaries( cursor: string | null, limit: number ): Promise<SchemaSummaryPage>;

}

export function schemaSummaryOf( schema: Schema ): SchemaSummary {
	return {
		name: schema.getName(),
		description: schema.getDescription(),
		propertyCount: [ ...schema.getPropertyDefinitions() ].length,
		subjectsAreDependent: schema.subjectsAreDependent(),
		subjectsAreControlled: schema.subjectsAreControlled(),
		labels: schema.getLabels(),
	};
}

/**
 * Undefined for a Schema the summaries leave out.
 */
export function subjectsAreDependentIn( summaries: readonly SchemaSummary[] ): ( schemaName: string ) => boolean | undefined {
	return ( schemaName ) => summaries.find( ( summary ) => summary.name === schemaName )?.subjectsAreDependent;
}

export class InMemorySchemaLookup implements SchemaLookup {

	protected readonly schemas: Map<SchemaName, Schema> = new Map<SchemaName, Schema>();

	protected readonly schemaNames: Set<string> = new Set<string>();

	public constructor( schemas: Schema[] ) {
		for ( const schema of schemas ) {
			this.schemas.set( schema.getName(), schema );
			this.schemaNames.add( schema.getName() );
		}
	}

	public async getSchema( schemaName: SchemaName ): Promise<Schema> {
		if ( !this.schemas.has( schemaName ) ) {
			throw new Error( `Schema ${ schemaName } not found` );
		}
		return this.schemas.get( schemaName ) as Schema;
	}

	public async findSchema( schemaName: SchemaName ): Promise<Schema | null> {
		return this.schemas.get( schemaName ) ?? null;
	}

	public async getSchemaNames(): Promise<string[]> {
		return [ ...this.schemaNames ];
	}

	public async getSchemaSummaries( cursor: string | null, limit: number ): Promise<SchemaSummaryPage> {
		const summaries = [ ...this.schemas.values() ].map( schemaSummaryOf );

		// The cursor is opaque to callers; this fake encodes the next start index in it.
		const start = cursor === null ? 0 : parseInt( cursor, 10 );
		const end = start + limit;

		return {
			schemas: summaries.slice( start, end ),
			nextCursor: end < summaries.length ? String( end ) : null,
		};
	}

	public clearSchemas(): void {
		this.schemas.clear();
	}

}
