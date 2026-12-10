<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints;

use MediaWiki\Language\RawMessage;
use MediaWiki\Parser\Parser;
use MediaWiki\Title\Title;
use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Application\PageSubjectsLookup;
use ProfessionalWiki\NeoWiki\Domain\Layout\DisplayRules;
use ProfessionalWiki\NeoWiki\Domain\Layout\Layout;
use ProfessionalWiki\NeoWiki\Domain\Layout\LayoutName;
use ProfessionalWiki\NeoWiki\Domain\Page\PageId;
use ProfessionalWiki\NeoWiki\Domain\Page\PageSubjects;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\Subject\StatementList;
use ProfessionalWiki\NeoWiki\Domain\Subject\Subject;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectId;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectLabel;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectMap;
use ProfessionalWiki\NeoWiki\EntryPoints\ViewParserFunction;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaReference;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\InMemoryLayoutLookup;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\InMemorySubjectRepository;

/**
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\ViewParserFunction
 */
class ViewParserFunctionTest extends TestCase {

	private const string MAIN_SUBJECT_ID = 's11111111111111';
	private const string EXPLICIT_SUBJECT_ID = 's22222222222222';
	private const string OTHER_SUBJECT_ID = 's33333333333333';
	private const int PAGE_ID = 7;

	public function testEmitsPlaceholderWithExplicitPositionalSubject(): void {
		$result = $this->callView( self::EXPLICIT_SUBJECT_ID );

		$this->assertRendersSubject( $result, self::EXPLICIT_SUBJECT_ID );
	}

	public function testEmitsPlaceholderWithLayoutAsNamedArg(): void {
		$result = $this->callView( 'layout=Finances' );

		$this->assertRendersSubject( $result, self::MAIN_SUBJECT_ID, 'Finances' );
	}

	public function testEmitsPlaceholderWithSubjectAsNamedArg(): void {
		$result = $this->callView( 'subject=' . self::EXPLICIT_SUBJECT_ID );

		$this->assertRendersSubject( $result, self::EXPLICIT_SUBJECT_ID );
	}

	public function testEmitsPlaceholderWithSubjectAndLayoutNamedArgs(): void {
		$result = $this->callView( 'subject=' . self::EXPLICIT_SUBJECT_ID, 'layout=Finances' );

		$this->assertRendersSubject( $result, self::EXPLICIT_SUBJECT_ID, 'Finances' );
	}

	public function testEmitsPlaceholderWithMixedPositionalAndNamed(): void {
		$result = $this->callView( self::EXPLICIT_SUBJECT_ID, 'layout=Finances' );

		$this->assertRendersSubject( $result, self::EXPLICIT_SUBJECT_ID, 'Finances' );
	}

	public function testEmitsPlaceholderWhenNamedArgComesBeforePositional(): void {
		$result = $this->callView( 'layout=Finances', self::EXPLICIT_SUBJECT_ID );

		$this->assertRendersSubject( $result, self::EXPLICIT_SUBJECT_ID, 'Finances' );
	}

	public function testTreatsEmptyNamedSubjectAsFallbackToMainSubject(): void {
		$result = $this->callView( 'subject=', 'layout=Finances' );

		$this->assertRendersSubject( $result, self::MAIN_SUBJECT_ID, 'Finances' );
	}

	public function testTreatsEmptyNamedLayoutAsUnset(): void {
		$result = $this->callView( self::EXPLICIT_SUBJECT_ID, 'layout=' );

		$this->assertRendersSubject( $result, self::EXPLICIT_SUBJECT_ID );
	}

	public function testFallsBackToMainSubjectWhenNoArgs(): void {
		$result = $this->callView();

		$this->assertRendersSubject( $result, self::MAIN_SUBJECT_ID );
	}

	public function testReturnsEmptyStringWhenNoSubjectAvailable(): void {
		$parserFunction = $this->newViewParserFunction( new PageSubjectsLookup( new InMemorySubjectRepository() ) );

		$result = $parserFunction->handle( $this->createMockParser() );

		$this->assertSame( '', $result );
	}

	public function testReturnsEmptyStringWhileThePageIsBeingCreated(): void {
		$unsavedPage = $this->createStub( Title::class );
		$unsavedPage->method( 'getArticleID' )->willReturn( 0 );
		$parser = $this->createStub( Parser::class );
		$parser->method( 'getTitle' )->willReturn( $unsavedPage );

		$result = $this->newViewParserFunction( $this->lookupWithMainSubject() )->handle( $parser );

		$this->assertSame( '', $result );
	}

	public function testReturnsEmptyStringWhenPageHasNoMainSubject(): void {
		$parserFunction = $this->newViewParserFunction( $this->lookupWithPageSubjects( new PageSubjects( null, new SubjectMap() ) ) );

		$result = $parserFunction->handle( $this->createMockParser() );

		$this->assertSame( '', $result );
	}

