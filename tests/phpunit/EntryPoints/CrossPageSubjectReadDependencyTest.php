<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints;

use MediaWiki\Extension\Scribunto\ScribuntoContent;
use MediaWiki\Parser\ParserOptions;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\SelectType;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\Subject\StatementList;
use ProfessionalWiki\NeoWiki\Tests\Data\TestRelation;
use ProfessionalWiki\NeoWiki\Tests\Data\TestStatement;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubject;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;
use ProfessionalWiki\NeoWiki\Tests\ParseTimePermissionFixtures;

/**
 * A parse that reads the Subjects of another page depends on that page, the way a page depends on a
 * template it uses, so that MediaWiki refreshes the parsed page when the read one changes. So does a
 * parse showing a select value, on the Schema that gives its options their labels, and a parse reading
 * a Schema, on that Schema, and a parse reading a Layout, on that Layout.
 *
 * Needs the integration base and the database for the real parser, the Lua library, and the pages
 * and subject-to-page index the reads go through.
 *
 * @covers \ProfessionalWiki\NeoWiki\Infrastructure\ParserPageDependencyRecorder
 * @covers \ProfessionalWiki\NeoWiki\Application\SubjectResolver
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\NeoWikiValueParserFunction
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\SubjectLabelParserFunction
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\ViewParserFunction
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\Scribunto\ScribuntoLuaLibrary
 * @group Database
 */
class CrossPageSubjectReadDependencyTest extends NeoWikiIntegrationTestCase {

	use ParseTimePermissionFixtures;

	private const string PARSED_PAGE = 'CrossPageSubjectReadDependencyTestParsedPage';
	private const string READ_PAGE = 'CrossPageSubjectReadDependencyTestReadPage';
	private const string TARGET_PAGE = 'CrossPageSubjectReadDependencyTestTargetPage';
	private const string MISSING_PAGE = 'CrossPageSubjectReadDependencyTestMissingPage';
	private const string SELECT_PAGE = 'CrossPageSubjectReadDependencyTestSelectPage';
	private const string SELECT_SCHEMA = 'CrossPageSubjectReadDependencyTestSchema';
	private const string READ_SCHEMA = 'CrossPageSubjectReadDependencyTestReadSchema';
	private const string READ_LAYOUT = 'CrossPageSubjectReadDependencyTestReadLayout';
	private const string TARGET_SCHEMA = 'CrossPageSubjectReadDependencyTestTargetSchema';
	private const string MODULE = 'CrossPageSubjectReadDependencyTest';

	private const string READ_SUBJECT_ID = 'sreadsubject111';
	private const string TARGET_SUBJECT_ID = 'stargetsubject1';

	private const string MODULE_CODE = "local nw = require( 'mw.neowiki' )\n"
		. "local p = {}\n"
		. "function p.getValue( frame ) nw.getValue( 'Motto', { page = frame.args[1] } ) end\n"
		. "function p.getAll( frame ) nw.getAll( 'Motto', { subject = frame.args[1] } ) end\n"
		. "function p.getMainSubject( frame ) nw.getMainSubject( frame.args[1] ) end\n"
		. "function p.getSubject( frame ) nw.getSubject( frame.args[1] ) end\n"
		. "function p.getSubjects( frame ) nw.getSubjects( frame.args[1] ) end\n"
		. "function p.getRelationLabel( frame ) nw.getValue( 'Owner', { page = frame.args[1] } ) end\n"
		. "function p.getSchema( frame ) nw.getSchema( frame.args[1] ) end\n"
		. "function p.getViewStatements( frame ) nw.getViewStatements( '" . self::READ_SUBJECT_ID . "', frame.args[1] ) end\n"
		. 'return p';

