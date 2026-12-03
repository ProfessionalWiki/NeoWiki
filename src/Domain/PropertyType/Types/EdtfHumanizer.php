<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Domain\PropertyType\Types;

use EDTF\EdtfFactory;
use EDTF\StructuredHumanizer;

class EdtfHumanizer {

	private readonly StructuredHumanizer $humanizer;

	public function __construct( string $language ) {
		$this->humanizer = EdtfFactory::newStructuredHumanizerForLanguage( $language, 'en' );
	}

	public function humanize( string $edtfString ): ?string {
		$edtf = EdtfType::parse( $edtfString );

		if ( $edtf === null ) {
			return null;
		}

		$humanization = $this->humanizer->humanize( $edtf );

		if ( !$humanization->wasHumanized() ) {
			return null;
		}

		if ( $humanization->isOneMessage() ) {
			$simpleHumanization = $humanization->getSimpleHumanization();

			return $edtfString === $simpleHumanization ? null : $simpleHumanization;
		}

		$parts = [];

		foreach ( $humanization->getStructuredHumanization() as $singleHumanization ) {
			$parts[] = $singleHumanization;
		}

		return $humanization->getContextMessage() . ': ' . implode( '; ', $parts );
	}

}
