<template>
	<span
		v-if="parsedHex !== null"
		class="ext-redherb-color-display"
	>
		<span
			class="ext-redherb-color-display__swatch"
			:style="{ backgroundColor: parsedHex }"
			v-bind="swatchAttributes"
		></span>
		<code
			v-if="showCode"
			class="ext-redherb-color-display__code"
		>
			{{ code }}
		</code>
	</span>
	<i18n-slot
		v-else
		message-key="redherb-color-invalid-fallback"
	>
		<code>{{ rawValue }}</code>
	</i18n-slot>
</template>

<script>
const vue = require( 'vue' );
const nw = require( 'ext.neowiki' );

// Display intentionally checks format only and ignores input-time
// constraints like allowedColors: a stored value that was valid when
// it was saved should keep rendering as a swatch even if the schema's
// palette has since narrowed.
const HEX_REGEX = require( './hexRegex.js' );
const colorCode = require( './colorCode.js' );

// @vue/component
module.exports = exports = {
	components: {
		I18nSlot: nw.I18nSlot
	},
	props: {
		value: { type: Object, required: true },
		property: { type: Object, required: true }
	},
	setup: function ( props ) {
		const rawValue = vue.computed( () => {
			if ( props.value.type !== nw.ValueType.String ) {
				return '';
			}
			return props.value.parts[ 0 ] || '';
		} );

		const parsedHex = vue.computed( () => {
			const raw = rawValue.value;
			return HEX_REGEX.test( raw ) ? raw : null;
		} );

		const showCode = vue.computed( () => colorCode.showsCode( props.property ) );

		return {
			rawValue: rawValue,
			parsedHex: parsedHex,
			showCode: showCode,
			code: vue.computed( () => colorCode.formatColorCode( parsedHex.value, colorCode.codeNotationOf( props.property ) ) ),
			// Without the code beside it, the swatch names the color itself.
			swatchAttributes: vue.computed( () => showCode.value ?
				{ 'aria-hidden': 'true' } :
				{ role: 'img', 'aria-label': parsedHex.value, title: parsedHex.value }
			)
		};
	}
};
</script>

<style lang="less">
@import 'mediawiki.skin.variables.less';

.ext-redherb-color-display {
	&__swatch {
		display: inline-block;
		width: @size-100;
		height: @size-100;
		margin-right: @spacing-25;
		border: @border-base;
		border-radius: @border-radius-base;
		vertical-align: middle;
		// The color is the content: keep it where forced colors or printing would drop the background.
		forced-color-adjust: none;
		print-color-adjust: exact;
	}

	&__code {
		font-family: @font-family-monospace;
		-webkit-box-decoration-break: clone;
		box-decoration-break: clone;
	}
}
</style>
