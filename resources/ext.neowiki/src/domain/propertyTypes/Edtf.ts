import type { PropertyDefinition } from '@/domain/PropertyDefinition';
import { PropertyName } from '@/domain/PropertyDefinition';
import { newStringValue, type StringValue, ValueType } from '@/domain/Value';
import { BasePropertyType } from '@/domain/PropertyType';

export const EDTF_SHOW_AS = [ 'words', 'edtf', 'edtfAndWords' ] as const;

export type EdtfShowAs = typeof EDTF_SHOW_AS[ number ];

export interface EdtfProperty extends PropertyDefinition {

	readonly showAs?: EdtfShowAs;

}

export class EdtfType extends BasePropertyType<EdtfProperty, StringValue> {

	public static readonly valueType = ValueType.String;

	public static readonly typeName = 'edtf';

	public getDisplayAttributeNames(): string[] {
		return [ 'showAs' ];
	}

	public getExampleValue(): StringValue {
		return newStringValue( '15XX-12-25' );
	}

	public createPropertyDefinitionFromJson( base: PropertyDefinition, json: any ): EdtfProperty {
		return {
			...base,
			showAs: json.showAs ?? undefined,
		} as EdtfProperty;
	}

	public getActiveConstraints(): string[] {
		return [];
	}

}

/**
 * Words where the property names no way the date shows, or none NeoWiki knows, as a Schema saved while EDTF date was
 * off or a Layout written by hand can.
 */
export function showAsOf( property: Pick<EdtfProperty, 'showAs'> ): EdtfShowAs {
	return EDTF_SHOW_AS.find( ( showAs ) => showAs === property.showAs ) ?? 'words';
}

type EdtfPropertyAttributes = Omit<Partial<EdtfProperty>, 'name'> & {
	name?: string | PropertyName;
};

export function newEdtfProperty( attributes: EdtfPropertyAttributes = {} ): EdtfProperty {
	return {
		name: attributes.name instanceof PropertyName ? attributes.name : new PropertyName( attributes.name || 'EDTF' ),
		type: EdtfType.typeName,
		description: attributes.description ?? '',
		required: attributes.required ?? false,
		default: attributes.default,
		showAs: attributes.showAs,
	};
}
