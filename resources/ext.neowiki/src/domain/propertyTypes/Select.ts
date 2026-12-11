import type { PropertyDefinition } from '@/domain/PropertyDefinition';
import { PropertyName } from '@/domain/PropertyDefinition';
import { newStringValue, type StringValue, ValueType } from '@/domain/Value';
import { activeConstraintsAmong, BasePropertyType } from '@/domain/PropertyType';

export interface SelectOption {

	readonly id: string;
	readonly label: string;

}

export interface SelectProperty extends PropertyDefinition {

	readonly options: SelectOption[];
	readonly multiple: boolean;

}

export function resolveSelectLabel( property: SelectProperty, id: string ): string | undefined {
	return property.options.find( ( option ) => option.id === id )?.label;
}

const OPTION_ID_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

// Shaped like Subject and Relation ids.
export function newSelectOptionId(): string {
	const randomNumbers = crypto.getRandomValues( new Uint32Array( 14 ) );

	return 'o' + Array.from( randomNumbers, ( n ) => OPTION_ID_ALPHABET[ n % OPTION_ID_ALPHABET.length ] ).join( '' );
}

export class SelectType extends BasePropertyType<SelectProperty, StringValue> {

	public static readonly valueType = ValueType.String;

	public static readonly typeName = 'select';

	public getDisplayAttributeNames(): string[] {
		return [];
	}

	public getExampleValue( property: SelectProperty ): StringValue {
		return newStringValue( property.options[ 0 ]?.id ?? '' );
	}

	public createPropertyDefinitionFromJson( base: PropertyDefinition, json: any ): SelectProperty {
		return {
			...base,
			options: ( json.options ?? [] ) as SelectOption[],
			multiple: json.multiple ?? false,
		} as SelectProperty;
	}

	public getActiveConstraints( property: SelectProperty ): string[] {
		return activeConstraintsAmong( {
			multiple: property.multiple !== true,
			options: property.options.length > 0,
		} );
	}

}

type SelectPropertyAttributes = Omit<Partial<SelectProperty>, 'name'> & {
	name?: string | PropertyName;
};

export function newSelectProperty( attributes: SelectPropertyAttributes = {} ): SelectProperty {
	return {
		name: attributes.name instanceof PropertyName ? attributes.name : new PropertyName( attributes.name || 'Select' ),
		type: SelectType.typeName,
		description: attributes.description ?? '',
		required: attributes.required ?? false,
		default: attributes.default,
		options: attributes.options ?? [],
		multiple: attributes.multiple ?? false,
	};
}
