<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Maintenance;

use MediaWiki\Page\PageIdentity;
use MediaWiki\Status\Status;
use MediaWiki\Tests\Maintenance\MaintenanceBaseTestCase;
use MediaWiki\Title\Title;
use MockHttpTrait;
use ProfessionalWiki\NeoWiki\Maintenance\ImportDemoData;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;

// The maintenance script is not PSR-4 autoloadable (it lives outside src/), so load it explicitly.
// Its RUN_MAINTENANCE_IF_MAIN guard is a no-op under PHPUnit, so this does not execute the script.
require_once __DIR__ . '/../../../maintenance/ImportDemoData.php';

/**
 * @covers \ProfessionalWiki\NeoWiki\Maintenance\ImportDemoData
 * @group Database
 */
class ImportDemoDataTest extends MaintenanceBaseTestCase {

	use MockHttpTrait;

	private const string REFUSAL = 'Refused by ImportDemoDataTest';

	protected function setUp(): void {
		parent::setUp();
		// The singleton caches Schemas by page and revision id, which repeat across tests' temp tables.
		NeoWikiExtension::resetInstance();
	}

	protected function getMaintenanceClass(): string {
		return ImportDemoData::class;
	}

	public function testDemoDataImportsIntoAFreshWiki(): void {
		$this->assertTrue( $this->maintenance->execute(), $this->getActualOutput() );
	}

	public function testRefusedSaveFailsTheRunNamingThePageAndTheReason(): void {
		$this->refuseEverySave();

		$this->assertFalse( $this->maintenance->execute() );
		$this->expectOutputRegex( '/Mapping:EDM: ' . self::REFUSAL . '/' );
	}

	public function testDemoQueriesUseTheConfiguredRdfBaseUri(): void {
		$this->overrideConfigValue( 'NeoWikiRdfBaseUri', 'https://data.example.org/ns/' );

		$this->maintenance->execute();

		$this->assertStringContainsString( 'https://data.example.org/ns/schema/', $this->getPageText( 'Developers' ) );
	}

	public function testNoDemoPageKeepsTheRdfBaseUriPlaceholder(): void {
		$this->configureAStoreHoldingEveryDemoProjection();

		$this->maintenance->execute();

		$this->assertSame( [], $this->getPagesContaining( '${RDF_BASE_URI}' ) );
	}

	private function refuseEverySave(): void {
		$this->setTemporaryHook(
			'MultiContentSave',
			static function ( $renderedRevision, $user, $summary, $flags, Status $hookStatus ): bool {
				$hookStatus->fatal( 'rawmessage', self::REFUSAL );
				return false;
			}
		);
	}

	/**
	 * The SPARQL demo pages are imported only when the queried store holds their projections.
	 */
	private function configureAStoreHoldingEveryDemoProjection(): void {
		$this->installMockHttp( $this->makeFakeHttpRequest( '', 200 ) );
		$this->overrideConfigValue( 'NeoWikiSparqlStores', [
			[ 'updateUrl' => 'https://sparql.example/update', 'projection' => 'native' ],
			[ 'updateUrl' => 'https://sparql.example/update', 'projection' => 'EDM' ],
		] );
	}

	private function getPageText( string $pageName ): string {
		return $this->getText( Title::newFromTextThrow( $pageName ) );
	}

	/**
	 * @return string[]
	 */
	private function getPagesContaining( string $text ): array {
		$pages = [];

		foreach ( $this->getServiceContainer()->getPageStore()->newSelectQueryBuilder()->fetchPageRecords() as $page ) {
			if ( str_contains( $this->getText( $page ), $text ) ) {
				$pages[] = (string)$page;
			}
		}

		return $pages;
	}

	private function getText( PageIdentity $page ): string {
		return $this->getServiceContainer()->getWikiPageFactory()->newFromTitle( $page )->getContent()->serialize();
	}

}
