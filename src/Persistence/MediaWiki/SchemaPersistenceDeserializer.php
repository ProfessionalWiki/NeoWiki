<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Persistence\MediaWiki;

use InvalidArgumentException;
use ProfessionalWiki\NeoWiki\Domain\Schema\InvalidFieldException;
use ProfessionalWiki\NeoWiki\Domain\Schema\Labels;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinition;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinitions;
use ProfessionalWiki\NeoWiki\Domain\Schema\Schema;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\PropertyTypeLookup;
use ProfessionalWiki\NeoWiki\Domain\Validation\SchemaViolation;
use ProfessionalWiki\NeoWiki\Presentation\SchemaPresentationSerializer;

/**
 * MediaWiki revision SPECIFIC deserializer. Not for general use such as in the presentation layer.
 *
 * Related @see SchemaPresentationSerializer
 */
class SchemaPersistenceDeserializer {

	public function __construct(
		private readonly PropertyTypeLookup $propertyTypeLookup,
	) {
	}

	/**
	 * @throws InvalidArgumentException
	 */
	public function deserialize( SchemaName $schemaName, string $json ): Schema {
		$json = json_decode( $json, true );

		if ( !is_array( $json ) ) {
			throw new InvalidArgumentException( 'Invalid JSON' );
		}

		return new Schema(
			name: $schemaName,
			// Not every Schema page passed the save check: imports skip it.
			description: is_string( $json['description'] ?? null ) ? $json['description'] : '',
			properties: $this->propertiesFromJson( $json ),
			subjectsAreDependent: ( $json['subjectsAreDependent'] ?? false ) === true,
			subjectsAreControlled: ( $json['subjectsAreControlled'] ?? false ) === true,
			labels: Labels::fromJson( $json['labels'] ?? [] ),
		);
	}

	/**
	 * The Property Definitions that deserialize() leaves out of the Schema, and why.
	 *
	 * @return SchemaViolation[]
	 */
	public function leftOutProperties( string $json ): array {
		$json = json_decode( $json, true );

		return is_array( $json ) ? $this->readProperties( $json )['leftOut'] : [];
	}

	private function propertiesFromJson( array $json ): PropertyDefinitions {
		return new PropertyDefinitions( $this->readProperties( $json )['properties'] );
	}

	/**
	 * Properties of an unregistered type are not left out here: PropertyDefinition::fromJson
	 * preserves them. Only definitions of the wrong shape and integer names are.
	 *
	 * @return array{properties: array<string, PropertyDefinition>, leftOut: SchemaViolation[]}
	 */
	private function readProperties( array $json ): array {
		$properties = [];
		$leftOut = [];

		foreach ( $json['propertyDefinitions'] ?? [] as $propertyName => $property ) {
			if ( !is_string( $propertyName ) ) {
				$leftOut[] = new SchemaViolation( (string)$propertyName, SchemaViolation::NUMERIC_PROPERTY_NAME );
				continue;
			}

			if ( !is_array( $property ) ) {
				$leftOut[] = new SchemaViolation( $propertyName, SchemaViolation::UNREADABLE_PROPERTY_DEFINITION );
				continue;
			}

			try {
				$properties[$propertyName] = PropertyDefinition::fromJson( $property, $this->propertyTypeLookup );
			}
			catch ( InvalidFieldException $exception ) {
				$leftOut[] = new SchemaViolation(
					$propertyName,
					SchemaViolation::UNREADABLE_PROPERTY_FIELD,
					[ $exception->field, $exception->reason ]
				);
			}
			catch ( InvalidArgumentException ) {
				$leftOut[] = new SchemaViolation( $propertyName, SchemaViolation::UNREADABLE_PROPERTY_DEFINITION );
			}
		}

		return [ 'properties' => $properties, 'leftOut' => $leftOut ];
	}

}
