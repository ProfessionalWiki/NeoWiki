import { computed, provide, ref, type Ref } from 'vue';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { PropertyRenamingKey, type PropertyToRename } from '@/components/SchemaEditor/PropertyRenaming.ts';

export interface StackedPropertyRename {
	/** The property the rename dialog is open for, null while it is closed. */
	propertyToRename: Ref<PropertyToRename | null>;
	renamed: ( name: string ) => void;
	closed: () => void;
}

/**
 * Provides PropertyRenaming to the calling dialog's content. The dialog mounts the rename dialog next to its own
 * CdxDialog while `propertyToRename` is set, never inside it: from Codex 2.3 a dialog mounted inside another is
 * teleported into it, where Escape closes both.
 *
 * Renaming is offered to everyone once the wiki says no Subject uses the Schema, and before that only to holders of
 * the right to rename the properties of Schemas that Subjects use, which the wiki is asked about when first needed.
 */
export function usePropertyRenaming( subjectsMayUseSchema: Readonly<Ref<boolean>> ): StackedPropertyRename {
	const propertyToRename = ref<PropertyToRename | null>( null );
	let settle: ( name: string | null ) => void = () => undefined;
	const mayRenameUsedProperties = useUsedPropertyRenameRight();

	provide( PropertyRenamingKey, {
		offered: computed( (): boolean => !subjectsMayUseSchema.value || mayRenameUsedProperties.value ),
		rename: ( property: PropertyToRename ): Promise<string | null> => {
			propertyToRename.value = property;

			return new Promise( ( resolve ) => {
				settle = resolve;
			} );
		},
	} );

	function close( name: string | null ): void {
		propertyToRename.value = null;
		settle( name );
	}

	return {
		propertyToRename,
		renamed: ( name: string ): void => close( name ),
		closed: (): void => close( null ),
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
