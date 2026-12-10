<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Infrastructure;

use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;

class LayoutPageTitle {

	/**
	 * The page the Layout lookup reads for a name, which may be written with the Layout namespace but with no other.
	 */
	public static function of( string $layoutName ): ?Title {
		$title = Title::newFromText( $layoutName, NeoWikiExtension::NS_LAYOUT );

		return $title !== null && $title->inNamespace( NeoWikiExtension::NS_LAYOUT ) ? $title : null;
	}

}
