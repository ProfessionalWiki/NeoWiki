import type { InjectionKey, Ref } from 'vue';

export interface PropertyToRename {
	/** The name the Schema was saved with, under which Subjects may hold the property's values. */
	savedName: string;
	/** The name the property has in the Schema being edited: another than the saved name after an earlier rename. */
	currentName: string;
	/** The names of the Schema's other properties, which the property cannot take. */
	otherPropertyNames: readonly string[];
}

/**
 * How a dialog lets the property editor inside it rename a property the Schema was saved with, in a rename dialog
 * stacked in front of it. A property editor without it offers no renaming.
 */
export interface PropertyRenaming {

	offered: Readonly<Ref<boolean>>;

	/** Opens the rename dialog. Resolves to the new name, or to null once the dialog is closed without renaming. */
	rename( property: PropertyToRename ): Promise<string | null>;

}

export const PropertyRenamingKey: InjectionKey<PropertyRenaming> = Symbol( 'NeoWikiPropertyRenaming' );
