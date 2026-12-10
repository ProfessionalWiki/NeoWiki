<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints;

use MediaWiki\Parser\Parser;
use MediaWiki\Parser\ParserOptions;
use ProfessionalWiki\NeoWiki\Domain\Layout\Layout;

/**
 * Carries a Layout that a parse renders in place of the saved one of its name. It stays out of the parser cache key,
 * as only a preview sets it, and a preview parse is not cached.
 */
class PreviewedLayoutParserOption {

	public const string NAME = 'neowikiPreviewedLayout';

	/**
	 * @param array<string, mixed> $defaults
	 */
	public static function register( array &$defaults ): void {
		$defaults[self::NAME] = null;
	}

	public static function set( ParserOptions $options, Layout $layout ): void {
		$options->setOption( self::NAME, $layout );
	}

	public static function of( Parser $parser ): ?Layout {
		$layout = $parser->getOptions()->getOption( self::NAME );

		return $layout instanceof Layout ? $layout : null;
	}

}
