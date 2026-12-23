<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\REST;

use InvalidArgumentException;
use MediaWiki\Rest\Response;
use MediaWiki\Rest\SimpleHandler;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinition;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinitions;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyNameRules;
use ProfessionalWiki\NeoWiki\Domain\Schema\Schema;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Persistence\MediaWiki\SchemaContentValidator;
use ProfessionalWiki\NeoWiki\Presentation\DocumentationUrl;
use ProfessionalWiki\NeoWiki\Presentation\ViolationSerializer;
use Wikimedia\ParamValidator\ParamValidator;

class ValidateSchemaApi extends SimpleHandler {

	private const string RIGHT = 'neowiki-schema-edit';

	public function run(): Response {
		// Reading a Schema a caller makes up can take long, so only those who may save one can have it read.
		if ( !$this->getAuthority()->isAllowed( self::RIGHT ) ) {
			return $this->getResponseFactory()->createHttpError( 403, [
				'status' => 'error',
				'message' => 'You do not have permission to edit Schemas.',
			] );
		}

		$query = NeoWikiExtension::getInstance()->newValidateInitialValuesQuery( $this->getAuthority() );

		try {
			$violations = $query->validate( $this->getSchema() );
		} catch ( InvalidArgumentException $e ) {
			return $this->getResponseFactory()->createHttpError( 400, [
				'status' => 'error',
				'message' => $e->getMessage(),
			] );
		}

		return $this->getResponseFactory()->createJson( [
			'violations' => ViolationSerializer::serializeMany( $violations ),
		] );
	}

	/**
	 * @throws InvalidArgumentException
	 */
	private function getSchema(): Schema {
		$json = SchemaRequestBody::getSchemaJson( $this->getRequest() );
		$validator = SchemaContentValidator::newInstance();

		if ( !$validator->validate( $json ) ) {
			throw new InvalidArgumentException( 'Invalid Schema: ' . json_encode( $validator->getErrors() ) );
		}

		return new Schema(
			// A Schema that is not saved need not have a name yet, and none of its initial values depend on it.
			name: new SchemaName( 'Unsaved' ),
			description: '',
			properties: $this->readProperties( json_decode( $json, true )['propertyDefinitions'] ),
			subjectsAreDependent: false,
			subjectsAreControlled: false,
		);
	}

	/**
	 * Unlike reading a saved Schema, refuses what it cannot read: leaving it out would report its initial value as valid.
	 *
	 * @param array<array-key, mixed> $propertyDefinitions
	 *
	 * @throws InvalidArgumentException
	 */
	private function readProperties( array $propertyDefinitions ): PropertyDefinitions {
		$propertyTypes = NeoWikiExtension::getInstance()->getPropertyTypeLookup();
		$properties = [];

		foreach ( $propertyDefinitions as $name => $definition ) {
			PropertyNameRules::assertValid( (string)$name );
			$properties[(string)$name] = PropertyDefinition::fromJson( $definition, $propertyTypes );
		}

		return new PropertyDefinitions( $properties );
	}

	public function getBodyParamSettings(): array {
		return [
			'schema' => [
				self::PARAM_SOURCE => 'body',
				ParamValidator::PARAM_TYPE => 'array',
				ParamValidator::PARAM_REQUIRED => true,
				self::PARAM_DESCRIPTION => 'The Schema whose initial values to validate. Format documented at '
					. DocumentationUrl::SchemaFormat->value . '.',
			],
		];
	}

	public function needsWriteAccess(): bool {
		return false;
	}

}
