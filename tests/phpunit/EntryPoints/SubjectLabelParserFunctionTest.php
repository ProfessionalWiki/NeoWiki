<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints;

use MediaWiki\Language\RawMessage;
use MediaWiki\Parser\Parser;
use MediaWiki\Title\Title;
use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Application\PageIdentifiersLookup;
use ProfessionalWiki\NeoWiki\Application\PageReadAuthorizer;
use ProfessionalWiki\NeoWiki\Application\SubjectContentRepository;
use ProfessionalWiki\NeoWiki\Application\SubjectLookup;
use ProfessionalWiki\NeoWiki\Application\SubjectResolver;
use ProfessionalWiki\NeoWiki\Domain\Page\PageId;
use ProfessionalWiki\NeoWiki\Domain\Page\PageIdentifiers;
use ProfessionalWiki\NeoWiki\Domain\Page\PageSubjects;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\Subject\Subject;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectMap;
use ProfessionalWiki\NeoWiki\EntryPoints\SubjectLabelParserFunction;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSources;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubject;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubjectIds;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\InMemoryPageIdentifiersLookup;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\InMemorySubjectContentRepository;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\InMemorySubjectLookup;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\NullPageDependencyRecorder;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\StubPageReadAuthorizer;

/**
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\SubjectLabelParserFunction
 */
class SubjectLabelParserFunctionTest extends TestCase {

	private const string SUBJECT_ID = 's1test5aaaaaaaa';
	private const string TARGET_SUBJECT_ID = 's1test5bbbbbbbb';
	private const string SOURCED_SUBJECT_ID = TestSubjectIds::OTHER_SOURCE_KEY . ':Q42';

	private function createMockParser(): Parser {
		$parser = $this->createStub( Parser::class );
		$parser->method( 'getTitle' )->willReturn( Title::makeTitle( NS_MAIN, 'Current page' ) );
		$parser->method( 'msg' )->willReturnCallback(
			static fn ( string $key, ...$params ) => new RawMessage( $key . ': $1', $params )
		);

		return $parser;
	}

	private function repositoryWithSubject( Subject $subject ): InMemorySubjectContentRepository {
		return new InMemorySubjectContentRepository( new PageSubjects( $subject, new SubjectMap() ) );
	}

	private function createPF(
		SubjectContentRepository $repo,
		?PageIdentifiersLookup $pageIdentifiersLookup = null,
		?PageReadAuthorizer $readAuthorizer = null,
		?SubjectLookup $subjectLookup = null
	): SubjectLabelParserFunction {
		return new SubjectLabelParserFunction(
			new SubjectResolver(
				$repo,
				$subjectLookup ?? new InMemorySubjectLookup(),
				$pageIdentifiersLookup ?? new InMemoryPageIdentifiersLookup(),
				$readAuthorizer ?? new StubPageReadAuthorizer( true ),
				TestSubjectIds::newParser(),
				new NullPageDependencyRecorder(),
				TestSources::newSchemaResolver()
			)
		);
	}

	/**
	 * A Subject read by ID is resolved through the page hosting it, so a Subject that exists is one
	 * placed on a page of its own, as its Main Subject. The pages are named Page 1001, Page 1002 and so on.
	 */
	private function placeOnOwnPages(
		InMemorySubjectContentRepository $repo,
		Subject ...$subjects
	): InMemoryPageIdentifiersLookup {
		$pageIdentifiersLookup = new InMemoryPageIdentifiersLookup();
		$pageId = 1000;

		foreach ( $subjects as $subject ) {
			$pageId++;

			$repo->setContentForPageId( $pageId, new PageSubjects( $subject, new SubjectMap() ) );
			$pageIdentifiersLookup->addIdentifiers(
				$subject->getId(),
				new PageIdentifiers( new PageId( $pageId ), 'Page ' . $pageId, 0 )
			);
		}

		return $pageIdentifiersLookup;
	}

