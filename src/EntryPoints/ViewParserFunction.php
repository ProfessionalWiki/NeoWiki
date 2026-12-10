<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints;

use Closure;
use MediaWiki\Parser\Parser;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\Application\LayoutLookup;
use ProfessionalWiki\NeoWiki\Application\PageSubjectsLookup;
use ProfessionalWiki\NeoWiki\Domain\Layout\Layout;
use ProfessionalWiki\NeoWiki\Domain\Layout\LayoutName;
use ProfessionalWiki\NeoWiki\Domain\Page\PageId;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectId;
use ProfessionalWiki\NeoWiki\Infrastructure\LayoutPageTitle;
use ProfessionalWiki\NeoWiki\Presentation\ViewHtmlBuilder;

class ViewParserFunction {

	private const string ARG_SUBJECT = 'subject';
	private const string ARG_LAYOUT = 'layout';

	public const string LUA_VIEW_TYPE = 'lua';
	public const string LUA_VIEW_FUNCTION = 'view';
	private const string LUA_MODULE_SETTING = 'module';

	/**
	 * Emits a marker that the frontend fills per viewer over the REST API, so the parse-time work is
	 * the same for every reader: the page's Main Subject id is read publicly, not as a parsing
	 * authority ({@see ParserAuthority}), and the output stays out of the per-class cache keying.
	 * A View whose Layout has the `lua` View Type is the exception: its module renders it during the
	 * parse. The Layout is read only where Lua is available and a Layout is named, so that a page
	 * naming none keeps one parser cache entry for everyone.
	 *
	 * @param Closure(Parser): LayoutLookup $layoutLookup
	 */
	public function __construct(
		private readonly PageSubjectsLookup $pageSubjectsLookup,
		private readonly bool $luaAvailable,
		private readonly Closure $layoutLookup,
	) {
	}

	/**
	 * @return string|array{0: string, noparse: true, isHTML: true}|array{0: string, noparse: false}
	 */
	public function handle( Parser $parser, string ...$args ): string|array {
		$parsed = $this->parseArgs( $parser, $args );

		if ( is_string( $parsed ) ) {
			return $parsed;
		}

		[ $explicitSubjectId, $layoutName ] = $parsed;

		$resolvedSubjectId = $explicitSubjectId ?? $this->resolveMainSubjectId( $parser );

		if ( $resolvedSubjectId === null ) {
			return '';
		}

		$luaLayout = $this->findLuaLayout( $parser, $layoutName );

		if ( $luaLayout !== null ) {
			return $this->renderThroughLua( $parser, $luaLayout, $resolvedSubjectId );
		}

		return [
			ViewHtmlBuilder::viewPlaceholderHtml( $resolvedSubjectId, $layoutName ),
			'noparse' => true,
			'isHTML' => true,
		];
	}

	/**
	 * Read by the name of its page, which is also what the module is given: the name as written may hold a namespace
	 * or a fragment.
	 */
	private function findLuaLayout( Parser $parser, ?string $layoutName ): ?Layout {
		$page = $this->luaAvailable && $layoutName !== null ? LayoutPageTitle::of( $layoutName ) : null;

		if ( $page === null ) {
			return null;
		}

		$layout = ( $this->layoutLookup )( $parser )->getLayout( new LayoutName( $page->getText() ) );

		return $layout?->getType() === self::LUA_VIEW_TYPE ? $layout : null;
	}

	/**
	 * Expands to the module's {{#invoke}}, so that a module failure shows as Scribunto's script error and
	 * the module is recorded as a template of the page. Each value put in the wikitext is a Subject id or
	 * the text of a page name, none of which can hold the pipe or braces that would change the invocation.
	 *
	 * @return string|array{0: string, noparse: false}
	 */
	private function renderThroughLua( Parser $parser, Layout $layout, string $subjectId ): string|array {
		$module = $this->moduleOf( $layout );

		if ( $module === null ) {
			return $this->renderError( $parser, 'neowiki-view-error-lua-module', $layout->getName()->getText() );
		}

		if ( !SubjectId::isValid( $subjectId ) ) {
			return '';
		}

		return [
			'{{#invoke:' . $module->getText() . '|' . self::LUA_VIEW_FUNCTION
				. '|subject=' . $subjectId
				. '|layout=' . $layout->getName()->getText() . '}}',
			'noparse' => false,
		];
	}

