import { computed, inject, shallowReactive, watch, type ComputedRef } from 'vue';
import type { Schema } from '@/domain/Schema.ts';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { DependentSubjectEditingKey } from '@/components/SubjectEditor/DependentSubjectEditing.ts';

export interface TargetSchemas {
	/** Leaves out a Schema that does not load. */
	schemas: ComputedRef<readonly Schema[]>;
	/** True until every Schema is read or has failed to load. */
	loading: ComputedRef<boolean>;
}

/**
 * The Schemas of these names: the ones the Subject editor around the caller holds, the others read from the wiki.
 */
export function useTargetSchemas( names: () => readonly string[] ): TargetSchemas {
	const editing = inject( DependentSubjectEditingKey, undefined );
	const schemaRepository = NeoWikiServices.getSchemaRepository();
	// By name; null for one that did not load.
	const readSchemas = shallowReactive( new Map<string, Schema | null>() );
	const requestedNames = new Set<string>();

	function schemaOf( name: string ): Schema | null | undefined {
		return editing?.schema( name ) ?? readSchemas.get( name );
	}

	async function read( name: string ): Promise<void> {
		requestedNames.add( name );

		try {
			readSchemas.set( name, await schemaRepository.findSchema( name ) );
		} catch {
			readSchemas.set( name, null );
		}
	}

	const missingNames = computed( (): string[] => names().filter( ( name ) => schemaOf( name ) === undefined ) );

	watch( missingNames, ( missing ) => {
		missing.filter( ( name ) => !requestedNames.has( name ) ).forEach( read );
	}, { immediate: true } );

	return {
		schemas: computed( () => names().map( schemaOf ).filter( ( schema ): schema is Schema => !!schema ) ),
		loading: computed( () => missingNames.value.length > 0 ),
	};
}