	public function testRendersErrorOnExtraPositional(): void {
		$result = $this->callView( self::EXPLICIT_SUBJECT_ID, self::OTHER_SUBJECT_ID );

		$this->assertRendersError( $result, 'neowiki-view-error-extra-positional', self::OTHER_SUBJECT_ID );
	}

	public function testOldPositionalLayoutFormProducesExtraPositionalError(): void {
		$result = $this->callView( self::EXPLICIT_SUBJECT_ID, 'Finances' );

		$this->assertRendersError( $result, 'neowiki-view-error-extra-positional', 'Finances' );
	}

	public function testRendersErrorOnConflictingSubject(): void {
		$result = $this->callView( self::EXPLICIT_SUBJECT_ID, 'subject=' . self::OTHER_SUBJECT_ID );

		$this->assertRendersError( $result, 'neowiki-view-error-conflicting-subject' );
	}

	public function testRendersErrorOnUnknownNamedArg(): void {
		$result = $this->callView( 'layuot=Finances' );

		$this->assertRendersError( $result, 'neowiki-view-error-unknown-arg', 'layuot' );
	}

	public function testRendersErrorOnArgWithEmptyName(): void {
		$result = $this->callView( '=Finances' );

		$this->assertRendersError( $result, 'neowiki-view-error-unknown-arg', '=Finances' );
	}

	public function testRendersLuaLayoutThroughTheViewFunctionOfItsModule(): void {
		$result = $this->callViewWithLayout(
			$this->companyCard(),
			self::EXPLICIT_SUBJECT_ID,
			'layout=Card'
		);

		$this->assertRendersWikitext(
			'{{#invoke:CompanyCard|view|subject=' . self::EXPLICIT_SUBJECT_ID . '|layout=Card}}',
			$result
		);
	}

	public function testRendersLuaLayoutForTheMainSubject(): void {
		$result = $this->callViewWithLayout(
			$this->companyCard(),
			'layout=Card'
		);

		$this->assertRendersWikitext(
			'{{#invoke:CompanyCard|view|subject=' . self::MAIN_SUBJECT_ID . '|layout=Card}}',
			$result
		);
	}

	public function testAcceptsTheModuleNameWithItsNamespace(): void {
		$result = $this->callViewWithLayout(
			$this->luaLayout( 'Card', [ 'module' => 'Module:Cards/Company' ] ),
			'layout=Card'
		);

		$this->assertRendersWikitext(
			'{{#invoke:Cards/Company|view|subject=' . self::MAIN_SUBJECT_ID . '|layout=Card}}',
			$result
		);
	}

	public function testInvokesWithTheLayoutPageNameLeavingOutAFragment(): void {
		$result = $this->callViewWithLayout(
			$this->companyCard(),
			self::EXPLICIT_SUBJECT_ID,
			'layout=Card#x|subject=' . self::OTHER_SUBJECT_ID
		);

		$this->assertRendersWikitext(
			'{{#invoke:CompanyCard|view|subject=' . self::EXPLICIT_SUBJECT_ID . '|layout=Card}}',
			$result
		);
	}

	public function testReadsALayoutNamedWithItsNamespace(): void {
		$result = $this->callViewWithLayout(
			$this->companyCard(),
			'layout=Layout:Card'
		);

		$this->assertRendersWikitext(
			'{{#invoke:CompanyCard|view|subject=' . self::MAIN_SUBJECT_ID . '|layout=Card}}',
			$result
		);
	}

	public function testEmitsPlaceholderForALayoutNameInAnotherNamespace(): void {
		$result = $this->callViewWithLayout(
			$this->companyCard(),
			'layout=Help:Card'
		);

		$this->assertRendersSubject( $result, self::MAIN_SUBJECT_ID, 'Help:Card' );
	}

	public function testEmitsPlaceholderForLayoutOfAnotherViewType(): void {
		$result = $this->callViewWithLayout(
			$this->layoutOfType( 'infobox', 'Card', [ 'module' => 'CompanyCard' ] ),
			'layout=Card'
		);

		$this->assertRendersSubject( $result, self::MAIN_SUBJECT_ID, 'Card' );
	}

	public function testEmitsPlaceholderForLuaLayoutWhenTheWikiHasNoLua(): void {
		$parserFunction = new ViewParserFunction(
			$this->lookupWithMainSubject(),
			false,
			fn (): InMemoryLayoutLookup => new InMemoryLayoutLookup( $this->companyCard() )
		);

		$result = $parserFunction->handle( $this->createMockParser(), 'layout=Card' );

		$this->assertRendersSubject( $result, self::MAIN_SUBJECT_ID, 'Card' );
	}

	/**
	 * @dataProvider unusableModuleSettingsProvider
	 */
	public function testRendersErrorWhenLuaLayoutNamesNoUsableModule( array $settings ): void {
		$result = $this->callViewWithLayout( $this->luaLayout( 'Card', $settings ), 'layout=Card' );

		$this->assertRendersError( $result, 'neowiki-view-error-lua-module', 'Card' );
	}

