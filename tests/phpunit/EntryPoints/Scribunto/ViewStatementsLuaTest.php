<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints\Scribunto;

use MediaWiki\Extension\Scribunto\ScribuntoContent;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\Subject\StatementList;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectMap;
use ProfessionalWiki\NeoWiki\Domain\Value\BooleanValue;
use ProfessionalWiki\NeoWiki\Domain\Value\NumberValue;
use ProfessionalWiki\NeoWiki\Tests\Data\TestRelation;
use ProfessionalWiki\NeoWiki\Tests\Data\TestStatement;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubject;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;
use ProfessionalWiki\NeoWiki\Tests\ParseTimePermissionFixtures;

/**
 * Needs the integration base and the database for the real parser, Scribunto, and the Schema, Layout and Subject
 * pages the function reads.
 *
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\Scribunto\ScribuntoLuaLibrary
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\Scribunto\ViewStatementsLookup
 * @group Database
 */
class ViewStatementsLuaTest extends NeoWikiIntegrationTestCase {

	use ParseTimePermissionFixtures;

	private const string PAGE = 'ViewStatementsLuaTestPage';
	private const string SUBJECT_ID = 's1viewStatement';
	private const string OWNER_ID = 's1viewStatemen2';
	private const string HOST_ID = 's1viewHost11111';
	private const string OFFICE_ID = 's1viewDesk11111';
	private const string BRANCH_ID = 's1viewBranch111';
	private const string SCHEMA = 'ViewStatementsLuaTestSchema';
	private const string LAYOUT = 'ViewStatementsLuaTestCard';
	private const string MODULE = 'ViewStatementsLuaTest';

	private const string MODULE_CODE = "local nw = require( 'mw.neowiki' )\n"
		. "local p = {}\n"
		. "function p.shown( frame )\n"
		. "	local statements = nw.getViewStatements( frame.args.subject, frame.args.layout )\n"
		. "	if not statements then return 'nothing' end\n"
		. "	local lines = {}\n"
		. "	for _, statement in ipairs( statements ) do\n"
		. "		table.insert( lines, statement.property .. ' (' .. statement.propertyType .. '): '"
		. " .. table.concat( statement.values, ' | ' ) )\n"
		. "	end\n"
		. "	return table.concat( lines, '; ' )\n"
		. "end\n"
		. 'return p';

	protected function setUp(): void {
		parent::setUp();
		$this->markTestSkippedIfExtensionNotLoaded( 'Scribunto' );

		$this->createSchema( self::SCHEMA, json_encode( [ 'propertyDefinitions' => [
			'Name' => [ 'type' => 'text' ],
			'Revenue' => [ 'type' => 'number', 'precision' => 2 ],
			'Status' => [ 'type' => 'select', 'options' => [ [ 'id' => 'o1', 'label' => 'Active' ] ] ],
			'Founded' => [ 'type' => 'date' ],
			'Owner' => [ 'type' => 'relation', 'targetSchemas' => [ self::SCHEMA ] ],
			'Listed' => [ 'type' => 'boolean' ],
		] ] ) );
		$this->createPageWithSubjects( 'ViewStatementsLuaTestOwner', TestSubject::build( id: self::OWNER_ID, label: 'Globex' ) );
		$this->createPageWithSubjects( self::PAGE, TestSubject::build(
			id: self::SUBJECT_ID,
			schemaName: new SchemaName( self::SCHEMA ),
			statements: new StatementList( [
				TestStatement::build( 'Name', 'ACME' ),
				TestStatement::build( 'Revenue', new NumberValue( 1000.5 ), 'number' ),
				TestStatement::build( 'Status', 'o1', 'select' ),
				TestStatement::build( 'Founded', '2025-06-15', 'date' ),
				TestStatement::buildRelation( 'Owner', [ TestRelation::build( targetId: self::OWNER_ID ) ] ),
				TestStatement::build( 'Listed', new BooleanValue( true ), 'boolean' ),
			] )
		) );
		$this->createLayout( self::LAYOUT, json_encode( [
			'schema' => self::SCHEMA,
			'type' => 'lua',
			'displayRules' => [
				[ 'property' => 'Revenue', 'displayAttributes' => [ 'precision' => 0 ] ],
				[ 'property' => 'Status' ],
			],
		] ) );
		$this->editPage( Title::makeTitle( NS_MODULE, self::MODULE ), new ScribuntoContent( self::MODULE_CODE ) );
	}

	public function testShowsTheStatementsTheLayoutNamesAsTheViewShowsThem(): void {
		$this->assertStringContainsString(
			'Revenue (number): 1001; Status (select): Active',
			$this->shown( self::SUBJECT_ID, self::LAYOUT )
		);
	}

