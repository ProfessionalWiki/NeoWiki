<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints;

use JobQueueDB;
use JobQueueMemory;
use MediaWiki\Deferred\DeferredUpdates;
use MediaWiki\MainConfigNames;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\Application\GraphRebuild\GraphRebuildCoordinator;
use ProfessionalWiki\NeoWiki\Application\GraphRebuild\NullRebuildBatchObserver;
use ProfessionalWiki\NeoWiki\Domain\GraphRebuild\RebuildTrigger;
use ProfessionalWiki\NeoWiki\Domain\Page\PageSubjects;
use ProfessionalWiki\NeoWiki\Domain\Subject\Subject;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectMap;
use ProfessionalWiki\NeoWiki\EntryPoints\Content\SubjectContent;
use ProfessionalWiki\NeoWiki\EntryPoints\Jobs\PurgeGraphQueryPagesJob;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Neo4jPlugin;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubject;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;
use ProfessionalWiki\NeoWiki\Tests\ViewsPagesThroughTheParserCache;

/**
 * A page showing graph query results is no longer served from the parser cache once the wiki changes a
 * Graph Store's data, rather than until its cache entry expires: rows that change, join or leave the
 * result show on the next view, whichever path wrote to the store.
 *
 * Needs the integration base and the database for the real parser and parser cache, the page
 * properties a save records, the jobs a change queues, and Neo4j for the query.
 *
 * @covers \ProfessionalWiki\NeoWiki\Infrastructure\PurgingGraphStore
 * @covers \ProfessionalWiki\NeoWiki\Infrastructure\GraphQueryPagesPurger
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\Jobs\PurgeGraphQueryPagesJob
 * @covers \ProfessionalWiki\NeoWiki\Application\GraphRebuild\GraphRebuildCoordinator
 * @group Database
 */
class GraphQueryResultsInvalidationTest extends NeoWikiIntegrationTestCase {

	use ViewsPagesThroughTheParserCache;

	private const string QUERIED_PAGE = 'GraphQueryResultsInvalidationTestQueriedPage';
	private const string OTHER_QUERIED_PAGE = 'GraphQueryResultsInvalidationTestOtherQueriedPage';
	private const string QUERYING_PAGE = 'GraphQueryResultsInvalidationTestQueryingPage';
	private const string SECOND_QUERYING_PAGE = 'GraphQueryResultsInvalidationTestSecondQueryingPage';
	private const string THIRD_QUERYING_PAGE = 'GraphQueryResultsInvalidationTestThirdQueryingPage';
	private const string PLAIN_PAGE = 'GraphQueryResultsInvalidationTestPlainPage';

	private const string QUERIED_SUBJECT_ID = 'squeriedsubject';
	private const string OTHER_QUERIED_SUBJECT_ID = 'sotherqueried11';

	private const string QUERY = '{{#cypher_raw: MATCH (s:Subject) RETURN s.name AS name }}';

	/**
	 * Two pages per purge batch, so the three querying pages fill one batch and start another. Purges go
	 * through the database job queue, which, as on a wiki, remembers the root jobs that supersede queued
	 * jobs; core's in-memory queue forgets them. Both are set before anything is cached, as overriding
	 * configuration resets the services the parser cache lives in.
	 */
	protected function setUp(): void {
		parent::setUp();
		$this->overrideConfigValue( MainConfigNames::UpdateRowsPerJob, 2 );
		$this->overrideConfigValue( MainConfigNames::JobTypeConf, [
			'default' => [ 'class' => JobQueueMemory::class ],
			'htmlCacheUpdate' => [ 'class' => JobQueueDB::class ],
		] );
		$this->setUpNeo4j();
		$this->createSchema( TestSubject::DEFAULT_SCHEMA_ID );

		$this->createPageWithSubjects( self::QUERIED_PAGE, $this->queriedSubjectNamed( 'Before the change' ) );
		$this->runPendingUpdates();

		$this->editPage( self::QUERYING_PAGE, self::QUERY );
		$this->editPage( self::SECOND_QUERYING_PAGE, self::QUERY );
		$this->editPage( self::THIRD_QUERYING_PAGE, self::QUERY );
		$this->editPage( self::PLAIN_PAGE, '{{DEFAULTSORT:Plain}} No graph query here' );
		$this->runPendingUpdates();

		$this->cache( self::QUERYING_PAGE, self::SECOND_QUERYING_PAGE, self::THIRD_QUERYING_PAGE, self::PLAIN_PAGE );
		$this->assertStringContainsString( 'Before the change', $this->asViewed( self::QUERYING_PAGE ), 'the query finds the row before the change' );
		$this->waitForTheNextSecond();
	}

	private function queriedSubjectNamed( string $label, string $id = self::QUERIED_SUBJECT_ID ): Subject {
		return TestSubject::build( id: $id, label: $label );
	}

	private function newCoordinator(): GraphRebuildCoordinator {
		return NeoWikiExtension::getInstance()->newGraphRebuildCoordinator( GraphRebuildCoordinator::BACKGROUND_BATCH_SIZE );
	}

	private function createOtherQueriedPageWithoutTellingNeoWiki( string $label ): void {
		$this->createPageWithoutTellingNeoWiki(
			self::OTHER_QUERIED_PAGE,
			SubjectContent::newFromData(
				new PageSubjects( $this->queriedSubjectNamed( $label, self::OTHER_QUERIED_SUBJECT_ID ), new SubjectMap() )
			)->getText()
		);
	}

