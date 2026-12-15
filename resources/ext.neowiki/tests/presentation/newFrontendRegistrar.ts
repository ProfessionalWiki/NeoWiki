import { TypeSpecificComponentRegistry } from '@/TypeSpecificComponentRegistry';
import { PropertyTypeRegistry } from '@/domain/PropertyType';
import { ViewTypeRegistry } from '@/ViewTypeRegistry';
import { FrontendRegistrar } from '@/presentation/FrontendRegistrar';

/**
 * A registrar over the registries given, and new ones for the rest.
 */
export function newFrontendRegistrar( registries: {
	components?: TypeSpecificComponentRegistry;
	propertyTypes?: PropertyTypeRegistry;
	viewTypes?: ViewTypeRegistry;
} ): FrontendRegistrar {
	return new FrontendRegistrar(
		registries.components ?? new TypeSpecificComponentRegistry(),
		registries.propertyTypes ?? new PropertyTypeRegistry(),
		registries.viewTypes ?? new ViewTypeRegistry(),
		[],
		[],
		[],
	);
}
