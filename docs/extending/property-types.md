---
title: Property Types
order: 2
---
# Property Types

A Property Type is a kind of structured value ([Glossary](../glossary.md#property-type)): a PHP class, a
projection per store, and frontend components.

## Backend class

Implement `PropertyType`, paired with a class extending `PropertyDefinition` that holds the type-specific definition
fields, and register it with `NeoWikiRegistrar::addPropertyType()`. Example:
[`src/ColorType.php`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/src/ColorType.php) and [`src/ColorProperty.php`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/src/ColorProperty.php).

A Schema save refuses a Property Definition your class cannot build from its JSON. To name the field at fault, throw
`InvalidFieldException` with that field and an English reason, as `ColorProperty` does.

`PropertyType::validate()` returns `Violation[]`. NeoWiki runs no validation in the browser; the input component
shows the violations the server returns, each `code` resolved to the message key `neowiki-field-<code>`, which your
extension defines (RedHerb's [`i18n/en.json`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/i18n/en.json)).
Your `validate()` gives each Violation of your type's own Constraints the severity the Schema author picked: see
[Adding a new validation code](../api/validation-codes.md#adding-a-new-validation-code).

Your `PropertyDefinition` class implements `toJsonSchema()` beside `nonCoreToJson()`. It states in draft 2020-12 what
`validate()` checks about a value itself, and is all the Schema's [JSON Schema document](../api/json-schema.md) says
about your type. For values held as a list of parts, `listValueSchema()` wraps the schema of one part in the
`maxItems` and `minItems` the definition implies.

## Projection

Statements of a Property Type without a Neo4j value builder are omitted from the Neo4j projection; without an RDF
value mapper, from the RDF export.

For Neo4j, register a builder that converts the Value to Neo4j scalars under the Property Type name:

```php
$registrar->addNeo4jValueBuilder( ColorType::NAME, static fn ( $value ) => $value->toScalars() );
```

To write more node properties beside it, register a builder per suffix with
`NeoWikiRegistrar::addNeo4jSuffixedValueBuilder( $propertyTypeName, $suffix, $builder )`: its result goes under the
Property Name followed by the suffix, as the [`_latest` days of a `date`](../api/graph-model.md#dynamic-properties) do.

For the [RDF export](../api/rdf-export.md), register a mapper under the Property Type name with
`NeoWikiRegistrar::addRdfValueMapper()`. It receives the Statement's `NeoValue` and returns a list of RDF terms —
`Literal`s, or `Iri`s for values that denote a resource, as the built-in `url` mapper does — one per value part.
Guard the value shape: the mapper receives whatever a Statement holds. RedHerb's
[`RedHerbHooks.php`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/src/RedHerbHooks.php) registers a guarded mapper for its color type.

## Search

`PropertyType::searchText()` returns the strings that make a page holding the value [findable through the wiki
search](../operations/maintenance.md#making-subjects-searchable); an empty array keeps the type's values out of the
index. It receives the Statement's `NeoValue` and the `PropertyDefinition` the value is stored under — null where the
Schema does not declare that property with that type, or is unavailable. Guard the value shape: the method receives
whatever a Statement holds. RedHerb's
[`ColorType.php`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/src/ColorType.php) indexes
its color by every string part.

## Frontend components

Register the type's components through the `neowiki.registration` JS hook from your
[frontend module](extending.md#frontend-module):

```javascript
const nw = require( 'ext.neowiki' );

mw.hook( 'neowiki.registration' ).add( ( registrar ) => {
	registrar.registerPropertyType( {
		typeName: 'color',
		valueType: nw.ValueType.String,
		displayAttributeNames: [ 'showCode', 'codeNotation' ],
		createPropertyDefinitionFromJson: function ( base, json ) {
			return Object.assign( {}, base, {
				allowedColors: Array.isArray( json.allowedColors ) ? json.allowedColors : [],
				showCode: typeof json.showCode === 'boolean' ? json.showCode : undefined,
				codeNotation: json.codeNotation || undefined
			} );
		},
		getExampleValue: function () {
			return nw.newStringValue( '#ff5733' );
		},
		activeConstraints: function ( property ) {
			return property.allowedColors.length > 0 ? [ 'allowedColors' ] : [];
		},
		displayComponent: ColorDisplay,
		inputComponent: ColorInput,
		attributesEditor: ColorAttributesEditor,
		displayAttributesEditor: ColorDisplayAttributesEditor,
		label: 'myext-property-type-color',
		icon: colorIcon
	} );
} );
```

The registration object's shape is defined by
[`PropertyTypeRegistration.ts`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/src/domain/PropertyTypeRegistration.ts);
every field is required but `activeConstraints`, `displayAttributesEditor` and `valueText`, including
`attributesEditor` even for a type with no configurable attributes. `typeName` must equal the backend
`PropertyType::getTypeName()`; `createPropertyDefinitionFromJson( base, json )` extends the common definition `base`
with the type-specific fields your `PropertyDefinition` class serializes; `label` is a message key your module
registers. The components conform to
[`ValueDisplayContract.ts`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/src/components/Value/ValueDisplayContract.ts),
[`ValueInputContract.ts`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/src/components/Value/ValueInputContract.ts), and
[`AttributesEditorContract.ts`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/src/components/SchemaEditor/Property/AttributesEditorContract.ts).
Display Attributes are Property Definition fields, named in `displayAttributeNames` and in PHP's
`getDisplayAttributeNames()`; the display component reads them from `property`, with the Layout's over the Schema's.
A `displayAttributesEditor` sets the type's Display Attributes, the Schema's own in the Schema editor and one Layout's
in the Layout editor, and conforms to
[`DisplayAttributesEditorContract.ts`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/src/components/DisplayAttributes/DisplayAttributesEditorContract.ts);
a type without one offers no Display Attributes to set in either editor. The `attributesEditor` leaves them out.
Above the `displayAttributesEditor`, the Schema editor previews `getExampleValue( property )` through the display
component.
`activeConstraints( property )` lists the type's own Constraints that the definition sets, by their keys in the Schema
JSON. List a Constraint only while the definition holds a value for it: give one in force by default its default in
`createPropertyDefinitionFromJson`. The Schema editor offers a severity for each Constraint listed, starting at the one
the wiki gives new Constraints ([`$wgNeoWikiInitialConstraintSeverity`](../operations/installation.md#key-settings)).
In the `attributesEditor`, put each Constraint's control in an `nw.ConstraintField`, which shows that severity at the
end of its label row, as RedHerb's
[`ColorAttributesEditor.vue`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/resources/ColorAttributesEditor.vue)
does for its palette.
An input shows the property's description through `nw.InfoButton`, placed outside its label and after it, with an
`nw.InfoButtonSpace` right after the label text and an `nw.InfoButtonText` in the field's description slot, as RedHerb's
[`ColorInput.vue`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/resources/ColorInput.vue) does.
`valueText( property, value )` returns a value as one line of plain text, or null for none, where NeoWiki names a
Subject after one of its values; without it, the text the value holds is used.

`icon` is a Codex `Icon`: a stock icon from the
[gallery](https://doc.wikimedia.org/codex/latest/icons/all-icons.html), declared via `CodexModule::getIcons` as
RedHerb's [`extension.json`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/extension.json) does, or an SVG string.
NeoWiki's own types use Material Symbols Outlined icons at the 20px optical size; RedHerb's
[`colorIcon.js`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/resources/colorIcon.js) is one, as an SVG string.

Full example: [`resources/init.js`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/resources/init.js) with [`ColorDisplay.vue`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/resources/ColorDisplay.vue),
[`ColorInput.vue`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/resources/ColorInput.vue),
[`ColorAttributesEditor.vue`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/resources/ColorAttributesEditor.vue), and
[`ColorDisplayAttributesEditor.vue`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/resources/ColorDisplayAttributesEditor.vue).
