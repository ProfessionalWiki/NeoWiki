<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\EntryPoints\ParserFunction;

use MediaWiki\Html\Html;
use MediaWiki\Html\TemplateParser;
use MediaWiki\Message\Message;
use MediaWiki\Parser\Parser;
use MediaWiki\Parser\ParserOptions;
use MediaWiki\Parser\Sanitizer;
use MediaWiki\SpecialPage\SpecialPage;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectId;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\Application\Exception\SparqlQueryException;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\Application\SparqlQueryLimits;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\Application\SparqlQueryRequest;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\Application\SparqlQueryService;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\EntryPoints\SparqlErrorMessage;

class GalleryParserFunction {

	private const string STYLE_MODULE = 'ext.neowiki.gallery.styles';

	private const int DEFAULT_SIZE = 160;
	private const int MIN_SIZE = 50;
	private const int MAX_SIZE = 1000;

	private const string SIZE_ARG_PATTERN = '/^\s*size\s*=(.*)$/s';
	private const string SIZE_VALUE_PATTERN = '/^(\d+)(?:px)?$/';

	public function __construct(
		private readonly SparqlQueryService $queryService,
		private readonly SparqlQueryLimits $limits,
		private readonly string $subjectIriBase,
		private readonly TemplateParser $templateParser,
	) {
	}

	/**
	 * The query is the arguments other than size=, joined back: a "|" in it, such as a SPARQL path alternative,
	 * splits it into arguments. A call written with each argument on a line of its own leaves an empty one at either
	 * end, which is no part of the query.
	 *
	 * @return array{0: string, noparse: true, isHTML: true}
	 */
	public function handle( Parser $parser, string ...$args ): array {
		$queryParts = [];
		$size = '';

		foreach ( $args as $arg ) {
			if ( preg_match( self::SIZE_ARG_PATTERN, $arg, $match ) === 1 ) {
				$size = trim( $match[1] );
			} else {
				$queryParts[] = $arg;
			}
		}

		$pixels = $size === '' ? self::DEFAULT_SIZE : $this->pixelsOf( $size );

		if ( $pixels === null ) {
			return $this->error( $parser->msg( 'neowiki-gallery-error-invalid-size', $size, self::MIN_SIZE, self::MAX_SIZE ) );
		}

		try {
			$result = $this->queryService->execute(
				new SparqlQueryRequest(
					sparql: $this->asWritten( $parser, trim( implode( '|', $queryParts ), '|' ) ),
					limits: $this->limits,
				)
			);
		} catch ( SparqlQueryException $e ) {
			$message = SparqlErrorMessage::for( $e );
			return $this->error( $parser->msg( $message->key, ...$message->params ) );
		}

		$variables = $result->document['head']['vars'] ?? [];

		if ( !in_array( 'title', $variables, true ) || !in_array( 'image', $variables, true ) ) {
			return $this->error( $parser->msg( 'neowiki-gallery-error-missing-columns' ) );
		}

		$parser->getOutput()->addModuleStyles( [ self::STYLE_MODULE ] );

		return $this->asHtml( $this->templateParser->processTemplate(
			'Gallery',
			$this->galleryData( $parser, $pixels, $result->document['results']['bindings'] ?? [] )
		) );
	}

	private function pixelsOf( string $size ): ?int {
		if ( preg_match( self::SIZE_VALUE_PATTERN, $size, $match ) !== 1 ) {
			return null;
		}

		$pixels = (int)$match[1];

		return $pixels >= self::MIN_SIZE && $pixels <= self::MAX_SIZE ? $pixels : null;
	}

	/**
	 * The query as its author wrote it: without the strip markers of <nowiki> (which the visual editor adds around a
	 * final "}") and with the character references of magic words such as {{FULLPAGENAME}} decoded.
	 */
	private function asWritten( Parser $parser, string $wikitextOutput ): string {
		return Sanitizer::decodeCharReferences( $parser->getStripState()->unstripNoWiki( $wikitextOutput ) );
	}