	public function testShowsEveryStatementWithAValueWithoutALayout(): void {
		$this->assertStringContainsString(
			'Name (text): ACME; Revenue (number): 1000.50; Status (select): Active; Founded (date): Jun 15, 2025; '
				. 'Owner (relation): Globex; Listed (boolean): Yes',
			$this->shown( self::SUBJECT_ID, '' )
		);
	}

	public function testShowsEveryStatementWithAValueForALayoutThatDoesNotExist(): void {
		$this->assertStringContainsString( 'Name (text): ACME;', $this->shown( self::SUBJECT_ID, 'NoSuchLayout' ) );
	}

	public function testShowsEveryStatementWithAValueForALayoutTheReaderMayNotRead(): void {
		$this->denyAnonymousReadOf( 'Layout:' . self::LAYOUT );

		$this->assertStringContainsString( 'Name (text): ACME;', $this->shown( self::SUBJECT_ID, self::LAYOUT ) );
	}

	public function testLeavesOutARelationToADependentSubjectNamedAfterItsHostSubject(): void {
		$this->createHostWithOffices();

		$this->assertStringNotContainsString( 'Office (relation)', $this->shown( self::HOST_ID, '' ) );
	}

	public function testShowsARelationToADependentSubjectWithALabel(): void {
		$this->createHostWithOffices();

		$this->assertStringContainsString( 'Branch (relation): Harbour office', $this->shown( self::HOST_ID, '' ) );
	}

	public function testReturnsNilForASubjectTheReaderMayNotRead(): void {
		$this->denyAnonymousReadOf( self::PAGE );

		$this->assertStringContainsString( 'nothing', $this->shown( self::SUBJECT_ID, self::LAYOUT ) );
	}

	public function testReturnsNilForASubjectWhoseSchemaDoesNotExist(): void {
		$this->createPageWithSubjects(
			'ViewStatementsLuaTestOrphan',
			TestSubject::build( id: 's1viewStatemen3', schemaName: new SchemaName( 'ViewStatementsLuaTestNoSuchSchema' ) )
		);

		$this->assertStringContainsString( 'nothing', $this->shown( 's1viewStatemen3', '' ) );
	}

	public function testReturnsNilForASubjectThatDoesNotExist(): void {
		$this->assertStringContainsString( 'nothing', $this->shown( 's1nonexistent11', self::LAYOUT ) );
	}

	/**
	 * A Subject pointing at two Dependent Subjects on its page: one without a label, which reads name after their Host
	 * Subject, and one with.
	 */
	private function createHostWithOffices(): void {
		$this->createSchema( 'ViewStatementsLuaTestOffice', json_encode( [
			'subjectsAreDependent' => true,
			'propertyDefinitions' => [ 'City' => [ 'type' => 'text' ] ],
		] ) );
		$this->createSchema( 'ViewStatementsLuaTestHost', json_encode( [ 'propertyDefinitions' => [
			'Name' => [ 'type' => 'text' ],
			'Office' => [ 'type' => 'relation', 'targetSchemas' => [ 'ViewStatementsLuaTestOffice' ] ],
			'Branch' => [ 'type' => 'relation', 'targetSchemas' => [ 'ViewStatementsLuaTestOffice' ] ],
		] ] ) );
		$this->createPageWithSubjects(
			'ViewStatementsLuaTestHostPage',
			TestSubject::build(
				id: self::HOST_ID,
				schemaName: new SchemaName( 'ViewStatementsLuaTestHost' ),
				statements: new StatementList( [
					TestStatement::build( 'Name', 'Host' ),
					TestStatement::buildRelation( 'Office', [ TestRelation::build( targetId: self::OFFICE_ID ) ] ),
					TestStatement::buildRelation( 'Branch', [ TestRelation::build( targetId: self::BRANCH_ID ) ] ),
				] )
			),
			new SubjectMap(
				TestSubject::build( id: self::OFFICE_ID, label: null, schemaName: new SchemaName( 'ViewStatementsLuaTestOffice' ) ),
				TestSubject::build( id: self::BRANCH_ID, label: 'Harbour office', schemaName: new SchemaName( 'ViewStatementsLuaTestOffice' ) ),
			)
		);
	}

	private function shown( string $subjectId, string $layoutName ): string {
		return $this->parseWikitextOn(
			self::PAGE,
			'{{#invoke:' . self::MODULE . '|shown|subject=' . $subjectId . '|layout=' . $layoutName . '}}'
		);
	}

}