	private function assertNoParseHtml( string $expectedHtml, string|array $result ): void {
		$this->assertIsArray( $result );
		$this->assertSame( $expectedHtml, $result[0] );
		$this->assertTrue( $result['noparse'] );
		$this->assertTrue( $result['isHTML'] );
	}

	public function testShowsTheLabelOfTheCurrentPagesMainSubject(): void {
		$result = $this->createPF( $this->repositoryWithSubject( TestSubject::build( label: 'ACME Inc' ) ) )
			->handle( $this->createMockParser(), '' );

		$this->assertNoParseHtml( 'ACME Inc', $result );
	}

	public function testAMainSubjectWithoutLabelShowsTheNameOfItsPage(): void {
		$repo = new InMemorySubjectContentRepository();
		$repo->setContentForPage(
			'Other_Page',
			new PageSubjects( TestSubject::build( id: self::SUBJECT_ID, label: null ), new SubjectMap() )
		);

		$result = $this->createPF( $repo )
			->handle( $this->createMockParser(), 'page=Other Page' );

		$this->assertNoParseHtml( 'Other Page', $result );
	}

	public function testASubjectReadByIdShowsItsNameOnThePageHostingIt(): void {
		$repo = new InMemorySubjectContentRepository();
		$pf = $this->createPF(
			$repo,
			$this->placeOnOwnPages( $repo, TestSubject::build( id: self::TARGET_SUBJECT_ID, label: null ) )
		);

		$result = $pf->handle( $this->createMockParser(), 'subject=' . self::TARGET_SUBJECT_ID );

		$this->assertNoParseHtml( 'Page 1001', $result );
	}

	public function testASubjectOfAnotherSourceShowsItsLabel(): void {
		$result = $this->createPF(
			new InMemorySubjectContentRepository(),
			subjectLookup: new InMemorySubjectLookup( TestSubject::build( id: self::SOURCED_SUBJECT_ID, label: 'Douglas Adams' ) )
		)->handle( $this->createMockParser(), 'subject=' . self::SOURCED_SUBJECT_ID );

		$this->assertNoParseHtml( 'Douglas Adams', $result );
	}

	/**
	 * @dataProvider subjectAndPageArgumentsProvider
	 */
	public function testTheSubjectParameterWinsOverThePageParameter( string ...$args ): void {
		$repo = $this->repositoryWithSubject( TestSubject::build( label: 'Main Subject of the named page' ) );
		$pf = $this->createPF(
			$repo,
			$this->placeOnOwnPages( $repo, TestSubject::build( id: self::TARGET_SUBJECT_ID, label: 'Subject named by ID' ) )
		);

		$result = $pf->handle( $this->createMockParser(), ...$args );

		$this->assertNoParseHtml( 'Subject named by ID', $result );
	}

	public static function subjectAndPageArgumentsProvider(): iterable {
		yield 'subject first' => [ 'subject=' . self::TARGET_SUBJECT_ID, 'page=Other Page' ];
		yield 'page first' => [ 'page=Other Page', 'subject=' . self::TARGET_SUBJECT_ID ];
	}

	public function testSpacesAroundTheEqualsSignAreIgnored(): void {
		$repo = new InMemorySubjectContentRepository();
		$pf = $this->createPF(
			$repo,
			$this->placeOnOwnPages( $repo, TestSubject::build( id: self::TARGET_SUBJECT_ID, label: 'Subject named by ID' ) )
		);

		$result = $pf->handle( $this->createMockParser(), 'subject = ' . self::TARGET_SUBJECT_ID );

		$this->assertNoParseHtml( 'Subject named by ID', $result );
	}

