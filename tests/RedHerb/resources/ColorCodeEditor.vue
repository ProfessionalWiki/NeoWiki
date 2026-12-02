<template>
	<cdx-checkbox
		:model-value="showCode"
		@update:model-value="$emit( 'update:showCode', $event )"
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
					@update:selected="$emit( 'update:codeNotation', $event )"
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
		showCode: { type: Boolean, required: true },
		codeNotation: { type: String, required: true },
		defaultCodeNotation: { type: String, required: true }
	},
	emits: [ 'update:showCode', 'update:codeNotation' ],
	setup: function ( props ) {
		const menuItems = vue.computed( () => Object.keys( NOTATION_LABELS ).map( ( notation ) => {
			const label = mw.message( NOTATION_LABELS[ notation ] ).text();

			return {
				value: notation,
				label: notation === props.defaultCodeNotation ?
					mw.message( 'redherb-color-code-notation-default', label ).text() :
					label,
				description: colorCode.formatColorCode( EXAMPLE_COLOR, notation )
			};
		} ) );

		return {
			menuItems: menuItems,
			showCodeLabel: mw.message( 'redherb-color-show-code' ).text(),
			codeNotationLabel: mw.message( 'redherb-color-code-notation-label' ).text()
		};
	}
};
</script>
