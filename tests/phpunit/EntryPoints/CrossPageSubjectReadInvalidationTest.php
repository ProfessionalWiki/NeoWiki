<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints;

use MediaWiki\Content\TextContent;
use ProfessionalWiki\NeoWiki\Domain\Subject\StatementList;
use ProfessionalWiki\NeoWiki\Domain\Subject\Subject;
use ProfessionalWiki\NeoWiki\Tests\Data\TestStatement;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubject;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;
use ProfessionalWiki\NeoWiki\Tests\ViewsPagesThroughTheParserCache;

/**
 * A page showing the Subjects of another page is no longer served from the parser cache once those
 * Subjects change, rather than until its cache entry expires.
 *
 * Needs the integration base and the database for what ties the two pages together: the real parser
 * and parser cache, the links a save records, and the jobs a change queues.
 *
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\NeoWikiHooks::onRevisionFromEditComplete
 * @covers \ProfessionalWiki\NeoWiki\Infrastructure\ParserPageDependencyRecorder
 * @group Database
 */
class CrossPageSubjectReadInvalidationTest extends NeoWikiIntegrationTestCase {

	use ViewsPagesThroughTheParserCache;

	private const string READ_PAGE = 'CrossPageSubjectReadInvalidationTestReadPage';
	private const string READING_PAGE = 'CrossPageSubjectReadInvalidationTestReadingPage';

	protected function setUp(): void {
		parent::setUp();

		$this->createPageWithSubjects( self::READ_PAGE, $this->subjectWithMotto( 'Before the change' ) );
		$this->editPage( self::READING_PAGE, '{{#neowiki_value: Motto | page=' . self::READ_PAGE . ' }}' );
		$this->runPendingUpdates();

		$this->cache( self::READING_PAGE );
		$this->waitForTheNextSecond();
	}

	private function subjectWithMotto( string $motto ): Subject {
		return TestSubject::build( statements: new StatementList( [ TestStatement::build( 'Motto', $motto ) ] ) );
	}

	public function testReaderSeesTheNewValueAfterOnlyTheSubjectsOfTheReadPageChange(): void {
		$this->changeSubjectsOfPage( self::READ_PAGE, $this->subjectWithMotto( 'After the change' ) );
		$this->runPendingUpdates();

		$this->assertStringContainsString( 'After the change', $this->asViewed( self::READING_PAGE ) );
	}

	public function testReaderSeesTheNewValueAfterTheReadPageIsSavedWithNewTextAndSubjects(): void {
		$this->createPageWithSubjects(
			self::READ_PAGE,
			$this->subjectWithMotto( 'After the change' ),
			mainContent: new TextContent( 'Text written along with the Subjects' )
		);
		$this->runPendingUpdates();

		$this->assertStringContainsString( 'After the change', $this->asViewed( self::READING_PAGE ) );
	}

}
