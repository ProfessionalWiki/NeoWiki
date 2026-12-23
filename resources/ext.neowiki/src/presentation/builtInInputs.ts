import type { TypeSpecificComponentRegistry } from '@/TypeSpecificComponentRegistry.ts';
import { TextType } from '@/domain/propertyTypes/Text.ts';
import { UrlType } from '@/domain/propertyTypes/Url.ts';
import { NumberType } from '@/domain/propertyTypes/Number.ts';
import { SelectType } from '@/domain/propertyTypes/Select.ts';
import { RelationType } from '@/domain/propertyTypes/Relation.ts';
import { DateTimeType } from '@/domain/propertyTypes/DateTime.ts';
import { DateType } from '@/domain/propertyTypes/Date.ts';
import { MonolingualTextType } from '@/domain/propertyTypes/MonolingualText.ts';
import { BooleanType } from '@/domain/propertyTypes/Boolean.ts';
import TextInput from '@/components/Value/TextInput.vue';
import UrlInput from '@/components/Value/UrlInput.vue';
import NumberInput from '@/components/Value/NumberInput.vue';
import SelectInput from '@/components/Value/SelectInput.vue';
import RelationInput from '@/components/Value/RelationInput.vue';
import DateTimeInput from '@/components/Value/DateTimeInput.vue';
import DateInput from '@/components/Value/DateInput.vue';
import MonolingualTextInput from '@/components/Value/MonolingualTextInput.vue';
import BooleanInput from '@/components/Value/BooleanInput.vue';

export function registerBuiltInInputs( registry: TypeSpecificComponentRegistry ): void {
	registry.registerEditingComponents( TextType.typeName, { valueEditor: TextInput } );
	registry.registerEditingComponents( UrlType.typeName, { valueEditor: UrlInput } );
	registry.registerEditingComponents( NumberType.typeName, { valueEditor: NumberInput } );
	registry.registerEditingComponents( SelectType.typeName, { valueEditor: SelectInput } );
	registry.registerEditingComponents( RelationType.typeName, { valueEditor: RelationInput } );
	registry.registerEditingComponents( DateTimeType.typeName, { valueEditor: DateTimeInput } );
	registry.registerEditingComponents( DateType.typeName, { valueEditor: DateInput } );
	registry.registerEditingComponents( MonolingualTextType.typeName, { valueEditor: MonolingualTextInput } );
	registry.registerEditingComponents( BooleanType.typeName, { valueEditor: BooleanInput } );
}
