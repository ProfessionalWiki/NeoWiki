<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\GraphDatabasePlugins\Neo4j\Persistence;

use ProfessionalWiki\NeoWiki\Tests\Data\TestSources;
use Laudis\Neo4j\Contracts\TransactionInterface;
use Laudis\Neo4j\Types\Date;
use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Domain\Page\Page;
use ProfessionalWiki\NeoWiki\Domain\Page\PageId;
use ProfessionalWiki\NeoWiki\Domain\Page\PageProperties;
use ProfessionalWiki\NeoWiki\Domain\Page\PageSubjects;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinitions;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\Statement;
use ProfessionalWiki\NeoWiki\Domain\Subject\StatementList;
use ProfessionalWiki\NeoWiki\Domain\Subject\Subject;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectId;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectLabel;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectMap;
use DateTimeImmutable;
use ProfessionalWiki\NeoWiki\Domain\Value\RelationValue;
use ProfessionalWiki\NeoWiki\Domain\Value\StringValue;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Persistence\Neo4jOrphanCandidates;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Persistence\Neo4jValueBuilderRegistry;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Persistence\Neo4jSubjectUpdater;
use ProfessionalWiki\NeoWiki\Tests\Data\TestRelation;
use ProfessionalWiki\NeoWiki\Tests\Data\TestProperty;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSchema;
use ProfessionalWiki\NeoWiki\Tests\Data\TestStatement;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\InMemorySchemaLookup;
use Psr\Log\LogLevel;
use WMDE\PsrLogTestDoubles\LegacyLoggerSpy;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaReference;

/**
 * @covers \ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Persistence\Neo4jSubjectUpdater
 */
class Neo4jSubjectUpdaterTest extends TestCase {

	private const string SCHEMA_NAME = 'SubjectUpdaterTestSchema';

	private TransactionInterface $transaction;
	private InMemorySchemaLookup $schemaLookup;
	private PageId $pageId;
	private LegacyLoggerSpy $logger;
	private Subject $subject;

	protected function setUp(): void {
		$this->transaction = $this->createMock( TransactionInterface::class );
		$this->pageId = new PageId( 1333333337 );

		$this->schemaLookup = new InMemorySchemaLookup();
		$this->logger = new LegacyLoggerSpy();

		$subjectId = new SubjectId( 'sTestSUT1111111' );
		$this->subject = new Subject(
			$subjectId,
			new SubjectLabel( 'Test Label' ),
			SchemaReference::local( new SchemaName( self::SCHEMA_NAME ) ),
			new StatementList( [] )
		);
	}

	private function newSubjectUpdater( ?Neo4jValueBuilderRegistry $valueBuilderRegistry = null ): Neo4jSubjectUpdater {
		return new Neo4jSubjectUpdater(
			$this->transaction,
			$this->pageId,
			TestSources::newSchemaResolver( $this->schemaLookup ),
			$valueBuilderRegistry ?? Neo4jValueBuilderRegistry::withCoreBuilders(),
			$this->logger,
			'test_wiki',
			new Neo4jOrphanCandidates(),
		);
	}

	private function updateSubject(): void {
		$this->newSubjectUpdater()->updateSubjects(
			$this->newPage( new PageSubjects( null, new SubjectMap( $this->subject ) ) )
		);
	}

	private function newPage( PageSubjects $subjects ): Page {
		return new Page(
			$this->pageId,
			new PageProperties( [ PageProperties::NAME => 'Updater test page' ] ),
			$subjects
		);
	}

	public function testSubjectWithMissingSchemaDoesNotRunTransaction(): void {
		$this->transaction
			->expects( $this->never() )
			->method( 'run' );

		$this->updateSubject();
	}

	public function testSubjectWithMissingSchemaLogsWarning(): void {
		$this->updateSubject();

		$this->assertSame(
			[ 'Schema not found: SubjectUpdaterTestSchema' ],
			$this->logger->getLogCalls()->getMessages()
		);
		$this->assertSame(
			LogLevel::WARNING,
			$this->logger->getFirstLogCall()->getLevel()
		);
	}

