import type { PropertyTypeRegistration } from '@/domain/PropertyTypeRegistration';
import type { FrontendRegistrar } from '@/presentation/FrontendRegistrar';
import { EdtfType } from '@/domain/propertyTypes/Edtf';
import EdtfDisplay from '@/components/Value/EdtfDisplay.vue';
import { edtfValueText } from '@/presentation/edtfValueText';
import { NeoWikiExtension } from '@/NeoWikiExtension';
import EdtfInput from '@/components/Value/EdtfInput.vue';
import BooleanAttributesEditor from '@/components/SchemaEditor/Property/BooleanAttributesEditor.vue';
import EdtfDisplayAttributesEditor from '@/components/DisplayAttributes/EdtfDisplayAttributesEditor.vue';
import { iconDateRange } from '@/assets/MaterialSymbols';

const edtfType = new EdtfType();

export const OPTIONAL_PROPERTY_TYPES: readonly PropertyTypeRegistration[] = [
	{
		typeName: EdtfType.typeName,
		valueType: EdtfType.valueType,
		displayAttributeNames: edtfType.getDisplayAttributeNames(),
		createPropertyDefinitionFromJson: ( base, json ) => edtfType.createPropertyDefinitionFromJson( base, json ),
		getExampleValue: () => edtfType.getExampleValue(),
		displayComponent: EdtfDisplay,
		valueText: ( _property, value ) => edtfValueText( NeoWikiExtension.getInstance().getEdtfReadings(), value ),
		inputComponent: EdtfInput,
		attributesEditor: BooleanAttributesEditor,
		displayAttributesEditor: EdtfDisplayAttributesEditor,
		label: 'neowiki-property-type-edtf',
		icon: iconDateRange,
	},
];

export function registerEnabledPropertyTypes(
	registrar: FrontendRegistrar,
	optionalTypes: readonly PropertyTypeRegistration[],
): void {
	const enabledTypes = ( mw.config.get( 'wgNeoWikiEnabledPropertyTypes' ) ?? [] ) as string[];

	for ( const type of optionalTypes ) {
		if ( enabledTypes.includes( type.typeName ) ) {
			registrar.registerPropertyType( type );
		}
	}
}
