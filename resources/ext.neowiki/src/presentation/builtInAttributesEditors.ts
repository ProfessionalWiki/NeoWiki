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
import TextAttributesEditor from '@/components/SchemaEditor/Property/TextAttributesEditor.vue';
import UrlAttributesEditor from '@/components/SchemaEditor/Property/UrlAttributesEditor.vue';
import NumberAttributesEditor from '@/components/SchemaEditor/Property/NumberAttributesEditor.vue';
import SelectAttributesEditor from '@/components/SchemaEditor/Property/SelectAttributesEditor.vue';
import RelationAttributesEditor from '@/components/SchemaEditor/Property/RelationAttributesEditor.vue';
import DateTimeAttributesEditor from '@/components/SchemaEditor/Property/DateTimeAttributesEditor.vue';
import DateAttributesEditor from '@/components/SchemaEditor/Property/DateAttributesEditor.vue';
import MonolingualTextAttributesEditor from '@/components/SchemaEditor/Property/MonolingualTextAttributesEditor.vue';
import BooleanAttributesEditor from '@/components/SchemaEditor/Property/BooleanAttributesEditor.vue';
import NumberDisplayAttributesEditor from '@/components/DisplayAttributes/NumberDisplayAttributesEditor.vue';

export function registerBuiltInAttributesEditors( registry: TypeSpecificComponentRegistry ): void {
	registry.registerEditingComponents( TextType.typeName, { attributesEditor: TextAttributesEditor } );
	registry.registerEditingComponents( UrlType.typeName, { attributesEditor: UrlAttributesEditor } );
	registry.registerEditingComponents( NumberType.typeName, {
		attributesEditor: NumberAttributesEditor,
		displayAttributesEditor: NumberDisplayAttributesEditor,
	} );
	registry.registerEditingComponents( SelectType.typeName, { attributesEditor: SelectAttributesEditor } );
	registry.registerEditingComponents( RelationType.typeName, { attributesEditor: RelationAttributesEditor } );
	registry.registerEditingComponents( DateTimeType.typeName, { attributesEditor: DateTimeAttributesEditor } );
	registry.registerEditingComponents( DateType.typeName, { attributesEditor: DateAttributesEditor } );
	registry.registerEditingComponents( MonolingualTextType.typeName, { attributesEditor: MonolingualTextAttributesEditor } );
	registry.registerEditingComponents( BooleanType.typeName, { attributesEditor: BooleanAttributesEditor } );
}