	public function testEveryQueryingPageShowsARowThatJoinsTheResult(): void {
		$this->createPageWithSubjects(
			self::OTHER_QUERIED_PAGE,
			$this->queriedSubjectNamed( 'Joined later', self::OTHER_QUERIED_SUBJECT_ID )
		);
		$this->runPendingUpdates();

		$this->assertStringContainsString( 'Joined later', $this->asViewed( self::QUERYING_PAGE ) );
		$this->assertStringContainsString( 'Joined later', $this->asViewed( self::SECOND_QUERYING_PAGE ) );
		$this->assertStringContainsString( 'Joined later', $this->asViewed( self::THIRD_QUERYING_PAGE ) );
	}

	/**
	 * The third querying page is alone in its purge job, and core drops such a job when an identical one
	 * is still queued, so the first change's purge of that page has to serve the second change too. The
	 * changes are a second apart, as purges are timed to the second.
	 */
	public function testEveryQueryingPageShowsAChangeMadeWhileAnEarlierPurgeIsQueued(): void {
		$this->changeSubjectsOfPage( self::QUERIED_PAGE, $this->queriedSubjectNamed( 'First change' ) );
		$this->queuePurgesOfTheQueryingPages();
		$this->waitForTheNextSecond();

		$this->changeSubjectsOfPage( self::QUERIED_PAGE, $this->queriedSubjectNamed( 'Second change' ) );
		$this->queuePurgesOfTheQueryingPages();
		$this->runPendingUpdates();

		$this->assertStringContainsString( 'Second change', $this->asViewed( self::QUERYING_PAGE ) );
		$this->assertStringContainsString( 'Second change', $this->asViewed( self::SECOND_QUERYING_PAGE ) );
		$this->assertStringContainsString( 'Second change', $this->asViewed( self::THIRD_QUERYING_PAGE ) );
	}

	/**
	 * Runs the job that finds the querying pages, leaving the purges it queues for them waiting.
	 */
	private function queuePurgesOfTheQueryingPages(): void {
		DeferredUpdates::doUpdates();
		$this->runJobs( [ 'minJobs' => 0 ], [ 'type' => PurgeGraphQueryPagesJob::TYPE ] );
	}

	public function testReaderNoLongerSeesARowWhosePageWasDeleted(): void {
		$this->deletePageByName( self::QUERIED_PAGE );
		$this->runPendingUpdates();

		$this->assertStringNotContainsString( 'Before the change', $this->asViewed( self::QUERYING_PAGE ) );
	}

	public function testReaderSeesARowThatAGraphRebuildAdds(): void {
		$this->createOtherQueriedPageWithoutTellingNeoWiki( 'Added by a rebuild' );

		$this->newCoordinator()->rebuild( Neo4jPlugin::STORE_NAME, RebuildTrigger::Cli, 100, new NullRebuildBatchObserver() );
		$this->runPendingUpdates();

		$this->assertStringContainsString( 'Added by a rebuild', $this->asViewed( self::QUERYING_PAGE ) );
	}

	public function testReaderSeesARowThatABackgroundGraphRebuildAdds(): void {
		$this->createOtherQueriedPageWithoutTellingNeoWiki( 'Added in the background' );

		$this->newCoordinator()->startBackground( Neo4jPlugin::STORE_NAME, RebuildTrigger::Api );
		$this->runPendingUpdates();

		$this->assertStringContainsString( 'Added in the background', $this->asViewed( self::QUERYING_PAGE ) );
	}

	public function testReaderSeesARowThatACancelledGraphRebuildAdded(): void {
		$this->createOtherQueriedPageWithoutTellingNeoWiki( 'Added before the cancel' );
		$coordinator = $this->newCoordinator();

		$run = $coordinator->startBackground( Neo4jPlugin::STORE_NAME, RebuildTrigger::Api );
		$coordinator->continueInBackground( $run->id );
		$coordinator->cancel( Neo4jPlugin::STORE_NAME );
		$this->runPendingUpdates();

		$this->assertStringContainsString( 'Added before the cancel', $this->asViewed( self::QUERYING_PAGE ) );
	}

	/**
	 * Cancelling the run purges the querying page too, so it is cached again before the resume.
	 */
	public function testReaderSeesARowThatAResumedGraphRebuildAdds(): void {
		$this->createOtherQueriedPageWithoutTellingNeoWiki( 'Added on resume' );
		$coordinator = $this->newCoordinator();
		$coordinator->startBackground( Neo4jPlugin::STORE_NAME, RebuildTrigger::Api );
		$coordinator->cancel( Neo4jPlugin::STORE_NAME );
		$this->runPendingUpdates();
		$this->cache( self::QUERYING_PAGE );
		$this->waitForTheNextSecond();

		$coordinator->resume( Neo4jPlugin::STORE_NAME, RebuildTrigger::Cli, 100, new NullRebuildBatchObserver() );
		$this->runPendingUpdates();

		$this->assertStringContainsString( 'Added on resume', $this->asViewed( self::QUERYING_PAGE ) );
	}

	public function testReaderSeesARowThatARefreshAdds(): void {
		$this->createOtherQueriedPageWithoutTellingNeoWiki( 'Added by a refresh' );

		NeoWikiExtension::getInstance()->newPageRebuilder()->rebuild( Title::newFromText( self::OTHER_QUERIED_PAGE ) );
		$this->runPendingUpdates();

		$this->assertStringContainsString( 'Added by a refresh', $this->asViewed( self::QUERYING_PAGE ) );
	}

	public function testPageWithoutGraphQueriesStaysCached(): void {
		$this->changeSubjectsOfPage( self::QUERIED_PAGE, $this->queriedSubjectNamed( 'After the change' ) );
		$this->runPendingUpdates();

		$this->assertTrue( $this->isServedFromCache( self::PLAIN_PAGE ) );
	}

}
