import { TextType } from '@/domain/propertyTypes/Text.ts';
import { MonolingualTextType } from '@/domain/propertyTypes/MonolingualText.ts';
import { RelationType } from '@/domain/propertyTypes/Relation.ts';
import { UrlType } from '@/domain/propertyTypes/Url.ts';
import { DateType } from '@/domain/propertyTypes/Date.ts';
import { EdtfType } from '@/domain/propertyTypes/Edtf.ts';
import { DateTimeType } from '@/domain/propertyTypes/DateTime.ts';
import { NumberType } from '@/domain/propertyTypes/Number.ts';
import { SelectType } from '@/domain/propertyTypes/Select.ts';
import { BooleanType } from '@/domain/propertyTypes/Boolean.ts';

// Types people confuse sit together, the common one first, and the groups follow how often Schemas use them.
const TYPE_SELECTOR_ORDER: readonly string[] = [
	TextType.typeName,
	MonolingualTextType.typeName,
	RelationType.typeName,
	UrlType.typeName,
	DateType.typeName,
	EdtfType.typeName,
	DateTimeType.typeName,
	NumberType.typeName,
	SelectType.typeName,
	BooleanType.typeName,
];

/**
 * NeoWiki's own Property Types in the order the Type selector lists them, followed by any other types in the order
 * they came in.
 */
export function inTypeSelectorOrder<T extends { value: string }>( options: readonly T[] ): T[] {
	return [ ...options ].sort( ( a, b ) => positionInSelector( a.value ) - positionInSelector( b.value ) );
}

function positionInSelector( type: string ): number {
	const position = TYPE_SELECTOR_ORDER.indexOf( type );

	return position === -1 ? TYPE_SELECTOR_ORDER.length : position;
}
