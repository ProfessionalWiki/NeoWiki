<template>
	<color-code-editor
		:show-code="showCode"
		:code-notation="codeNotation"
		:default-code-notation="schemaCodeNotation"
		@update:show-code="updateShowCode"
		@update:code-notation="updateCodeNotation"
	></color-code-editor>
</template>

<script>
const vue = require( 'vue' );
const colorCode = require( './colorCode.js' );
const ColorCodeEditor = require( './ColorCodeEditor.vue' );

// @vue/component
module.exports = exports = {
	components: {
		ColorCodeEditor: ColorCodeEditor
	},
	props: {
		property: { type: Object, required: true },
		displayAttributes: { type: Object, required: true }
	},
	emits: [ 'update:displayAttributes' ],
	setup: function ( props, ctx ) {
		const schemaShowCode = vue.computed( () => colorCode.showsCode( props.property ) );
		const schemaCodeNotation = vue.computed( () => colorCode.codeNotationOf( props.property ) );

		// The Layout keeps only what differs from the Schema, so that a Layout following the Schema goes on following it.
		function updateShowCode( showCode ) {
			ctx.emit( 'update:displayAttributes', {
				showCode: showCode === schemaShowCode.value ? undefined : showCode
			} );
		}

		function updateCodeNotation( codeNotation ) {
			ctx.emit( 'update:displayAttributes', {
				codeNotation: codeNotation === schemaCodeNotation.value ? undefined : codeNotation
			} );
		}

		return {
			showCode: vue.computed( () => props.displayAttributes.showCode === undefined ?
				schemaShowCode.value :
				props.displayAttributes.showCode
			),
			codeNotation: vue.computed( () => props.displayAttributes.codeNotation || schemaCodeNotation.value ),
			schemaCodeNotation: schemaCodeNotation,
			updateShowCode: updateShowCode,
			updateCodeNotation: updateCodeNotation
		};
	}
};
</script>