	public function testAMainSubjectWithoutLabelOnAPageTitledByItsIdShowsItsSchemaName(): void {
		$repo = new InMemorySubjectContentRepository();
		$repo->setContentForPage(
			ucfirst( self::SUBJECT_ID ),
			new PageSubjects(
				TestSubject::build( id: self::SUBJECT_ID, label: null, schemaName: new SchemaName( 'Company' ) ),
				new SubjectMap()
			)
		);

		$result = $this->createPF( $repo )
			->handle( $this->createMockParser(), 'page=' . ucfirst( self::SUBJECT_ID ) );

		$this->assertNoParseHtml( 'Company', $result );
	}

	public function testAnEmptyPageParameterReadsTheCurrentPage(): void {
		$result = $this->createPF( $this->repositoryWithSubject( TestSubject::build( label: 'ACME Inc' ) ) )
			->handle( $this->createMockParser(), 'page=' );

		$this->assertNoParseHtml( 'ACME Inc', $result );
	}

	public function testAnEmptySubjectParameterReadsTheNamedPage(): void {
		$repo = new InMemorySubjectContentRepository();
		$repo->setContentForPage(
			'Other_Page',
			new PageSubjects( TestSubject::build( id: self::SUBJECT_ID, label: 'Main Subject of the named page' ), new SubjectMap() )
		);

		$result = $this->createPF( $repo )
			->handle( $this->createMockParser(), 'subject=', 'page=Other Page' );

		$this->assertNoParseHtml( 'Main Subject of the named page', $result );
	}

	public function testShowsNothingForAPageNameThatCannotBeATitle(): void {
		$result = $this->createPF( $this->repositoryWithSubject( TestSubject::build( label: 'ACME Inc' ) ) )
			->handle( $this->createMockParser(), 'page=[[Other Page]]' );

		$this->assertSame( '', $result );
	}

	public function testShowsNothingWhenThePageHasNoMainSubject(): void {
		$repo = new InMemorySubjectContentRepository( new PageSubjects( null, new SubjectMap( TestSubject::build() ) ) );

		$result = $this->createPF( $repo )->handle( $this->createMockParser(), '' );

		$this->assertSame( '', $result );
	}

	public function testShowsNothingWhenThePageMayNotBeRead(): void {
		$result = $this->createPF(
			$this->repositoryWithSubject( TestSubject::build() ),
			readAuthorizer: new StubPageReadAuthorizer( false )
		)->handle( $this->createMockParser(), '' );

		$this->assertSame( '', $result );
	}

	public function testShowsNothingForASubjectReadByIdWhenItsPageMayNotBeRead(): void {
		$repo = new InMemorySubjectContentRepository();

		$result = $this->createPF(
			$repo,
			$this->placeOnOwnPages( $repo, TestSubject::build( id: self::SUBJECT_ID ) ),
			new StubPageReadAuthorizer( false )
		)->handle( $this->createMockParser(), 'subject=' . self::SUBJECT_ID );

		$this->assertSame( '', $result );
	}

	public function testTheLabelIsNotParsedAsWikitext(): void {
		$result = $this->createPF( $this->repositoryWithSubject( TestSubject::build( label: '<b>ACME</b> & "Co"' ) ) )
			->handle( $this->createMockParser(), '' );

		$this->assertNoParseHtml( '&lt;b&gt;ACME&lt;/b&gt; &amp; &quot;Co&quot;', $result );
	}

	/**
	 * @dataProvider unknownArgumentProvider
	 */
	public function testAnArgumentOtherThanPageOrSubjectGivesAnErrorNamingIt( string $argument, string $named ): void {
		$result = $this->createPF( $this->repositoryWithSubject( TestSubject::build() ) )
			->handle( $this->createMockParser(), $argument );

		$this->assertIsString( $result );
		$this->assertStringContainsString( '<span class="error">', $result );
		$this->assertStringContainsString( 'neowiki-subject-label-error-unknown-arg: ' . $named, $result );
	}

	public static function unknownArgumentProvider(): iterable {
		yield 'an unnamed argument' => [ 'Berlin', 'Berlin' ];
		yield 'an unknown named argument' => [ 'separator=;', 'separator' ];
	}

}
