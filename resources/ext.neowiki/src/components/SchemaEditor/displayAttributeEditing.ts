import type { PropertyDefinition } from '@/domain/PropertyDefinition';

export function displayAttributesOf( property: PropertyDefinition, names: readonly string[] ): Record<string, unknown> {
	const fields = property as unknown as Record<string, unknown>;

	return Object.fromEntries( names.map( ( name ) => [ name, fields[ name ] ] ) );
}

export function withoutDisplayAttributes<T extends PropertyDefinition>( property: T, names: readonly string[] ): T {
	const fields = { ...property } as Record<string, unknown>;

	for ( const name of names ) {
		delete fields[ name ];
	}

	return fields as T;
}
