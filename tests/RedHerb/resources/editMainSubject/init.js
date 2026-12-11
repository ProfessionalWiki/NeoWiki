( function () {
	'use strict';

	const Vue = require( 'vue' );
	const nw = require( 'ext.neowiki' );
	const EditMainSubjectDialog = require( './EditMainSubjectDialog.vue' );
	const DIALOG_STATE_KEY = require( './constants.js' ).DIALOG_STATE_KEY;

	const TRIGGER_SELECTOR = '.ext-redherb-edit-main-subject-trigger';

	const dialogState = Vue.reactive( { open: false } );
	let mounted = false;

	function ensureMounted() {
		if ( mounted ) {
			return;
		}
		const host = document.createElement( 'div' );
		host.className = 'ext-redherb-edit-main-subject-mount';
		document.body.appendChild( host );

		const app = Vue.createMwApp( EditMainSubjectDialog );
		app.use( nw.NeoWikiServices );
		app.provide( DIALOG_STATE_KEY, dialogState );
		app.mount( host );
		mounted = true;
	}

	function handleClick( ev ) {
		const trigger = ev.target.closest( TRIGGER_SELECTOR );
		if ( trigger === null ) {
			return;
		}
		ev.preventDefault();

		ensureMounted();
		dialogState.open = true;
	}

	queueMicrotask( () => {
		document.body.addEventListener( 'click', handleClick );
	} );
}() );
