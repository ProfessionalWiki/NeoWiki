import { InMemorySchemaLookup, SchemaLookup } from '@/application/SchemaLookup';
import { Schema } from '@/domain/Schema.ts';
import type { SubjectViolation } from '@/domain/SubjectViolation.ts';

export interface SchemaRepository extends SchemaLookup {

	saveSchema( schema: Schema, comment?: string ): Promise<void>;

	/**
	 * The problems the wiki finds with the initial values of a Schema that need not be saved. None when it cannot check
	 * them.
	 */
	validateInitialValues( schema: Schema ): Promise<SubjectViolation[]>;

}

export class InMemorySchemaRepository extends InMemorySchemaLookup implements SchemaRepository {

	public async saveSchema( schema: Schema ): Promise<void> {
		this.schemas.set( schema.getName(), schema );
	}

	public async validateInitialValues(): Promise<SubjectViolation[]> {
		return [];
	}

}
