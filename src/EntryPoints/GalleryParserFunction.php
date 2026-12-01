<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints;

use MediaWiki\Html\Html;
use MediaWiki\Parser\Parser;
use ProfessionalWiki\NeoWiki\Domain\Rdf\SparqlPrefixes;

/**
 * {{#gallery: <SPARQL query> | size=<pixels>}} emits a marker holding the query, which the frontend runs per viewer
 * over the Query API and shows as a grid of images. Running it there, not at parse time, keeps the output the same
 * for every reader and lets the images come from other sites, which wikitext does not allow.
 */
class GalleryParserFunction {

	public const int MIN_SIZE = 50;
	public const int MAX_SIZE = 1000;

	// An argument naming an option, as opposed to a part of the query that a "|" split off.
	private const string SIZE_ARG_PATTERN = '/^\s*size\s*=(.*)$/s';
	private const string SIZE_VALUE_PATTERN = '/^(\d+)(?:px)?$/';

	public function __construct(
		private readonly SparqlPrefixes $sparqlPrefixes
	) {
	}

	/**
	 * The query is the arguments other than size=, joined back: a "|" in it, such as a SPARQL path alternative,
	 * splits it into arguments.
	 *
	 * @return string|array{0: string, noparse: true, isHTML: true}
	 */
	public function handle( Parser $parser, string ...$args ): string|array {
		$queryParts = [];
		$size = '';

		foreach ( $args as $arg ) {
			if ( preg_match( self::SIZE_ARG_PATTERN, $arg, $match ) === 1 ) {
				$size = trim( $match[1] );
			} else {
				$queryParts[] = $arg;
			}
		}

		$query = trim( implode( '|', $queryParts ) );

		if ( $query === '' ) {
			return $this->renderError( $parser, 'neowiki-gallery-error-empty-query' );
		}

		$pixels = $this->pixelsOf( $size );

		if ( $pixels === null ) {
			return $this->renderError( $parser, 'neowiki-gallery-error-invalid-size', $size );
		}

		$parser->getOutput()->addModules( [ 'ext.neowiki' ] );
		$parser->getOutput()->addModuleStyles( [ 'ext.neowiki.styles' ] );

		$attributes = [
			'class' => 'ext-neowiki-gallery',
			'data-mw-neowiki-gallery-query' => $this->sparqlPrefixes->prependTo( $query ),
		];

		if ( $pixels !== '' ) {
			$attributes['data-mw-neowiki-gallery-size'] = $pixels;
		}

		return [
			Html::element( 'div', $attributes ),
			'noparse' => true,
			'isHTML' => true,
		];
	}

	/**
	 * The size in pixels, empty for the default, or null when it is no whole number of pixels in range.
	 */
	private function pixelsOf( string $size ): ?string {
		if ( $size === '' ) {
			return '';
		}

		if ( preg_match( self::SIZE_VALUE_PATTERN, $size, $match ) !== 1 ) {
			return null;
		}

		$pixels = (int)$match[1];

		return $pixels >= self::MIN_SIZE && $pixels <= self::MAX_SIZE ? (string)$pixels : null;
	}

	private function renderError( Parser $parser, string $messageKey, string ...$params ): string {
		return '<div class="error">' . $parser->msg( $messageKey, ...$params )->escaped() . '</div>';
	}

}
