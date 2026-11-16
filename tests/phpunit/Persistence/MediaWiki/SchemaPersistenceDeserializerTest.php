<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Persistence\MediaWiki;

use ProfessionalWiki\NeoWiki\Tests\Data\TestSources;
use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\TextProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\UnregisteredTypeProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\Schema;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\Validation\SchemaViolation;
use ProfessionalWiki\NeoWiki\Persistence\MediaWiki\SchemaPersistenceDeserializer;
use ProfessionalWiki\NeoWiki\Presentation\SchemaPresentationSerializer;

/**
 * @covers \ProfessionalWiki\NeoWiki\Persistence\MediaWiki\SchemaPersistenceDeserializer
 * @covers \ProfessionalWiki\NeoWiki\Domain\Schema\Property\UnregisteredTypeProperty
 */
class SchemaPersistenceDeserializerTest extends TestCase {

	private const SCHEMA_JSON = <<<'JSON'
		{
		    "description": "Test Schema",
		    "propertyDefinitions": {
		        "Name": {
		            "type": "text",
		            "description": "",
		            "required": true,
		            "default": null,
		            "multiple": false,
		            "uniqueItems": false,
		            "minLength": null,
		            "maxLength": null
		        },
		        "Swatch": {
		            "type": "color",
		            "description": "The brand color",
		            "required": false,
		            "default": "#ff5733",
		            "allowedColors": [ "#ff5733", "#33ff57" ]
		        }
		    }
		}
		JSON;

	public function testKeepsPropertyOfUnregisteredType(): void {
		$schema = $this->deserialize();

		$this->assertTrue( $schema->hasProperty( 'Swatch' ) );
		$this->assertInstanceOf( UnregisteredTypeProperty::class, $schema->getProperty( 'Swatch' ) );
		$this->assertSame( 'color', $schema->getProperty( 'Swatch' )->getPropertyType() );
	}

	public function testKeepsPropertiesOfRegisteredTypes(): void {
		$this->assertInstanceOf( TextProperty::class, $this->deserialize()->getProperty( 'Name' ) );
	}

	public function testKeepsCoreFieldsOfUnregisteredType(): void {
		$property = $this->deserialize()->getProperty( 'Swatch' );

		$this->assertSame( 'The brand color', $property->getDescription() );
		$this->assertFalse( $property->isRequired() );
		$this->assertSame( '#ff5733', $property->getDefault() );
	}

	public function testKeepsTypeSpecificFieldsOfUnregisteredType(): void {
		$this->assertSame(
			[ 'allowedColors' => [ '#ff5733', '#33ff57' ] ],
			$this->deserialize()->getProperty( 'Swatch' )->nonCoreToJson()
		);
	}

	/**
	 * Guards against a re-save dropping the type-specific fields of a property whose
	 * type is not registered. The Schema is served to editors via this serializer.
	 */
	public function testReserializationPreservesUnregisteredTypeProperty(): void {
		$this->assertJsonStringEqualsJsonString(
			self::SCHEMA_JSON,
			( new SchemaPresentationSerializer() )->serialize( $this->deserialize() )
		);
	}

	public function testSkipsStructurallyInvalidPropertyOfRegisteredType(): void {
		$json = '{"propertyDefinitions": {"Age": {"type": "boolean", "default": "not a boolean"}}}';

		$this->assertFalse( $this->deserialize( $json )->hasProperty( 'Age' ) );
	}

	/**
	 * @dataProvider propertyWithoutUsableTypeProvider
	 */
	public function testSkipsPropertyWithoutAUsableType( string $propertyJson ): void {
		$json = '{"propertyDefinitions": {"Broken": ' . $propertyJson . ', "Name": {"type": "text"}}}';

		$schema = $this->deserialize( $json );

		$this->assertFalse( $schema->hasProperty( 'Broken' ) );
		$this->assertTrue( $schema->hasProperty( 'Name' ) );
	}

	public static function propertyWithoutUsableTypeProvider(): iterable {
		yield 'no type key' => [ '{"description": "no type"}' ];
		yield 'null type' => [ '{"type": null}' ];
		yield 'non-string type' => [ '{"type": 42}' ];
		yield 'empty type' => [ '{"type": ""}' ];
	}

	public function testReadsTheDeclarationThatTheSubjectsAreDependent(): void {
		$json = '{"subjectsAreDependent": true, "propertyDefinitions": {}}';

		$this->assertTrue( $this->deserialize( $json )->subjectsAreDependent() );
	}

	/**
	 * @dataProvider standaloneDeclarationProvider
	 */
	public function testSubjectsAreStandaloneUnlessTheSchemaDeclaresThemDependent( string $json ): void {
		$this->assertFalse( $this->deserialize( $json )->subjectsAreDependent() );
	}

	public static function standaloneDeclarationProvider(): iterable {
		yield 'absent' => [ '{"propertyDefinitions": {}}' ];
		yield 'false' => [ '{"subjectsAreDependent": false, "propertyDefinitions": {}}' ];
		yield 'not a boolean' => [ '{"subjectsAreDependent": "yes", "propertyDefinitions": {}}' ];
	}

