<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints\REST;

use MediaWiki\Context\RequestContext;
use MediaWiki\Rest\RequestData;
use MediaWiki\Tests\Rest\Handler\HandlerTestTrait;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;

/**
 * Needs the integration base class for the Schema pages it reads.
 *
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\REST\GetSchemaViolationsApi
 * @covers \ProfessionalWiki\NeoWiki\Persistence\MediaWiki\WikiPageSchemaViolationLookup
 * @covers \ProfessionalWiki\NeoWiki\Presentation\ListedViolationSerializer
 * @group Database
 */
class GetSchemaViolationsApiTest extends NeoWikiIntegrationTestCase {

	use HandlerTestTrait;

	private const string UNREADABLE_FOUNDED = '{"labels":{"de":"Firma"},'
		. '"propertyDefinitions":{"Name":{"type":"text"},"Founded":{"type":"number","minimum":"early"}}}';

	public function testListsWhatTheServerLeavesOutOfASchemaAsItIsNow(): void {
		$this->importSchema( 'Company', self::UNREADABLE_FOUNDED );

		$this->assertSame(
			[ [
				'schema' => 'Company',
				'schemaLabels' => [ 'de' => 'Firma' ],
				'propertyName' => 'Founded',
				'code' => 'unreadable-property-field',
				'args' => [ 'minimum', 'must be a number, not "early"' ],
			] ],
			$this->get()['violations']
		);
	}

	public function testListsNothingOfASchemaTheServerReadsWhole(): void {
		$this->createSchema( 'Company', '{"propertyDefinitions":{"Name":{"type":"text"}}}' );

		$this->assertSame( [], $this->get()['violations'] );
	}

	public function testLeavesOutTheSchemasTheReaderMayNotRead(): void {
		$this->importSchema( 'Company', self::UNREADABLE_FOUNDED );
		$this->importSchema( 'Person', '{"propertyDefinitions":{"1850":{"type":"text"}}}' );

		RequestContext::getMain()->setUser( $this->getTestUser()->getUser() );
		NeoWikiExtension::resetInstance();
		$this->setTemporaryHook(
			'getUserPermissionsErrors',
			static function ( $title, $user, $action, &$result ): bool {
				if ( $action === 'read' && $title->getText() === 'Company' ) {
					$result = [ 'badaccess-group0' ];
					return false;
				}
				return true;
			}
		);

		$this->assertSame( [ 'Person' ], array_column( $this->get()['violations'], 'schema' ) );
	}

	private function get(): array {
		return json_decode( $this->executeHandler(
			NeoWikiExtension::newGetSchemaViolationsApi(),
			new RequestData( [ 'method' => 'GET' ] )
		)->getBody()->getContents(), true );
	}

}
