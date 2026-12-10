<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\RedHerb;

/**
 * A color code as resources/colorCode.js writes it, for the Views rendered on the server.
 */
class ColorCode {

	/**
	 * @param string $notation 'hex', 'rgb' or 'hsl'; anything else, and a color not in the form #RRGGBB, writes the
	 *   color as it is stored
	 */
	public static function format( string $color, string $notation ): string {
		if ( preg_match( ColorProperty::HEX_COLOR_REGEX, $color ) !== 1 ) {
			return $color;
		}

		[ $red, $green, $blue ] = array_map(
			static fn ( int $start ): int => (int)hexdec( substr( $color, $start, 2 ) ),
			[ 1, 3, 5 ]
		);

		return match ( $notation ) {
			'rgb' => "rgb($red, $green, $blue)",
			'hsl' => self::hsl( $red / 255, $green / 255, $blue / 255 ),
			default => $color,
		};
	}

	private static function hsl( float $red, float $green, float $blue ): string {
		$max = max( $red, $green, $blue );
		$chroma = $max - min( $red, $green, $blue );
		$lightness = ( $max + min( $red, $green, $blue ) ) / 2;
		$hue = 0.0;
		$saturation = 0.0;

		if ( $chroma > 0 ) {
			$hue = match ( $max ) {
				$red => ( $green - $blue ) / $chroma,
				$green => ( $blue - $red ) / $chroma + 2,
				default => ( $red - $green ) / $chroma + 4,
			};
			$hue = fmod( $hue * 60 + 360, 360 );
			$saturation = $chroma / ( 1 - abs( 2 * $lightness - 1 ) );
		}

		return 'hsl(' . (int)round( $hue ) % 360 . ', ' . (int)round( $saturation * 100 ) . '%, '
			. (int)round( $lightness * 100 ) . '%)';
	}

}