	/**
	 * The read page's Subject has a relation to a Subject on a third page, whose label is read off
	 * that page.
	 */
	protected function setUp(): void {
		parent::setUp();

		$this->createPageWithSubjects(
			self::TARGET_PAGE,
			TestSubject::build( id: self::TARGET_SUBJECT_ID, label: 'Target', schemaName: new SchemaName( self::TARGET_SCHEMA ) )
		);

		$this->createPageWithSubjects(
			self::READ_PAGE,
			TestSubject::build(
				id: self::READ_SUBJECT_ID,
				statements: new StatementList( [
					TestStatement::build( 'Motto', 'Read value' ),
					TestStatement::buildRelation( 'Owner', [ TestRelation::build( targetId: self::TARGET_SUBJECT_ID ) ] ),
				] )
			)
		);
	}

	/**
	 * @return string[]
	 */
	private function pagesTheParseDependsOn( string $wikitext, string $parsedPage = self::PARSED_PAGE ): array {
		return $this->templatesOf( $this->parserOutputOn( $parsedPage, $wikitext, ParserOptions::newFromAnon() ) );
	}

	/**
	 * @return string[]
	 */
	private function pagesTheInvocationDependsOn( string $function, string $argument ): array {
		$this->markTestSkippedIfExtensionNotLoaded( 'Scribunto' );
		$this->editPage( Title::makeTitle( NS_MODULE, self::MODULE ), new ScribuntoContent( self::MODULE_CODE ) );

		return $this->pagesTheParseDependsOn( '{{#invoke:' . self::MODULE . '|' . $function . '|' . $argument . '}}' );
	}

	public function testReadingAValueByPageNameDependsOnThatPage(): void {
		$this->assertContains(
			self::READ_PAGE,
			$this->pagesTheParseDependsOn( '{{#neowiki_value: Motto | page=' . self::READ_PAGE . ' }}' )
		);
	}

	public function testReadingALabelByPageNameDependsOnThatPage(): void {
		$this->assertContains(
			self::READ_PAGE,
			$this->pagesTheParseDependsOn( '{{#subject_label: page=' . self::READ_PAGE . ' }}' )
		);
	}

	public function testReadingAValueBySubjectIdDependsOnThePageHostingTheSubject(): void {
		$this->assertContains(
			self::READ_PAGE,
			$this->pagesTheParseDependsOn( '{{#neowiki_value: Motto | subject=' . self::READ_SUBJECT_ID . ' }}' )
		);
	}

	public function testShowingARelationOfItsOwnSubjectDependsOnThePageHostingTheTarget(): void {
		$this->assertContains(
			self::TARGET_PAGE,
			$this->pagesTheParseDependsOn( '{{#neowiki_value: Owner }}', self::READ_PAGE )
		);
	}

	public function testShowingASelectValueDependsOnTheSchemaGivingItsLabel(): void {
		$this->createSchema(
			self::SELECT_SCHEMA,
			'{"propertyDefinitions":{"Status":{"type":"select","options":[{"id":"o1","label":"Open"}]}}}'
		);

		$this->createPageWithSubjects(
			self::SELECT_PAGE,
			TestSubject::build(
				id: 'sstatussubject1',
				schemaName: new SchemaName( self::SELECT_SCHEMA ),
				statements: new StatementList( [ TestStatement::build( 'Status', 'o1', SelectType::NAME ) ] )
			)
		);

		$this->assertContains(
			'Schema:' . self::SELECT_SCHEMA,
			$this->pagesTheParseDependsOn( '{{#neowiki_value: Status }}', self::SELECT_PAGE )
		);
	}

	public function testAViewNamingALayoutDependsOnThatLayout(): void {
		$this->markTestSkippedIfExtensionNotLoaded( 'Scribunto' );

		$this->assertContains(
			'Layout:' . self::READ_LAYOUT,
			$this->pagesTheParseDependsOn( '{{#view: layout=' . self::READ_LAYOUT . ' }}', self::READ_PAGE )
		);
	}

