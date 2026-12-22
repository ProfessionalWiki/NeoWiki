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

export function registerBuiltInEditors( registry: TypeSpecificComponentRegistry ): void {
	registry.registerEditors( TextType.typeName, { valueEditor: TextInput, attributesEditor: TextAttributesEditor } );
	registry.registerEditors( UrlType.typeName, { valueEditor: UrlInput, attributesEditor: UrlAttributesEditor } );
	registry.registerEditors( NumberType.typeName, {
		valueEditor: NumberInput,
		attributesEditor: NumberAttributesEditor,
		displayAttributesEditor: NumberDisplayAttributesEditor,
	} );
	registry.registerEditors( SelectType.typeName, { valueEditor: SelectInput, attributesEditor: SelectAttributesEditor } );
	registry.registerEditors( RelationType.typeName, { valueEditor: RelationInput, attributesEditor: RelationAttributesEditor } );
	registry.registerEditors( DateTimeType.typeName, { valueEditor: DateTimeInput, attributesEditor: DateTimeAttributesEditor } );
	registry.registerEditors( DateType.typeName, { valueEditor: DateInput, attributesEditor: DateAttributesEditor } );
	registry.registerEditors( MonolingualTextType.typeName, {
		valueEditor: MonolingualTextInput,
		attributesEditor: MonolingualTextAttributesEditor,
	} );
	registry.registerEditors( BooleanType.typeName, { valueEditor: BooleanInput, attributesEditor: BooleanAttributesEditor } );
}
