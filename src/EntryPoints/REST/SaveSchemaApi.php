<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\REST;

use MediaWiki\Request\WebResponse;
use MediaWiki\Rest\LocalizedHttpException;
use MediaWiki\Rest\Response;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\EntryPoints\Content\SchemaContent;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Presentation\DocumentationUrl;
use Wikimedia\Message\MessageValue;
use Wikimedia\ParamValidator\ParamValidator;

class SaveSchemaApi extends SchemaPageWriteApi {

	use JsonBodyFieldAsSent;

	private ?string $schemaJson = null;

	protected function getActionParameters(): array {
		return [
			'action' => 'edit',
			'contentmodel' => SchemaContent::CONTENT_MODEL_ID,
			'text' => $this->getSchemaJson(),
			'summary' => $this->getComment(),
		];
	}

	/**
	 * Unicode-normalized as read, as the edit cannot normalize it: the JSON passed to it escapes all non-ASCII text.
	 */
	private function getSchemaJson(): string {
		$this->schemaJson ??= $this->jsonBodyFieldAsSent( 'schema' );

		return $this->schemaJson;
	}

	protected function mapActionModuleResult( array $data ): array {
		if ( ( $data['edit']['result'] ?? null ) !== 'Success' ) {
			// An extension can hold an edit back with a result instead of an error, as ConfirmEdit does to ask
			// for a CAPTCHA.
			throw new LocalizedHttpException(
				new MessageValue( 'hookaborted' ),
				400,
				[ 'actionModuleResult' => $data['edit'] ?? null ]
			);
		}

		return [ 'schema' => $this->presentSavedSchema() ];
	}

	/**
	 * Built from the JSON just saved, which the page stores reformatted but unchanged. The Schema lookup would
	 * serve the revision before it: a database replica's until the request ends, or the revision policy's until
	 * the new one is approved.
	 */
	private function presentSavedSchema(): array {
		$extension = NeoWikiExtension::getInstance();

		return $extension->getSchemaPresentationSerializer()->toArray(
			$extension->getPersistenceSchemaDeserializer()->deserialize(
				new SchemaName( $this->getSchemaPage()->getText() ),
				$this->getSchemaJson()
			)
		);
	}

	protected function mapActionModuleResponse(
		WebResponse $actionModuleResponse,
		array $actionModuleResult,
		Response $response
	): void {
		parent::mapActionModuleResponse( $actionModuleResponse, $actionModuleResult, $response );

		if ( $actionModuleResult['edit']['new'] ?? false ) {
			$response->setStatus( 201 );
		}
	}

	public function getBodyParamSettings(): array {
		return [
			'schema' => [
				self::PARAM_SOURCE => 'body',
				ParamValidator::PARAM_TYPE => 'array',
				ParamValidator::PARAM_REQUIRED => true,
				self::PARAM_DESCRIPTION => 'The whole Schema, in the shape GET /neowiki/v0/schema/{schemaName} returns under '
					. '`schema`. Format documented at ' . DocumentationUrl::SchemaFormat->value . '.',
			],
		] + parent::getBodyParamSettings();
	}

	protected function getCommentDescription(): string {
		return 'Optional edit summary.';
	}

}
