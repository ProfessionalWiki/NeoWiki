<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\ReleaseContent;

use ProfessionalWiki\NeoWiki\Domain\Schema\Property\UnregisteredTypeProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\Schema;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Presentation\SchemaPresentationSerializer;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;

/**
 * Integration test: optional Property Types are turned on in MediaWiki config, which only the integration base class
 * overrides.
 *
 * @covers \ProfessionalWiki\NeoWiki\Persistence\MediaWiki\SchemaPersistenceDeserializer
 */
class ReleasedSchemasTest extends NeoWikiIntegrationTestCase {

	use ReadsReleaseContent;
	use TurnsOnOptionalPropertyTypes;

	protected function setUp(): void {
		parent::setUp();
		$this->turnOnOptionalPropertyTypes();
	}

	/**
	 * @dataProvider schemaProvider
	 */
	public function testReadsTheSchemaAsStored( string $release, string $schemaName ): void {
		$stored = self::decodedReleaseContent( $release, 'Schema', $schemaName );
		$written = json_decode( ( new SchemaPresentationSerializer() )->serialize( $this->readSchema( $release, $schemaName ) ), true );

		$this->assertSame( array_keys( $stored['propertyDefinitions'] ), array_keys( $written['propertyDefinitions'] ) );

		unset( $stored['propertyDefinitions'], $written['propertyDefinitions'] );

		$this->assertEquals( $this->inCanonicalForm( $stored + [ 'description' => '' ] ), $written );
	}

	public static function schemaProvider(): iterable {
		return self::releaseContentPages( 'Schema' );
	}

	/**
	 * @dataProvider propertyProvider
	 */
	public function testReadsEveryPropertyDefinitionAsStored( string $release, string $schemaName, string $propertyName ): void {
		$property = $this->readSchema( $release, $schemaName )->getProperty( $propertyName );
		$stored = self::decodedReleaseContent( $release, 'Schema', $schemaName )['propertyDefinitions'][$propertyName];

		$this->assertNotInstanceOf( UnregisteredTypeProperty::class, $property );
		$this->assertEquals(
			$this->inCanonicalForm( $stored ),
			array_intersect_key( $property->toJson(), $stored )
		);
	}

	public static function propertyProvider(): iterable {
		foreach ( self::releaseContentPages( 'Schema' ) as [ $release, $schemaName ] ) {
			$properties = self::decodedReleaseContent( $release, 'Schema', $schemaName )['propertyDefinitions'];

			foreach ( array_keys( $properties ) as $propertyName ) {
				yield "$release $schemaName: $propertyName" => [ $release, $schemaName, (string)$propertyName ];
			}
		}
	}

	private function readSchema( string $release, string $schemaName ): Schema {
		return NeoWikiExtension::getInstance()->getPersistenceSchemaDeserializer()->deserialize(
			new SchemaName( $schemaName ),
			self::releaseContent( $release, 'Schema', $schemaName )
		);
	}

	/**
	 * The canonical form writes a Constraint with the default severity as its bare value, and labels under lowercase
	 * language tags.
	 */
	private function inCanonicalForm( array $fields ): array {
		if ( array_key_exists( 'labels', $fields ) ) {
			$fields['labels'] = array_change_key_case( $fields['labels'] );
		}

		return array_map(
			static fn ( mixed $value ): mixed => is_array( $value ) && ( $value['severity'] ?? null ) === 'warning'
				? $value['value'] ?? true
				: $value,
			$fields
		);
	}

}
