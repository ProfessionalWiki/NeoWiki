<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\REST;

use InvalidArgumentException;
use MediaWiki\MediaWikiServices;
use MediaWiki\Parser\ParserOptions;
use MediaWiki\Parser\ParserOutput;
use MediaWiki\Rest\Response;
use MediaWiki\Rest\SimpleHandler;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\Application\PageIdentifiersLookup;
use ProfessionalWiki\NeoWiki\Domain\Layout\Layout;
use ProfessionalWiki\NeoWiki\Domain\Layout\LayoutName;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectId;
use ProfessionalWiki\NeoWiki\EntryPoints\PreviewedLayoutParserOption;
use ProfessionalWiki\NeoWiki\EntryPoints\ViewParserFunction;
use ProfessionalWiki\NeoWiki\Infrastructure\LayoutPageTitle;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Persistence\MediaWiki\LayoutContentValidator;
use ProfessionalWiki\NeoWiki\Persistence\MediaWiki\LayoutPersistenceDeserializer;
use Wikimedia\ParamValidator\ParamValidator;

/**
 * Renders a View of a Layout of the `lua` View Type as the caller has it, unsaved. The parse runs `{{#view}}` on the page
 * hosting the Subject, reading as the caller, with the sent Layout in place of the saved one of its name.
 */
class PreviewLayoutApi extends SimpleHandler {

	use JsonBodyFieldAsSent;
	use ReadOnlyEndpoint;

	public function __construct(
		private readonly LayoutPersistenceDeserializer $layoutDeserializer,
		private readonly PageIdentifiersLookup $pageIdentifiersLookup,
		private readonly bool $rendersLuaViews,
	) {
	}

	public function run( string $layoutName ): Response {
		$body = $this->getValidatedBody();
		$layoutPage = LayoutPageTitle::of( $layoutName );

		if ( $layoutPage === null ) {
			return $this->badRequest( 'Invalid Layout name' );
		}

		// Put into the previewed wikitext, so checked first, as {{#view}} would not get to check it.
		if ( !SubjectId::isValid( $body['subjectId'] ) ) {
			return $this->badRequest( 'Invalid Subject ID' );
		}

		try {
			$layout = $this->layoutFrom( $layoutPage );
		} catch ( InvalidArgumentException $e ) {
			return $this->badRequest( 'Invalid Layout: ' . $e->getMessage() );
		}

		if ( !$this->rendersLuaViews || $layout->getType() !== ViewParserFunction::LUA_VIEW_TYPE ) {
			return $this->badRequest( 'Only a Layout of the lua View Type, on a wiki with Lua, renders on the server' );
		}

		$output = $this->parse( $layoutPage, $layout, $body['subjectId'] );

		return $this->getResponseFactory()->createJson( [
			'html' => $output->getContentHolderText(),
			'modules' => $output->getModules(),
			'moduleStyles' => $output->getModuleStyles(),
		] );
	}

	/**
	 * @throws InvalidArgumentException
	 */
	private function layoutFrom( Title $layoutPage ): Layout {
		$json = $this->jsonBodyFieldAsSent( 'layout' );
		$validator = LayoutContentValidator::newInstance();

		if ( !$validator->validate( $json ) ) {
			throw new InvalidArgumentException( implode( '; ', $validator->getErrors() ) );
		}

		return $this->layoutDeserializer->deserialize( new LayoutName( $layoutPage->getText() ), $json );
	}

	private function parse( Title $layoutPage, Layout $layout, string $subjectId ): ParserOutput {
		$page = $this->pageHosting( $subjectId ) ?? $layoutPage;
		$options = ParserOptions::newFromUser( $this->getAuthority()->getUser() );
		PreviewedLayoutParserOption::set( $options, $layout );

		if ( $page === $layoutPage ) {
			// As on a page showing the View, not as on the Layout page, whose JSON is always in English.
			$options->setTargetLanguage( MediaWikiServices::getInstance()->getContentLanguage() );
		}

		return MediaWikiServices::getInstance()->getParserFactory()->getInstance()
			->parse(
				'{{#view: subject=' . $subjectId . ' | layout=' . $layoutPage->getText() . ' }}',
				$page,
				$options
			)
			->runOutputPipeline( $options, [] );
	}

	/**
	 * Null where no page of this wiki hosts the Subject, or the caller may not read it and so may not learn its name.
	 */
	private function pageHosting( string $subjectId ): ?Title {
		$id = new SubjectId( $subjectId );
		$page = $id->isLocal() ? $this->pageIdentifiersLookup->getPageIdOfSubject( $id ) : null;

		if ( $page === null
			|| !NeoWikiExtension::getInstance()->newPageReadAuthorizer( $this->getAuthority() )->authorizeReadByPageId( $page->getId() ) ) {
			return null;
		}

		return Title::newFromID( $page->getId()->id );
	}

	private function badRequest( string $message ): Response {
		return $this->getResponseFactory()->createHttpError( 400, [
			'status' => 'error',
			'message' => $message,
		] );
	}

	public function getParamSettings(): array {
		return [
			'layoutName' => [
				self::PARAM_SOURCE => 'path',
				ParamValidator::PARAM_TYPE => 'string',
				ParamValidator::PARAM_REQUIRED => true,
				self::PARAM_DESCRIPTION => 'Name of the Layout, saved or not.',
			],
		];
	}

	public function getBodyParamSettings(): array {
		return [
			'subjectId' => [
				self::PARAM_SOURCE => 'body',
				ParamValidator::PARAM_TYPE => 'string',
				ParamValidator::PARAM_REQUIRED => true,
				self::PARAM_DESCRIPTION => 'ID of the Subject to render the View of.',
			],
			'layout' => [
				self::PARAM_SOURCE => 'body',
				ParamValidator::PARAM_TYPE => 'array',
				ParamValidator::PARAM_REQUIRED => true,
				self::PARAM_DESCRIPTION => 'The Layout to render with, in the JSON a Layout page holds.',
			],
		];
	}

}
