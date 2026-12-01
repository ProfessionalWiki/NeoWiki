/**
 * Hints for showing or hiding affordances. They are advisory, not a security control: Schema pages
 * are written through MediaWiki, which authorizes the edit.
 */
export interface SchemaPermissionHints {

	canCreateSchemas(): Promise<boolean>;

	canEditSchema( schemaName: string ): Promise<boolean>;

	canDeleteSchema( schemaName: string ): Promise<boolean>;

	/**
	 * Whether to offer renaming a property of a Schema that Subjects may use, whose values then stop showing. Without
	 * Subjects, renaming is offered to everyone who may edit the Schema.
	 */
	canRenameUsedProperties(): Promise<boolean>;

}