	public function testReadsTheDeclarationThatTheSubjectsAreControlled(): void {
		$json = '{"subjectsAreControlled": true, "propertyDefinitions": {}}';

		$this->assertTrue( $this->deserialize( $json )->subjectsAreControlled() );
	}

	/**
	 * @dataProvider uncontrolledDeclarationProvider
	 */
	public function testSubjectsAreNotControlledUnlessTheSchemaDeclaresThemControlled( string $json ): void {
		$this->assertFalse( $this->deserialize( $json )->subjectsAreControlled() );
	}

	public static function uncontrolledDeclarationProvider(): iterable {
		yield 'absent' => [ '{"propertyDefinitions": {}}' ];
		yield 'false' => [ '{"subjectsAreControlled": false, "propertyDefinitions": {}}' ];
		yield 'not a boolean' => [ '{"subjectsAreControlled": "yes", "propertyDefinitions": {}}' ];
	}

	public function testReadsLabelsTrimmedUnderLowercaseTagsWithoutEmptyOnes(): void {
		$json = '{"labels": {"zh-Hant": " 公司 ", "de": "  ", "nl": 42}, "propertyDefinitions": {}}';

		$this->assertSame( [ 'zh-hant' => '公司' ], $this->deserialize( $json )->getLabels() );
	}

	public function testLeavesOutNothingOfASchemaItCanReadWhole(): void {
		$this->assertSame( [], $this->newDeserializer()->leftOutProperties( self::SCHEMA_JSON ) );
	}

	public function testSaysWhichFieldOfALeftOutPropertyItsTypeCannotRead(): void {
		$json = '{"propertyDefinitions": {"Name": {"type": "text"}, "Nickname": {"type": "text", "minLength": "five"}, '
			. '"Motto": {"type": "text"}}}';

		$this->assertEquals(
			[ new SchemaViolation( 'Nickname', SchemaViolation::UNREADABLE_PROPERTY_FIELD, [ 'minLength', 'must be a whole number, not "five"' ] ) ],
			$this->newDeserializer()->leftOutProperties( $json )
		);
	}

	public function testListsAPropertyLeftOutForWantingAUsableType(): void {
		$json = '{"propertyDefinitions": {"Broken": {"type": 42}}}';

		$this->assertEquals(
			[ new SchemaViolation( 'Broken', SchemaViolation::UNREADABLE_PROPERTY_DEFINITION ) ],
			$this->newDeserializer()->leftOutProperties( $json )
		);
	}

	public function testLeavesOutAPropertyWhoseDefinitionIsNoObject(): void {
		$json = '{"propertyDefinitions": {"Broken": "text", "Name": {"type": "text"}}}';

		$this->assertEquals(
			[ new SchemaViolation( 'Broken', SchemaViolation::UNREADABLE_PROPERTY_DEFINITION ) ],
			$this->newDeserializer()->leftOutProperties( $json )
		);
	}

	/**
	 * @dataProvider coreFieldOfTheWrongTypeProvider
	 */
	public function testSaysWhichCoreFieldOfALeftOutPropertyHasTheWrongType( string $definitionJson, array $args ): void {
		$json = '{"propertyDefinitions": {"Broken": ' . $definitionJson . '}}';

		$this->assertEquals(
			[ new SchemaViolation( 'Broken', SchemaViolation::UNREADABLE_PROPERTY_FIELD, $args ) ],
			$this->newDeserializer()->leftOutProperties( $json )
		);
	}

	public static function coreFieldOfTheWrongTypeProvider(): iterable {
		yield 'required' => [ '{"type": "text", "required": "yes"}', [ 'required', 'must be true or false, not "yes"' ] ];
		yield 'description' => [ '{"type": "text", "description": 5}', [ 'description', 'must be text, not 5' ] ];
	}

	public function testReadsASchemaDescriptionThatIsNoTextAsNone(): void {
		$this->assertSame( '', $this->deserialize( '{"description": 5, "propertyDefinitions": {}}' )->getDescription() );
	}

	public function testListsAPropertyLeftOutForItsNumericName(): void {
		$json = '{"propertyDefinitions": {"1850": {"type": "text"}}}';

		$this->assertEquals(
			[ new SchemaViolation( '1850', SchemaViolation::NUMERIC_PROPERTY_NAME ) ],
			$this->newDeserializer()->leftOutProperties( $json )
		);
	}

	public function testLeavesOutNothingOfJsonThatIsNoSchema(): void {
		$this->assertSame( [], $this->newDeserializer()->leftOutProperties( '"Not a Schema"' ) );
	}

	private function deserialize( string $json = self::SCHEMA_JSON ): Schema {
		return $this->newDeserializer()->deserialize( new SchemaName( 'TestSchema' ), $json );
	}

	private function newDeserializer(): SchemaPersistenceDeserializer {
		return new SchemaPersistenceDeserializer( TestSources::newPropertyTypeRegistry() );
	}

}
