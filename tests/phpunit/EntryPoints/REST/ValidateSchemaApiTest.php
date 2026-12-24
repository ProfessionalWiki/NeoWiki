<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints\REST;

use MediaWiki\Permissions\Authority;
use MediaWiki\Rest\RequestData;
use MediaWiki\Rest\ResponseInterface;
use MediaWiki\Tests\Rest\Handler\HandlerTestTrait;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\EntryPoints\REST\ValidateSchemaApi;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubject;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiMockAuthorityTrait;

/**
 * Needs the database for the pages relation targets are looked up on.
 *
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\REST\ValidateSchemaApi
 * @group Database
 */
class ValidateSchemaApiTest extends NeoWikiIntegrationTestCase {

	use HandlerTestTrait;
	use NeoWikiMockAuthorityTrait;

	private const string TARGET_ID = 'srt111111111aaa';

	private const string SCHEMA_WITH_RELATION = '{ "propertyDefinitions": { "Owner": {
		"type": "relation", "targetSchemas": [ "Person" ], "default": [ { "target": "' . self::TARGET_ID . '" } ]
	} } }';

	public function testReportsTheViolationsOfInitialValues(): void {
		$response = $this->validate(
			'{ "propertyDefinitions": { "Height": { "type": "number", "maximum": 5, "default": 9 } } }'
		);

		$violations = $this->violationsIn( $response );
		$this->assertSame( 200, $response->getStatusCode() );
		$this->assertSame( [ 'Height' ], array_column( $violations, 'propertyName' ) );
		$this->assertSame( [ 'max-value' ], array_column( $violations, 'code' ) );
	}

	public function testRefusesACallerWhoMayNotEditSchemas(): void {
		$response = $this->validate(
			'{ "propertyDefinitions": {} }',
			$this->mockRegisteredAuthorityWithoutPermissions( [ 'neowiki-schema-edit' ] )
		);

		$this->assertSame( 403, $response->getStatusCode() );
	}

	public function testAcceptsASchemaWithoutProperties(): void {
		$response = $this->validate( '{ "propertyDefinitions": {} }' );

		$this->assertSame( 200, $response->getStatusCode() );
		$this->assertSame( [], $this->violationsIn( $response ) );
	}

	/**
	 * @dataProvider unreadableSchemaProvider
	 */
	public function testRefusesASchemaItCannotRead( string $schemaJson ): void {
		$this->assertSame( 400, $this->validate( $schemaJson )->getStatusCode() );
	}

	/**
	 * @return iterable<string, array{string}>
	 */
	public static function unreadableSchemaProvider(): iterable {
		yield 'property definition that is no object' => [ '{ "propertyDefinitions": { "Height": "number" } }' ];
		yield 'field its Property Type cannot use' => [ '{ "propertyDefinitions": { "Open": { "type": "boolean", "default": "yes" } } }' ];
		yield 'property name of only digits' => [ '{ "propertyDefinitions": { "2024": { "type": "number", "maximum": 5, "default": 9 } } }' ];
		yield 'initial value that does not fit its Property Type' => [
			'{ "propertyDefinitions": { "Height": { "type": "number", "default": "tall" } } }'
		];
		// The JSON Schema of Schemas does not check the definition under such a name.
		yield 'property name with a line feed' => [ '{ "propertyDefinitions": { "a\\nb": "number" } }' ];
	}

	public function testReportsATargetWithASchemaTheRelationDoesNotAccept(): void {
		$this->createTargetPage();

		$response = $this->validate( self::SCHEMA_WITH_RELATION );

		$this->assertSame(
			[ 'relation-target-schema-mismatch' ],
			array_column( $this->violationsIn( $response ), 'code' )
		);
	}

	public function testReportsATargetTheCallerMayNotReadAsNotFound(): void {
		$targetPageId = $this->createTargetPage();

		$response = $this->validate( self::SCHEMA_WITH_RELATION, $this->authorityThatCannotReadPageId( $targetPageId ) );

		$this->assertSame(
			[ 'relation-target-not-found' ],
			array_column( $this->violationsIn( $response ), 'code' )
		);
	}

	public function testNeedsNoWriteAccess(): void {
		$this->assertFalse( ( new ValidateSchemaApi() )->needsWriteAccess() );
	}

	private function createTargetPage(): int {
		$revision = $this->createPageWithSubjects(
			'TargetPage',
			TestSubject::build( id: self::TARGET_ID, schemaName: new SchemaName( 'Whereabouts' ) )
		);

		$this->assertNotNull( $revision );

		return $revision->getPageId();
	}

	private function validate( string $schemaJson, ?Authority $authority = null ): ResponseInterface {
		return $this->executeHandler(
			new ValidateSchemaApi(),
			new RequestData( [
				'method' => 'POST',
				'pathParams' => [],
				'bodyContents' => '{ "schema": ' . $schemaJson . ' }',
				'headers' => [ 'Content-Type' => 'application/json' ],
			] ),
			authority: $authority ?? $this->mockRegisteredUltimateAuthority()
		);
	}

	/**
	 * @return array<int, array<string, mixed>>
	 */
	private function violationsIn( ResponseInterface $response ): array {
		$response->getBody()->rewind();

		return json_decode( $response->getBody()->getContents(), true )['violations'];
	}

}
