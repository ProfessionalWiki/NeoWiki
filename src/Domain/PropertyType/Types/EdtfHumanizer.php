<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Domain\PropertyType\Types;

use EDTF\EdtfFactory;
use EDTF\Humanizer;

class EdtfHumanizer {

	private readonly Humanizer $humanizer;

	public function __construct( string $language ) {
		$this->humanizer = EdtfFactory::newHumanizerForLanguage( $language, 'en' );
	}

	public function humanize( string $edtfString ): ?string {
		$edtf = EdtfType::parse( $edtfString );

		if ( $edtf === null ) {
			return null;
		}

		$humanization = $this->humanizer->humanize( $edtf );

		return $humanization === '' || $humanization === $edtfString ? null : $humanization;
	}

}