	private function moduleOf( Layout $layout ): ?Title {
		$moduleName = $layout->getSettings()[self::LUA_MODULE_SETTING] ?? null;

		if ( !is_string( $moduleName ) ) {
			return null;
		}

		$module = Title::newFromText( $moduleName, NS_MODULE );

		return $module !== null && $module->inNamespace( NS_MODULE ) ? $module : null;
	}

	/**
	 * @param string[] $args
	 * @return array{0: ?string, 1: ?string}|string
	 */
	private function parseArgs( Parser $parser, array $args ): array|string {
		$classified = $this->classifyArgs( $parser, $args );

		if ( is_string( $classified ) ) {
			return $classified;
		}

		[ $positional, $named ] = $classified;

		if ( count( $positional ) > 1 ) {
			return $this->renderError( $parser, 'neowiki-view-error-extra-positional', $positional[1] );
		}

		return $this->resolveSubjectAndLayout( $parser, $positional[0] ?? '', $named );
	}

	/**
	 * @param string[] $args
	 * @return array{0: string[], 1: array<string, string>}|string
	 */
	private function classifyArgs( Parser $parser, array $args ): array|string {
		$positional = [];
		$named = [];

		foreach ( $args as $arg ) {
			if ( !str_contains( $arg, '=' ) ) {
				$positional[] = trim( $arg );
				continue;
			}

			[ $key, $value ] = explode( '=', $arg, 2 );
			$key = trim( $key );

			if ( $key !== self::ARG_SUBJECT && $key !== self::ARG_LAYOUT ) {
				return $this->renderError(
					$parser,
					'neowiki-view-error-unknown-arg',
					$key !== '' ? $key : $arg
				);
			}

			$named[$key] = trim( $value );
		}

		return [ $positional, $named ];
	}

	/**
	 * @param array<string, string> $named
	 * @return array{0: ?string, 1: ?string}|string
	 */
	private function resolveSubjectAndLayout( Parser $parser, string $positionalSubject, array $named ): array|string {
		$namedSubject = $named[self::ARG_SUBJECT] ?? '';

		if ( $positionalSubject !== '' && $namedSubject !== '' ) {
			return $this->renderError( $parser, 'neowiki-view-error-conflicting-subject' );
		}

		$subjectId = $this->pickSubjectId( $positionalSubject, $namedSubject );
		$layoutName = ( $named[self::ARG_LAYOUT] ?? '' ) !== '' ? $named[self::ARG_LAYOUT] : null;

		return [ $subjectId, $layoutName ];
	}

	private function pickSubjectId( string $positional, string $named ): ?string {
		if ( $positional !== '' ) {
			return $positional;
		}

		if ( $named !== '' ) {
			return $named;
		}

		return null;
	}

	private function renderError( Parser $parser, string $messageKey, ?string $insertion = null ): string {
		$message = $insertion === null
			? $parser->msg( $messageKey )
			: $parser->msg( $messageKey, $insertion );

		return '<div class="error">' . $message->escaped() . '</div>';
	}

	private function resolveMainSubjectId( Parser $parser ): ?string {
		$title = $parser->getTitle();

		if ( $title === null ) {
			return null;
		}

		$pageId = $title->getArticleID();

		if ( $pageId === 0 ) {
			return null;
		}

		return $this->pageSubjectsLookup->getPageSubjects( new PageId( $pageId ) )->getMainSubject()?->id->text;
	}

}
