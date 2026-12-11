( function () {
	'use strict';

	const Vue = require( 'vue' );
	const nw = require( 'ext.neowiki' );
	const SubjectFinderPanel = require( './SubjectFinderPanel.vue' );

	function mount() {
		const mountPoint = document.getElementById( 'ext-redherb-subject-finder' );
		if ( mountPoint === null ) {
			return;
		}

		const app = Vue.createMwApp( SubjectFinderPanel );
		app.use( nw.NeoWikiServices );
		app.mount( mountPoint );
	}

	queueMicrotask( mount );
}() );
