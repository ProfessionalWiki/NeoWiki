( function () {
	'use strict';

	const DEFAULT_NOTATION = 'hex';

	function showsCode( definition ) {
		return definition.showCode !== false;
	}

	function codeNotationOf( definition ) {
		return definition.codeNotation || DEFAULT_NOTATION;
	}

	/**
	 * @param {string} hex A color in the form #RRGGBB
	 * @param {string} notation 'hex', 'rgb' or 'hsl'; anything else writes the color as it is stored
	 * @return {string}
	 */
	function formatColorCode( hex, notation ) {
		const [ red, green, blue ] = channels( hex );

		if ( notation === 'rgb' ) {
			return 'rgb(' + red + ', ' + green + ', ' + blue + ')';
		}

		if ( notation === 'hsl' ) {
			const [ hue, saturation, lightness ] = toHsl( red, green, blue );
			return 'hsl(' + Math.round( hue ) % 360 + ', ' + Math.round( saturation * 100 ) + '%, ' + Math.round( lightness * 100 ) + '%)';
		}

		return hex;
	}

	function channels( hex ) {
		return [ 1, 3, 5 ].map( ( start ) => parseInt( hex.slice( start, start + 2 ), 16 ) );
	}

	function toHsl( red, green, blue ) {
		const [ r, g, b ] = [ red / 255, green / 255, blue / 255 ];
		const max = Math.max( r, g, b );
		const min = Math.min( r, g, b );
		const chroma = max - min;
		const lightness = ( max + min ) / 2;

		if ( chroma === 0 ) {
			return [ 0, 0, lightness ];
		}

		let hue;
		if ( max === r ) {
			hue = ( g - b ) / chroma;
		} else if ( max === g ) {
			hue = ( b - r ) / chroma + 2;
		} else {
			hue = ( r - g ) / chroma + 4;
		}

		return [ ( hue * 60 + 360 ) % 360, chroma / ( 1 - Math.abs( 2 * lightness - 1 ) ), lightness ];
	}

	module.exports = {
		DEFAULT_NOTATION: DEFAULT_NOTATION,
		showsCode: showsCode,
		codeNotationOf: codeNotationOf,
		formatColorCode: formatColorCode
	};
}() );
