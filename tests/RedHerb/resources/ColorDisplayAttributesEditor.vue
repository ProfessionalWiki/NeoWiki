<template>
	<cdx-checkbox
		:model-value="showCode"
		@update:model-value="updateShowCode"
	>
		{{ showCodeLabel }}
		<template
			v-if="showCode"
			#custom-input
		>
			<cdx-field>
				<template #label>
					{{ codeNotationLabel }}
				</template>
				<!-- The field's label names the select only to sighted readers: a label cannot name its handle. -->
				<cdx-select
					:aria-label="codeNotationLabel"
					:selected="codeNotation"
					:menu-items="menuItems"
					@update:selected="updateCodeNotation"
				></cdx-select>
			</cdx-field>
		</template>
	</cdx-checkbox>
</template>

<script>
const vue = require( 'vue' );
const codex = require( './codex.js' );
const colorCode = require( './colorCode.js' );

const EXAMPLE_COLOR = '#3366cc';

const NOTATION_LABELS = {
	hex: 'redherb-color-code-notation-hex',
	rgb: 'redherb-color-code-notation-rgb',
	hsl: 'redherb-color-code-notation-hsl'
};

// @vue/component
module.exports = exports = {
	components: {
		CdxCheckbox: codex.CdxCheckbox,
		CdxField: codex.CdxField,
		CdxSelect: codex.CdxSelect
	},
	props: {
		property: { type: Object, required: true },
		displayAttributes: { type: Object, required: true }
	},
	emits: [ 'update:displayAttributes' ],
	setup: function ( props, ctx ) {
		const fallbackShowCode = vue.computed( () => colorCode.showsCode( props.property ) );
		const fallbackCodeNotation = vue.computed( () => colorCode.codeNotationOf( props.property ) );

		// Only what differs from `property` is kept: a Layout following the Schema goes on following it, and a Schema
		// keeps nothing for how colors show by default.
		function updateShowCode( showCode ) {
			ctx.emit( 'update:displayAttributes', {
				showCode: showCode === fallbackShowCode.value ? undefined : showCode
			} );
		}

		function updateCodeNotation( codeNotation ) {
			ctx.emit( 'update:displayAttributes', {
				codeNotation: codeNotation === fallbackCodeNotation.value ? undefined : codeNotation
			} );
		}

		const menuItems = vue.computed( () => Object.keys( NOTATION_LABELS ).map( ( notation ) => {
			const label = mw.message( NOTATION_LABELS[ notation ] ).text();

			return {
				value: notation,
				label: notation === fallbackCodeNotation.value ?
					mw.message( 'redherb-color-code-notation-default', label ).text() :
					label,
				description: colorCode.formatColorCode( EXAMPLE_COLOR, notation )
			};
		} ) );

		return {
			showCode: vue.computed( () => props.displayAttributes.showCode === undefined ?
				fallbackShowCode.value :
				props.displayAttributes.showCode
			),
			codeNotation: vue.computed( () => props.displayAttributes.codeNotation || fallbackCodeNotation.value ),
			menuItems: menuItems,
			showCodeLabel: mw.message( 'redherb-color-show-code' ).text(),
			codeNotationLabel: mw.message( 'redherb-color-code-notation-label' ).text(),
			updateShowCode: updateShowCode,
			updateCodeNotation: updateCodeNotation
		};
	}
};
</script>
