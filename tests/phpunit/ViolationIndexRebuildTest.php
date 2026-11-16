<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests;

use JobSpecification;
use MediaWiki\Installer\DatabaseUpdater;
use MediaWiki\Registration\ExtensionRegistry;
use ProfessionalWiki\NeoWiki\EntryPoints\Jobs\RebuildViolationIndexJob;
use ProfessionalWiki\NeoWiki\Maintenance\RebuildPublishedSubjectIndex;
use ProfessionalWiki\NeoWiki\Maintenance\RebuildViolationIndex;
use ProfessionalWiki\NeoWiki\Persistence\MediaWiki\DatabaseViolationIndex;
use Wikimedia\TestingAccessWrapper;

/**
 * Needs the integration base and the database for the pages it checks and the table it fills.
 *
 * @covers \ProfessionalWiki\NeoWiki\Persistence\MediaWiki\DatabaseViolationIndexRebuilder
 * @covers \ProfessionalWiki\NeoWiki\Maintenance\RebuildViolationIndex
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\Jobs\RebuildViolationIndexJob
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\NeoWikiHooks::onLoadExtensionSchemaUpdates
 * @group Database
 */
class ViolationIndexRebuildTest extends NeoWikiIntegrationTestCase {

	private const string ADA = 's1aada111111111';
	private const string GRACE = 's1bgrace1111111';

	protected function setUp(): void {
		parent::setUp();

		$this->createSchema( 'Person', '{"propertyDefinitions":{"Name":{"type":"text","required":true}}}' );
	}

	public function testUpdatePhpCreatesTheTableAndFillsItOnceThePublishedSubjectIndexIsFilled(): void {
		$tables = [];
		$postUpdateScripts = [];

		$updater = $this->createMock( DatabaseUpdater::class );
		$updater->method( 'getDB' )->willReturn( $this->getDb() );
		$updater->method( 'addExtensionTable' )->willReturnCallback(
			static function ( string $table ) use ( &$tables ): void {
				$tables[] = $table;
			}
		);
		$updater->method( 'addPostDatabaseUpdateMaintenance' )->willReturnCallback(
			static function ( string $script ) use ( &$postUpdateScripts ): void {
				$postUpdateScripts[] = $script;
			}
		);

		$this->getServiceContainer()->getHookContainer()->run( 'LoadExtensionSchemaUpdates', [ $updater ] );

		$this->assertContains( DatabaseViolationIndex::TABLE, $tables );
		$this->assertSame(
			[ RebuildPublishedSubjectIndex::class, RebuildViolationIndex::class ],
			array_values( array_intersect( $postUpdateScripts, [ RebuildPublishedSubjectIndex::class, RebuildViolationIndex::class ] ) )
		);
	}

	public function testTheUpdateScriptLeavesCheckingThePagesSavedBeforeItToJobs(): void {
		$pageId = $this->createPageWithoutTellingNeoWiki( 'Ada Lovelace', $this->slotJsonOfAPerson( self::ADA ) );

		$this->runUpdateScript();
		$recordedByTheScript = $this->violationCodesOf( $pageId );
		$this->runJobs( [ 'minJobs' => 0 ] );

		$this->assertSame( [ [], [ 'required' ] ], [ $recordedByTheScript, $this->violationCodesOf( $pageId ) ] );
	}

	/**
	 * A new version can tell valid values apart differently without any page changing.
	 */
	public function testTheUpdateRunsOncePerNeoWikiVersion(): void {
		$version = ExtensionRegistry::getInstance()->getAllThings()['NeoWiki']['version'];

		$this->assertStringEndsWith(
			'-' . $version,
			TestingAccessWrapper::newFromObject( new RebuildViolationIndex() )->getUpdateKey()
		);
	}

	public function testRebuildingChecksEveryPageAcrossBatches(): void {
		$adaPageId = $this->createPageWithoutTellingNeoWiki( 'Ada Lovelace', $this->slotJsonOfAPerson( self::ADA ) );
		$gracePageId = $this->createPageWithoutTellingNeoWiki( 'Grace Hopper', $this->slotJsonOfAPerson( self::GRACE ) );

		$this->rebuild( batchSize: 1 );

		$this->assertSame(
			[ [ 'required' ], [ 'required' ] ],
			[ $this->violationCodesOf( $adaPageId ), $this->violationCodesOf( $gracePageId ) ]
		);
	}

	private function slotJsonOfAPerson( string $subjectId ): string {
		return '{"mainSubject":"' . $subjectId . '","subjects":{"' . $subjectId
			. '":{"label":"Someone","schema":"Person","statements":{}}}}';
	}

	private function rebuild( int $batchSize ): void {
		$this->getServiceContainer()->getJobQueueGroup()->push(
			new JobSpecification( RebuildViolationIndexJob::TYPE, [ 'batchSize' => $batchSize ] )
		);
		$this->runJobs( [ 'minJobs' => 0 ] );
	}

	private function runUpdateScript(): void {
		$script = new RebuildViolationIndex();
		$script->loadWithArgv( [] );

		ob_start();
		try {
			$this->assertTrue( $script->execute() );
		} finally {
			$script->cleanupChanneled();
			ob_end_clean();
		}
	}

	/**
	 * @return string[]
	 */
	private function violationCodesOf( int $pageId ): array {
		return $this->getDb()->newSelectQueryBuilder()
			->select( 'nwv_code' )
			->from( DatabaseViolationIndex::TABLE )
			->where( [ 'nwv_page_id' => $pageId ] )
			->orderBy( 'nwv_id' )
			->caller( __METHOD__ )
			->fetchFieldValues();
	}

}
