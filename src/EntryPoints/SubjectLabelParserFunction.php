<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints;

use MediaWiki\Parser\Parser;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\Application\SubjectResolver;

class SubjectLabelParserFunction {

	private const string ARG_PAGE = 'page';
	private const string ARG_SUBJECT = 'subject';

	public function __construct(
		private readonly SubjectResolver $subjectResolver,
	) {
	}

	/**
	 * @return array{0: string, noparse: true, isHTML: true}|string
	 */
	public function handle( Parser $parser, string ...$args ): string|array {
		$named = $this->classifyArgs( $parser, $args );

		if ( is_string( $named ) ) {
			return $named;
		}

		$label = $this->resolveLabel( $parser, $named );

		if ( $label === null ) {
			return '';
		}

		return [ htmlspecialchars( $label ), 'noparse' => true, 'isHTML' => true ];
	}

	/**
	 * @param string[] $args
	 * @return array<string, string>|string
	 */
	private function classifyArgs( Parser $parser, array $args ): array|string {
		$named = [];

		foreach ( $args as $arg ) {
			// {{#subject_label: }} arrives as one empty argument, and a stray pipe as another.
			if ( trim( $arg ) === '' ) {
				continue;
			}

			if ( !str_contains( $arg, '=' ) ) {
				return $this->renderError( $parser, trim( $arg ) );
			}

			[ $key, $value ] = explode( '=', $arg, 2 );
			$key = trim( $key );

			if ( $key !== self::ARG_PAGE && $key !== self::ARG_SUBJECT ) {
				return $this->renderError( $parser, $key !== '' ? $key : trim( $arg ) );
			}

			$value = trim( $value );

			if ( $value !== '' ) {
				$named[$key] = $value;
			}
		}

		return $named;
	}

	/**
	 * @param array<string, string> $named
	 */
	private function resolveLabel( Parser $parser, array $named ): ?string {
		if ( isset( $named[self::ARG_SUBJECT] ) ) {
			return $this->subjectResolver->resolveDisplayNameById( $named[self::ARG_SUBJECT] );
		}

		$title = isset( $named[self::ARG_PAGE] ) ? Title::newFromText( $named[self::ARG_PAGE] ) : $parser->getTitle();

		return $title === null ? null : $this->subjectResolver->resolveMainDisplayNameByTitle( $title );
	}

	/**
	 * Inline, since the label stands inside a sentence.
	 */
	private function renderError( Parser $parser, string $argument ): string {
		return '<span class="error">'
			. $parser->msg( 'neowiki-subject-label-error-unknown-arg', $argument )->escaped()
			. '</span>';
	}

}
