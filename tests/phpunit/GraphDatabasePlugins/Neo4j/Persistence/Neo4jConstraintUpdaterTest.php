<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\GraphDatabasePlugins\Neo4j\Persistence;

use Laudis\Neo4j\Exception\Neo4jException;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Persistence\Neo4jConstraintUpdater;
use ProfessionalWiki\NeoWiki\Tests\Data\TestPage;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubject;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;

/**
 * @covers \ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Persistence\Neo4jConstraintUpdater
 * @group Database
 */
class Neo4jConstraintUpdaterTest extends NeoWikiIntegrationTestCase {

	private const string SUBJECT_ID = 'sTestNCU1111111';

	public function setUp(): void {
		$this->setUpNeo4j();
		$this->createSchema( TestSubject::DEFAULT_SCHEMA_ID );
	}

	public function testDefaultConstraintsAreCreated(): void {
		$updater = $this->newConstraintUpdater();

		$updater->createDefaultConstraints();

		$result = $this->readGraph(
			'SHOW CONSTRAINTS YIELD name, entityType, labelsOrTypes, properties ORDER BY name'
		);

		$this->assertSame(
			[
				[
					'name' => 'Page wiki_id id',
					'entityType' => 'NODE',
					'labelsOrTypes' => [ 'Page' ],
					'properties' => [ 'wiki_id', 'id' ],
				],
				[
					'name' => 'Subject wiki_id id',
					'entityType' => 'NODE',
					'labelsOrTypes' => [ 'Subject' ],
					'properties' => [ 'wiki_id', 'id' ],
				]
			],
			$result->toRecursiveArray()
		);
	}

	public function testTheConstraintThatKeptASubjectIdToOneWikiIsRemoved(): void {
		$this->writeGraph( 'CREATE CONSTRAINT `Subject id` FOR (node:Subject) REQUIRE (node.id) IS UNIQUE' );

		$this->newConstraintUpdater()->createDefaultConstraints();

		$this->assertConstraintNames( [ 'Page wiki_id id', 'Subject wiki_id id' ] );
	}

	private function assertConstraintNames( array $expectedNames ): void {
		$result = $this->readGraph( 'SHOW CONSTRAINTS YIELD name ORDER BY name' );

		$this->assertSame( $expectedNames, array_column( $result->toRecursiveArray(), 'name' ) );
	}

	public function testDefaultConstraintsCanBeCreatedAgain(): void {
		$this->newConstraintUpdater()->createDefaultConstraints();
		$this->newConstraintUpdater()->createDefaultConstraints();

		$this->assertConstraintNames( [ 'Page wiki_id id', 'Subject wiki_id id' ] );
	}

	public function testPageTitleIndexIsCreated(): void {
		$updater = $this->newConstraintUpdater();

		$updater->createDefaultIndexes();

		$result = $this->readGraph(
			'SHOW INDEXES YIELD name, entityType, labelsOrTypes, properties, owningConstraint
				WHERE name = "Page namespaceId dbKey" AND owningConstraint IS NULL
				RETURN name, entityType, labelsOrTypes, properties'
		);

		$this->assertSame(
			[
				[
					'name' => 'Page namespaceId dbKey',
					'entityType' => 'NODE',
					'labelsOrTypes' => [ 'Page' ],
					'properties' => [ 'namespaceId', 'dbKey' ],
				]
			],
			$result->toRecursiveArray()
		);
	}

	private function newConstraintUpdater(): Neo4jConstraintUpdater {
		return new Neo4jConstraintUpdater(
			NeoWikiExtension::getInstance()->getWriteQueryEngine()
		);
	}

	public function testPageWithDuplicateIdInSameWikiCannotBeCreated(): void {
		$this->newConstraintUpdater()->createDefaultConstraints();

		$store = $this->newProjectionStore();
		$wikiId = NeoWikiExtension::getInstance()->config->wikiId;

		$store->savePage( TestPage::build( id: 42 ) );

		$this->expectException( Neo4jException::class );
		$this->expectExceptionMessageMatches(
			'/Neo.ClientError.Schema.ConstraintValidationFailed.*already exists with label `Page`/'
		);

		$this->writeGraph(
			'CREATE (:Page {name: "Test", id: 42, wiki_id: "' . $wikiId . '"} )'
		);
	}

	public function testPagesWithSameIdInDifferentWikisCanCoexist(): void {
		$this->newConstraintUpdater()->createDefaultConstraints();

		$store = $this->newProjectionStore();

		$store->savePage( TestPage::build( id: 42 ) );

		// A page with the same id but a different wiki_id must not violate the composite constraint.
		$this->writeGraph(
			'CREATE (:Page {name: "Test", id: 42, wiki_id: "some_other_wiki"} )'
		);

		$result = $this->readGraph( 'MATCH (page:Page {id: 42}) RETURN count(page) AS count' );

		$this->assertSame( 2, $result->first()->toRecursiveArray()['count'] );
	}

	public function testSubjectWithDuplicateIdInSameWikiCannotBeCreated(): void {
		$this->newConstraintUpdater()->createDefaultConstraints();

		$store = $this->newProjectionStore();
		$wikiId = NeoWikiExtension::getInstance()->config->wikiId;

		$store->savePage( TestPage::build(
			id: 42,
			mainSubject: TestSubject::build( id: self::SUBJECT_ID )
		) );

		$this->expectException( Neo4jException::class );
		$this->expectExceptionMessageMatches(
			'/Neo.ClientError.Schema.ConstraintValidationFailed.*already exists with label `Subject`/'
		);

		$this->writeGraph(
			'CREATE (:Subject {name: "Test", id: "' . self::SUBJECT_ID . '", wiki_id: "' . $wikiId . '"} )'
		);
	}

}