	public function testSkipsStatementsWithUnknownPropertyType(): void {
		$registry = new Neo4jValueBuilderRegistry();
		$registry->registerBuilder( 'text', static fn( $value ) => $value->toScalars() );

		$statements = new StatementList( [
			TestStatement::build( property: 'P1', value: new StringValue( 'foo' ), propertyType: 'text' ),
			TestStatement::build( property: 'P2', value: new StringValue( 'https://bar.com' ), propertyType: 'url' ),
			TestStatement::build( property: 'P3', value: new StringValue( 'baz' ), propertyType: 'text' ),
		] );

		$this->assertEquals(
			[
				'P1' => [ 'foo' ],
				'P3' => [ 'baz' ],
			],
			$this->newSubjectUpdater( $registry )->statementsToNodeProperties( $statements )
		);
	}

	public function testConvertsDateTimeStatementValuesToDateTimeObjects(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$statements = new StatementList( [
			TestStatement::build( property: 'P1', value: new StringValue( 'plain' ), propertyType: 'text' ),
			TestStatement::build(
				property: 'P2',
				value: new StringValue( '2024-01-01T12:00:00Z' ),
				propertyType: 'dateTime'
			),
		] );

		$this->assertEquals(
			[
				'P1' => [ 'plain' ],
				'P2' => [ new DateTimeImmutable( '2024-01-01T12:00:00Z' ) ],
			],
			$this->newSubjectUpdater( $registry )->statementsToNodeProperties( $statements )
		);
	}

	public function testWarnsWhenDateTimeValuesAreDroppedFromTheProjection(): void {
		$statements = new StatementList( [
			TestStatement::build(
				property: 'P1',
				value: new StringValue( '2024-01-01T12:00:00Z', 'not a datetime', '2025-06-15T08:30:00+02:00' ),
				propertyType: 'dateTime'
			),
		] );

		$this->newSubjectUpdater()->statementsToNodeProperties( $statements );

		$this->assertSame(
			[ 'Dropped 1 unpersistable value(s) of property "P1" on page 1333333337 when projecting to the graph' ],
			$this->logger->getLogCalls()->getMessages()
		);
	}

	public function testDoesNotWarnWhenAllDateTimeValuesPersist(): void {
		$statements = new StatementList( [
			TestStatement::build(
				property: 'P1',
				value: new StringValue( '2024-01-01T12:00:00Z', '2025-06-15T08:30:00+02:00' ),
				propertyType: 'dateTime'
			),
		] );

		$this->newSubjectUpdater()->statementsToNodeProperties( $statements );

		$this->assertSame( [], $this->logger->getLogCalls()->getMessages() );
	}

	public function testConvertsDateStatementValuesToDateObjects(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$statements = new StatementList( [
			TestStatement::build( property: 'P1', value: new StringValue( 'plain' ), propertyType: 'text' ),
			TestStatement::build(
				property: 'P2',
				value: new StringValue( '2024-01-01' ),
				propertyType: 'date'
			),
		] );

		$this->assertEquals(
			[
				'P1' => [ 'plain' ],
				'P2' => [ new Date( 19723 ) ],
			],
			$this->newSubjectUpdater( $registry )->statementsToNodeProperties( $statements )
		);
	}

	public function testStoresTheLatestDayOfAYearPrecisionDateUnderItsNameWithLatest(): void {
		$statements = new StatementList( [
			TestStatement::build( property: 'Born', value: new StringValue( '1984' ), propertyType: 'date' ),
		] );

		$this->assertEquals(
			[ 'Born_latest' => [ new Date( 5478 ) ] ], // 1984-12-31
			$this->newSubjectUpdater()->suffixedProperties( $statements, TestSchema::build() )
		);
	}

	public function testWritesEachSuffixedValueUnderThePropertyNameFollowedByItsSuffix(): void {
		$this->assertSame(
			[ 'Shade_hex' => [ '#00ff00' ], 'Shade_name' => [ 'green' ] ],
			$this->newSubjectUpdater( $this->registryWithTwoColorSuffixes() )
				->suffixedProperties( $this->shadeStatements(), TestSchema::build() )
		);
	}