	/**
	 * @param array<int, array<string, array{value?: mixed}>> $rows
	 * @return array<string, mixed>
	 */
	private function galleryData( Parser $parser, int $pixels, array $rows ): array {
		$options = $parser->getOptions();
		$tiles = [];
		$disallowedImages = 0;

		foreach ( $rows as $row ) {
			$title = $this->valueOf( $row, 'title' );
			$imageUrl = $this->valueOf( $row, 'image' );

			if ( $title === '' || $imageUrl === '' ) {
				continue;
			}

			if ( !$this->wikiAllowsImage( $options, $imageUrl ) ) {
				$disallowedImages++;
				continue;
			}

			$link = $this->linkOf( $row );
			$caption = $this->valueOf( $row, 'caption' );

			$tiles[] = [
				'title' => $title,
				'imageUrl' => $imageUrl,
				'hasLink' => $link !== null,
				'link' => $link,
				'hasCaption' => $caption !== '',
				'caption' => $caption,
			];
		}

		return [
			'size' => $pixels,
			'hasTiles' => $tiles !== [],
			'tiles' => $tiles,
			'notes' => $this->notes( $parser, $tiles === [], $disallowedImages ),
		];
	}

	/**
	 * @param array<string, array{value?: mixed}> $row
	 */
	private function valueOf( array $row, string $variable ): string {
		$value = $row[$variable]['value'] ?? '';

		return is_string( $value ) ? $value : '';
	}

	/**
	 * Core's rule for external images in wikitext, without its check of the URL's form and its on-wiki allowlist.
	 */
	private function wikiAllowsImage( ParserOptions $options, string $url ): bool {
		if ( $options->getAllowExternalImages() ) {
			return true;
		}

		foreach ( (array)$options->getAllowExternalImagesFrom() as $allowedPrefix ) {
			if ( is_string( $allowedPrefix ) && $allowedPrefix !== '' && str_starts_with( $url, $allowedPrefix ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * @param array<string, array{value?: mixed}> $row
	 */
	private function linkOf( array $row ): ?string {
		$pageName = $this->valueOf( $row, 'page' );

		if ( $pageName !== '' ) {
			return Title::newFromText( $pageName )?->getLocalURL();
		}

		$subjectId = $this->subjectIdOf( $this->valueOf( $row, 'item' ) );

		return $subjectId === null ? null : SpecialPage::getTitleFor( 'Subject', $subjectId )->getLocalURL();
	}

	private function subjectIdOf( string $iri ): ?string {
		if ( !str_starts_with( $iri, $this->subjectIriBase ) ) {
			return null;
		}

		$subjectId = substr( $iri, strlen( $this->subjectIriBase ) );

		return SubjectId::isValidLocalId( $subjectId ) ? $subjectId : null;
	}

	/**
	 * @return string[]
	 */
	private function notes( Parser $parser, bool $noTiles, int $disallowedImages ): array {
		if ( $disallowedImages > 0 ) {
			return [ $parser->msg( 'neowiki-gallery-images-not-allowed' )->numParams( $disallowedImages )->text() ];
		}

		return $noTiles ? [ $parser->msg( 'neowiki-gallery-empty' )->text() ] : [];
	}

	/**
	 * @return array{0: string, noparse: true, isHTML: true}
	 */
	private function error( Message $message ): array {
		return $this->asHtml( Html::element( 'div', [ 'class' => 'error' ], $message->text() ) );
	}

	/**
	 * On one line, as the parser's block pass, which runs after HTML from a parser function is put back, would read a
	 * line break in the markup or in a title or caption as the start of a paragraph or list.
	 *
	 * @return array{0: string, noparse: true, isHTML: true}
	 */
	private function asHtml( string $html ): array {
		return [ preg_replace( '/\s*\n\s*/', ' ', $html ), 'noparse' => true, 'isHTML' => true ];
	}

}
