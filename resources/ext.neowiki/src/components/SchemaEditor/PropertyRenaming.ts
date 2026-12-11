import type { InjectionKey, Ref } from 'vue';

export interface PropertyToRename {
	/** The name the Schema was saved with, under which Subjects may hold the property's values. */
	savedName: string;
	newName: string;
}

/**
 * How a dialog lets the property editor inside it rename a property the Schema was saved with. A property editor
 * without it offers no renaming.
 */
export interface PropertyRenaming {

	offered: Readonly<Ref<boolean>>;

	/** Whether the rename may hide values Subjects hold, so that the user has to confirm it. */
	needsConfirmation( property: PropertyToRename ): boolean;

	/** Asks the user to confirm the rename in a rename dialog stacked in front. Resolves to whether they did. */
	confirm( property: PropertyToRename ): Promise<boolean>;

}

export const PropertyRenamingKey: InjectionKey<PropertyRenaming> = Symbol( 'NeoWikiPropertyRenaming' );