	public function testAViewNamingALayoutWithItsNamespaceDependsOnThatLayout(): void {
		$this->markTestSkippedIfExtensionNotLoaded( 'Scribunto' );

		$dependencies = $this->pagesTheParseDependsOn( '{{#view: layout=Layout:' . self::READ_LAYOUT . ' }}', self::READ_PAGE );

		$this->assertContains( 'Layout:' . self::READ_LAYOUT, $dependencies );
		$this->assertNotContains( 'Layout:Layout:' . self::READ_LAYOUT, $dependencies );
	}

	public function testReadingTheStatementsAViewShowsDependsOnTheLayoutNotCreatedYet(): void {
		$this->createSchema( TestSubject::DEFAULT_SCHEMA_ID );

		$this->assertContains(
			'Layout:' . self::READ_LAYOUT,
			$this->pagesTheInvocationDependsOn( 'getViewStatements', self::READ_LAYOUT )
		);
	}

	public function testReadingItsOwnSubjectsDoesNotMakeThePageDependOnItself(): void {
		$this->assertNotContains(
			self::READ_PAGE,
			$this->pagesTheParseDependsOn( '{{#neowiki_value: Owner }}', self::READ_PAGE )
		);
	}

	public function testReadingAPageThatDoesNotExistDependsOnIt(): void {
		$this->assertContains(
			self::MISSING_PAGE,
			$this->pagesTheParseDependsOn( '{{#neowiki_value: Motto | page=' . self::MISSING_PAGE . ' }}' )
		);
	}

	/**
	 * Read access is denied first: the name is recorded before the permission check, and reading a
	 * special page's Subjects throws (#1536).
	 */
	public function testReadingATitleThatCannotBeAPageDoesNotDependOnIt(): void {
		$this->denyAnonymousReadOf( 'Special:Version' );

		$this->assertNotContains(
			'Special:Version',
			$this->pagesTheParseDependsOn( '{{#neowiki_value: Motto | page=Special:Version }}' )
		);
	}

	/**
	 * @dataProvider luaReadProvider
	 */
	public function testLuaReadDependsOnThePageItReadsFrom( string $function, string $argument, string $readPage ): void {
		$this->assertContains( $readPage, $this->pagesTheInvocationDependsOn( $function, $argument ) );
	}

	public function testReadingTheStatementsAViewShowsDependsOnTheSchemaOfARelationTarget(): void {
		$this->createSchema( TestSubject::DEFAULT_SCHEMA_ID, json_encode( [ 'propertyDefinitions' => [
			'Owner' => [ 'type' => 'relation', 'targetSchemas' => [ self::TARGET_SCHEMA ] ],
		] ] ) );

		$this->assertContains(
			'Schema:' . self::TARGET_SCHEMA,
			$this->pagesTheInvocationDependsOn( 'getViewStatements', self::READ_LAYOUT )
		);
	}

	public static function luaReadProvider(): iterable {
		yield 'getValue by page name' => [ 'getValue', self::READ_PAGE, self::READ_PAGE ];
		yield 'getAll by Subject ID' => [ 'getAll', self::READ_SUBJECT_ID, self::READ_PAGE ];
		yield 'getMainSubject' => [ 'getMainSubject', self::READ_PAGE, self::READ_PAGE ];
		yield 'getSubject' => [ 'getSubject', self::READ_SUBJECT_ID, self::READ_PAGE ];
		yield 'getSubjects' => [ 'getSubjects', self::READ_PAGE, self::READ_PAGE ];
		yield 'a relation label, off the page hosting its target' => [ 'getRelationLabel', self::READ_PAGE, self::TARGET_PAGE ];
		yield 'getSchema, of a Schema not created yet' => [ 'getSchema', self::READ_SCHEMA, 'Schema:' . self::READ_SCHEMA ];
		yield 'getViewStatements, of the page hosting the Subject' => [ 'getViewStatements', self::READ_LAYOUT, self::READ_PAGE ];
		yield 'getViewStatements, of the Subject\'s Schema' => [ 'getViewStatements', self::READ_LAYOUT, 'Schema:' . TestSubject::DEFAULT_SCHEMA_ID ];
	}

}