	public static function unusableModuleSettingsProvider(): iterable {
		yield 'no module setting' => [ [] ];
		yield 'empty module name' => [ [ 'module' => '' ] ];
		yield 'module name that is not text' => [ [ 'module' => 42 ] ];
		yield 'page outside the Module namespace' => [ [ 'module' => 'Help:CompanyCard' ] ];
		yield 'invalid page name' => [ [ 'module' => 'Company|Card' ] ];
	}

	public function testRendersNothingForLuaLayoutOfAMalformedSubjectId(): void {
		$result = $this->callViewWithLayout(
			$this->companyCard(),
			'not}}a subject',
			'layout=Card'
		);

		$this->assertSame( '', $result );
	}

	private function callView( string ...$args ): string|array {
		return $this->newViewParserFunction( $this->lookupWithMainSubject() )
			->handle( $this->createMockParser(), ...$args );
	}

	private function callViewWithLayout( Layout $layout, string ...$args ): string|array {
		return $this->newViewParserFunction( $this->lookupWithMainSubject(), $layout )
			->handle( $this->createMockParser(), ...$args );
	}

	private function newViewParserFunction( PageSubjectsLookup $pageSubjectsLookup, Layout ...$layouts ): ViewParserFunction {
		return new ViewParserFunction(
			$pageSubjectsLookup,
			true,
			static fn (): InMemoryLayoutLookup => new InMemoryLayoutLookup( ...$layouts )
		);
	}

	private function companyCard(): Layout {
		return $this->luaLayout( 'Card', [ 'module' => 'CompanyCard' ] );
	}

	/**
	 * @param array<string, mixed> $settings
	 */
	private function luaLayout( string $name, array $settings ): Layout {
		return $this->layoutOfType( 'lua', $name, $settings );
	}

	/**
	 * @param array<string, mixed> $settings
	 */
	private function layoutOfType( string $viewType, string $name, array $settings ): Layout {
		return new Layout( new LayoutName( $name ), new SchemaName( 'TestSchema' ), $viewType, '', new DisplayRules( [] ), $settings );
	}

	private function lookupWithPageSubjects( PageSubjects $pageSubjects ): PageSubjectsLookup {
		$repository = new InMemorySubjectRepository();
		$repository->savePageSubjects( $pageSubjects, new PageId( self::PAGE_ID ) );

		return new PageSubjectsLookup( $repository );
	}

	private function lookupWithMainSubject(): PageSubjectsLookup {
		$mainSubject = new Subject(
			id: new SubjectId( self::MAIN_SUBJECT_ID ),
			label: new SubjectLabel( 'Main' ),
			schema: SchemaReference::local( new SchemaName( 'TestSchema' ) ),
			statements: new StatementList(),
		);

		return $this->lookupWithPageSubjects( new PageSubjects( $mainSubject, new SubjectMap() ) );
	}

	private function createMockParser(): Parser {
		$title = $this->createStub( Title::class );
		$title->method( 'getArticleID' )->willReturn( self::PAGE_ID );

		$parser = $this->createStub( Parser::class );
		$parser->method( 'getTitle' )->willReturn( $title );
		$parser->method( 'msg' )->willReturnCallback(
			static fn ( string $key, ...$params ) => new RawMessage( $key . ': $1', $params )
		);

		return $parser;
	}

	/**
	 * @param string|array{0: string, noparse: true, isHTML: true} $result
	 */
	private function assertRendersSubject( string|array $result, string $subjectId, ?string $layoutName = null ): void {
		$this->assertIsArray( $result, 'Expected a placeholder array; got an error string or empty string.' );
		$this->assertTrue( $result['isHTML'] );
		$this->assertTrue( $result['noparse'] );

		$html = $result[0];
		$this->assertStringContainsString( 'data-mw-neowiki-subject-id="' . $subjectId . '"', $html );

		if ( $layoutName === null ) {
			$this->assertStringNotContainsString( 'data-mw-neowiki-layout-name', $html );
		} else {
			$this->assertStringContainsString( 'data-mw-neowiki-layout-name="' . $layoutName . '"', $html );
		}
	}

	/**
	 * @param string|array{0: string, noparse: bool, isHTML?: bool} $result
	 */
	private function assertRendersWikitext( string $expectedWikitext, string|array $result ): void {
		$this->assertIsArray( $result, 'Expected wikitext to expand; got an error string or empty string.' );
		$this->assertSame( $expectedWikitext, $result[0] );
		$this->assertFalse( $result['noparse'] );
		$this->assertFalse( $result['isHTML'] ?? false );
	}

	/**
	 * @param string|array{0: string, noparse: true, isHTML: true} $result
	 */
	private function assertRendersError( string|array $result, string $messageKey, ?string $insertion = null ): void {
		$this->assertIsString( $result, 'Expected an error HTML string; got a placeholder array.' );
		$this->assertStringContainsString( 'class="error"', $result );
		$this->assertStringContainsString( $messageKey, $result );

		if ( $insertion !== null ) {
			$this->assertStringContainsString( $insertion, $result );
		}
	}

}
