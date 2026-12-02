import type { PropertyDefinition } from '@/domain/PropertyDefinition';

/**
 * An editor gets a new instance for each property it is opened for, so it may take what its fields start with from
 * its props once.
 */
export interface DisplayAttributesEditorProps<
	T extends PropertyDefinition,
	A extends Record<string, unknown> = Record<string, unknown>,
> {
	/**
	 * What a Display Attribute left unset falls back to: in the Layout editor, the property as its Schema defines it; in
	 * the Schema editor, the property without its Display Attributes, so that the type's defaults apply.
	 */
	property: T;
	/** The Display Attributes being set: one Layout's, or the Schema's own. */
	displayAttributes: A;
	/** Set in the Schema editor, where a Display Attribute left unset has no Schema setting to go back to. */
	forSchema?: boolean;
}

export type DisplayAttributesEditorEmits<A extends Record<string, unknown> = Record<string, unknown>> = {
	/**
	 * The Display Attributes to change: a value sets one, undefined drops it so that the Schema's applies (or, for
	 * the Schema's own, the type's default), and one left out stays as it is.
	 */
	'update:displayAttributes': [ Partial<A> ];
};

export interface DisplayAttributesEditorExposes {
	/**
	 * A message a field is showing for text it cannot turn into a Display Attribute, or null. The Schema editor holds
	 * its save while it is non-null. Editors whose fields show no such message omit this.
	 */
	unparseableInputMessage?(): string | null;
}