	public function testAPropertyNamedLikeOneSuffixedValueLeavesTheOthersWritten(): void {
		$schema = TestSchema::build( properties: new PropertyDefinitions( [
			'Shade_hex' => TestProperty::buildText(),
		] ) );

		$this->assertSame(
			[ 'Shade_name' => [ 'green' ] ],
			$this->newSubjectUpdater( $this->registryWithTwoColorSuffixes() )
				->suffixedProperties( $this->shadeStatements(), $schema )
		);
	}

	private function registryWithTwoColorSuffixes(): Neo4jValueBuilderRegistry {
		$registry = new Neo4jValueBuilderRegistry();
		$registry->registerSuffixedBuilder( 'color', '_hex', static fn( $value ): array => [ '#00ff00' ] );
		$registry->registerSuffixedBuilder( 'color', '_name', static fn( $value ): array => [ 'green' ] );

		return $registry;
	}

	private function shadeStatements(): StatementList {
		return new StatementList( [
			TestStatement::build( property: 'Shade', value: new StringValue( 'green' ), propertyType: 'color' ),
		] );
	}

	/**
	 * @dataProvider clashingStatementsProvider
	 * @param Statement[] $statements
	 */
	public function testAStatementNamedLikeTheLatestDaysKeepsTheName( array $statements ): void {
		$this->assertSame(
			[],
			$this->newSubjectUpdater()->suffixedProperties( new StatementList( $statements ), TestSchema::build() )
		);
	}

	public static function clashingStatementsProvider(): iterable {
		$date = TestStatement::build( property: 'Born', value: new StringValue( '1984' ), propertyType: 'date' );
		$clashing = TestStatement::build( property: 'Born_latest', value: new StringValue( 'mine' ), propertyType: 'text' );

		yield 'date statement first' => [ [ $date, $clashing ] ];
		yield 'date statement last' => [ [ $clashing, $date ] ];
	}

	/**
	 * Decided by the Schema, so that the key holds one kind of value on every Subject of it,
	 * whether or not a Subject fills the Property.
	 */
	public function testASchemaPropertyNamedLikeTheLatestDaysKeepsTheNameOnSubjectsThatLeaveItEmpty(): void {
		$statements = new StatementList( [
			TestStatement::build( property: 'Born', value: new StringValue( '1984' ), propertyType: 'date' ),
		] );
		$schema = TestSchema::build( properties: new PropertyDefinitions( [
			'Born_latest' => TestProperty::buildText(),
		] ) );

		$this->assertSame( [], $this->newSubjectUpdater()->suffixedProperties( $statements, $schema ) );
	}

	public function testWarnsWhenDateValuesAreDroppedFromTheProjection(): void {
		$statements = new StatementList( [
			TestStatement::build(
				property: 'P1',
				value: new StringValue( '2024-01-01', 'not a date', '2025-06-15' ),
				propertyType: 'date'
			),
		] );

		$this->newSubjectUpdater()->statementsToNodeProperties( $statements );

		$this->assertSame(
			[ 'Dropped 1 unpersistable value(s) of property "P1" on page 1333333337 when projecting to the graph' ],
			$this->logger->getLogCalls()->getMessages()
		);
	}

	public function testSkipsStatementsWithRelationType(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$statements = new StatementList( [
			TestStatement::build( property: 'P1', value: new StringValue( 'foo' ), propertyType: 'text' ),
			TestStatement::build( property: 'P2', value: new RelationValue( TestRelation::build() ), propertyType: 'relation' ),
			TestStatement::build( property: 'P3', value: new StringValue( 'baz' ), propertyType: 'text' ),
		] );

		$this->assertEquals(
			[
				'P1' => [ 'foo' ],
				'P3' => [ 'baz' ],
			],
			$this->newSubjectUpdater( $registry )->statementsToNodeProperties( $statements )
		);
	}

}
