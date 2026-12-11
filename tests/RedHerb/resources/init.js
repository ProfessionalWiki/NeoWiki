( function () {
	'use strict';

	const nw = require( 'ext.neowiki' );
	const colorIcon = require( './colorIcon.js' );
	const ColorDisplay = require( './ColorDisplay.vue' );
	const ColorInput = require( './ColorInput.vue' );
	const ColorAttributesEditor = require( './ColorAttributesEditor.vue' );
	const ColorDisplayAttributesEditor = require( './ColorDisplayAttributesEditor.vue' );
	const RedHerbCard = require( './RedHerbCard.vue' );

	const COLOR_TYPE_NAME = 'color';

	mw.hook( 'neowiki.registration' ).add( ( registrar ) => {
		registrar.registerPropertyType( {
			typeName: COLOR_TYPE_NAME,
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
			label: 'redherb-property-type-color',
			icon: colorIcon
		} );

		registrar.registerViewType( {
			typeName: 'redherb-card',
			component: RedHerbCard
		} );
	} );
}() );
