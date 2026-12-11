import { computed, provide, ref, type Ref } from 'vue';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { PropertyRenamingKey, type PropertyToRename } from '@/components/SchemaEditor/PropertyRenaming.ts';

export interface StackedPropertyRename {
	/** The property the rename dialog is open for, null while it is closed. */
	propertyToRename: Ref<PropertyToRename | null>;
	renamed: () => void;
	closed: () => void;
}

/**
 * Provides PropertyRenaming to the calling dialog's content. The dialog mounts the rename dialog next to its own
 * CdxDialog while `propertyToRename` is set, never inside it: from Codex 2.3 a dialog mounted inside another is
 * teleported into it, where Escape closes both.
 */
export function usePropertyRenaming( subjectsMayUseSchema: Readonly<Ref<boolean>> ): StackedPropertyRename {
	const propertyToRename = ref<PropertyToRename | null>( null );
	let settle: ( confirmed: boolean ) => void = () => undefined;
	const mayRenameUsedProperties = useUsedPropertyRenameRight();

	provide( PropertyRenamingKey, {
		offered: computed( (): boolean => !subjectsMayUseSchema.value || mayRenameUsedProperties.value ),
		// The values stay stored under the saved name, so they show again once the property has it back.
		needsConfirmation: ( property: PropertyToRename ): boolean =>
			subjectsMayUseSchema.value && property.newName !== property.savedName,
		confirm: ( property: PropertyToRename ): Promise<boolean> => {
			propertyToRename.value = property;

			return new Promise( ( resolve ) => {
				settle = resolve;
			} );
		},
	} );

	function close( confirmed: boolean ): void {
		propertyToRename.value = null;
		settle( confirmed );
	}

	return {
		propertyToRename,
		renamed: (): void => close( true ),
		closed: (): void => close( false ),
	};
}

/** False until the wiki has answered, which it is asked when the answer is first read. */
function useUsedPropertyRenameRight(): Readonly<Ref<boolean>> {
	const hints = NeoWikiServices.getSchemaPermissionHints();
	const allowed = ref( false );
	let asked = false;

	return computed( (): boolean => {
		if ( !asked ) {
			asked = true;
			hints.canRenameUsedProperties().then(
				( value ) => {
					allowed.value = value;
				},
				( error ) => console.error( 'Failed to check the permission to rename properties:', error ),
			);
		}

		return allowed.value;
	} );
}
