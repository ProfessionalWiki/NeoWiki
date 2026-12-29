<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Persistence;

use Laudis\Neo4j\Contracts\TransactionInterface;
use Laudis\Neo4j\Databags\SummarizedResult;
use ProfessionalWiki\NeoWiki\Application\Source\SchemaResolver;
use ProfessionalWiki\NeoWiki\Domain\Page\Page;
use ProfessionalWiki\NeoWiki\Domain\Page\PageId;
use ProfessionalWiki\NeoWiki\Domain\Page\PageSubjects;
use ProfessionalWiki\NeoWiki\Domain\Relation\TypedRelationList;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyName;
use ProfessionalWiki\NeoWiki\Domain\Schema\Schema;
use ProfessionalWiki\NeoWiki\Domain\Statement;
use ProfessionalWiki\NeoWiki\Domain\Subject\StatementList;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectDisplayName;
use Psr\Log\LoggerInterface;

/**
 * Writes the Subjects of one page to the graph, with one query per concern rather than per Subject.
 */
class Neo4jSubjectUpdater {

	public function __construct(
		private readonly TransactionInterface $transaction,
		private readonly PageId $pageId,
		private readonly SchemaResolver $schemaResolver,
		private readonly Neo4jValueBuilderRegistry $valueBuilderRegistry,
		private readonly LoggerInterface $logger,
		private readonly string $wikiId,
		private readonly Neo4jOrphanCandidates $orphanCandidates,
	) {
	}

	/**
	 * Reports the ids of the Subjects it wrote, which leave out those whose Schema does not resolve.
	 *
	 * @return string[]
	 */
	public function updateSubjects( Page $page ): array {
		$subjects = $this->subjectsWithSchema( $page->getSubjects() );

		if ( $subjects === [] ) {
			return [];
		}

		// updateNodeProperties must precede updateHasSubjectRelations and updateNodeLabels: those two
		// only MATCH the subjects' nodes, and this is the step that creates them. Move it after them
		// and a subject with no relations silently loses its page link and its Schema label.
		$currentLabels = $this->updateNodeProperties( $subjects, $page );

		$this->updateRelations( $subjects );
		$this->updateHasSubjectRelations( $subjects );
		$this->updateNodeLabels( $subjects, $currentLabels );

		return array_map( fn ( Neo4jPageSubject $pageSubject ) => $pageSubject->getId(), $subjects );
	}

	/**
	 * Subjects whose Schema cannot be found are left out of the write. Resolution goes through the
	 * Schema's own Source (ADR 23), so a Schema this wiki cannot reach drops its Subjects the same way a
	 * deleted one does.
	 *
	 * @return Neo4jPageSubject[]
	 */
	private function subjectsWithSchema( PageSubjects $pageSubjects ): array {
		$mainSubjectId = $pageSubjects->getMainSubject()?->id->text;
		$subjects = [];

		foreach ( $pageSubjects->getAllSubjects()->asArray() as $subject ) {
			$schema = $this->schemaResolver->getSchema( $subject->getSchemaReference() );

			if ( $schema === null ) {
				$this->logger->warning( 'Schema not found: ' . $subject->getSchemaReference()->getText() );
				continue;
			}

			$subjects[] = new Neo4jPageSubject(
				subject: $subject,
				schema: $schema,
				isMainSubject: $subject->id->text === $mainSubjectId
			);
		}

		return $subjects;
	}

	/**
	 * Creates the nodes with the :Subject label: the later steps of the save match them by that label.
	 * Returns the labels each node carries now, which the label reconciliation needs and which nothing
	 * between here and there changes.
	 *
	 * @param Neo4jPageSubject[] $subjects
	 * @return array<string, string[]>
	 */
	private function updateNodeProperties( array $subjects, Page $page ): array {
		/**
		 * @var SummarizedResult $result
		 */
		$result = $this->transaction->run(
			'UNWIND $subjects AS row
				MERGE (node:Subject {wiki_id: $wikiId, id: row.id})
				SET node = row.properties
				RETURN row.id AS id, labels(node) AS labels',
			[
				'wikiId' => $this->wikiId,
				'subjects' => array_map(
					fn ( Neo4jPageSubject $pageSubject ) => [
						'id' => $pageSubject->getId(),
						'properties' => $this->nodeProperties( $pageSubject, $page ),
					],
					$subjects
				),
			]
		);

		$labels = [];

		foreach ( $result->toArray() as $record ) {
			$labels[$record->get( 'id' )] = $record->get( 'labels' )->toArray();
		}

		return $labels;
	}

	/**
	 * @return array<string, mixed>
	 */
	private function nodeProperties( Neo4jPageSubject $pageSubject, Page $page ): array {
		$subject = $pageSubject->subject;

		$properties = $this->statementsToNodeProperties( $subject->getStatements() )
			+ $this->suffixedProperties( $subject->getStatements(), $pageSubject->schema );

		// Assigned rather than array_merge()d: a property named like a decimal integer is an int
		// key by then, and array_merge() renumbers those, which would file its value under a
		// different property name.
		$properties['id'] = $subject->id->text;
		$properties['wiki_id'] = $this->wikiId;

		$name = $this->nodeName( $pageSubject, $page );

		if ( $name === null ) {
			// Explicit, because a Property Name may collide with a fixed one and must not win it.
			unset( $properties['name'] );
		}
		else {
			$properties['name'] = $name;
		}

		return $properties;
	}

	/**
	 * The name a Subject node carries: the tiers the graph materializes, which a page move keeps
	 * current through the reprojection it already triggers.
	 */
	private function nodeName( Neo4jPageSubject $pageSubject, Page $page ): ?string {
		return SubjectDisplayName::labelOrPageName(
			$pageSubject->subject,
			$page->getSubjects(),
			$page->getProperties()->getName()
		);
	}

	/**
	 * @return array<string, mixed>
	 */
	public function statementsToNodeProperties( StatementList $statements ): array {
		$nodeProps = [];

		foreach ( $statements->asArray() as $statement ) {
			$propertyTypeName = $statement->getPropertyType();

			if ( !$this->valueBuilderRegistry->hasBuilder( $propertyTypeName ) ) {
				continue;
			}

			$neo4jValue = $this->valueBuilderRegistry->buildNeo4jValue( $propertyTypeName, $statement->getValue() );

			if ( $neo4jValue !== null ) {
				$this->warnOnDroppedValues( $statement, $neo4jValue );
				$nodeProps[$statement->getPropertyName()->text] = $neo4jValue;
			}
		}

		return $nodeProps;
	}

	/**
	 * A value builder can drop values it cannot represent in the graph (e.g. an
	 * unparseable dateTime), leaving the projection with fewer values than the
	 * authoritative revision slot. That divergence is otherwise silent, so warn.
	 */
	private function warnOnDroppedValues( Statement $statement, mixed $neo4jValue ): void {
		$inputValues = $statement->getValue()->toScalars();

		if ( !is_array( $inputValues ) || !is_array( $neo4jValue ) ) {
			return;
		}

		$droppedCount = count( $inputValues ) - count( $neo4jValue );

		if ( $droppedCount < 1 ) {
			return;
		}

		$this->logger->warning(
			'Dropped ' . $droppedCount . ' unpersistable value(s) of property "'
			. $statement->getPropertyName()->text . '" on page ' . $this->pageId->id
			. ' when projecting to the graph'
		);
	}

	/**
	 * The node properties a Statement's Property Type writes beside the Statement's own, under its Property's name
	 * followed by a suffix, such as the latest day of each date. A Property can carry such a name, and then keeps it.
	 * The Schema is asked as well as the Statements, so that a Subject leaving that Property empty does not get the
	 * suffixed values under its name.
	 *
	 * @return array<string, mixed>
	 */
	public function suffixedProperties( StatementList $statements, Schema $schema ): array {
		$properties = [];

		foreach ( $statements->asArray() as $statement ) {
			$values = $this->valueBuilderRegistry->buildSuffixedValues( $statement->getPropertyType(), $statement->getValue() );

			foreach ( $values as $suffix => $value ) {
				$name = $statement->getPropertyName()->text . $suffix;

				if ( !$schema->hasProperty( $name ) && $statements->getStatement( new PropertyName( $name ) ) === null ) {
					$properties[$name] = $value;
				}
			}
		}

		return $properties;
	}

	/**
	 * @param Neo4jPageSubject[] $subjects
	 */
	private function updateRelations( array $subjects ): void {
		$relations = [];

		foreach ( $subjects as $pageSubject ) {
			$relations[$pageSubject->getId()] = $this->withoutForeignTargets( $pageSubject->subject->getTypedRelations() );
		}

		( new Neo4jPageRelationUpdater( $this->transaction, $this->wikiId, $this->orphanCandidates ) )
			->updateRelations( $relations );
	}

	/**
	 * A relation to a Subject of another Source is not projected. Creating the edge would MERGE a stub
	 * node for the target and stamp it with this wiki's `wiki_id`, which every node carries and which
	 * would then be a lie (graph-model.md); the alternative, a node without one, no query scopes
	 * correctly. Cross-Source querying waits on a design for that (ADR 23). This drops the edge for
	 * every non-local target, including one whose Source is registered and resolvable, so a Subject
	 * readable over REST can still be missing this edge in the graph. The RDF projection differs: it
	 * names a registered Source's target under that Source's own base IRI.
	 */
	private function withoutForeignTargets( TypedRelationList $relations ): TypedRelationList {
		$local = [];

		foreach ( $relations->relations as $relation ) {
			if ( $relation->targetId->isLocal() ) {
				$local[] = $relation;
				continue;
			}

			$this->logger->warning(
				'Not projecting relation ' . $relation->id->asString() . ' on page ' . $this->pageId->id
				. ': its target ' . $relation->targetId->text . ' comes from another Source'
			);
		}

		return new TypedRelationList( $local );
	}

	/**
	 * @param Neo4jPageSubject[] $subjects
	 */
	private function updateHasSubjectRelations( array $subjects ): void {
		$this->transaction->run(
			'MATCH (page:Page {id: $pageId, wiki_id: $wikiId})
				UNWIND $subjects AS row
				MATCH (subject:Subject {wiki_id: $wikiId, id: row.id})
				MERGE (page)-[:HasSubject {isMain: row.isMain, isDependent: row.isDependent}]->(subject)',
			[
				'pageId' => $this->pageId->id,
				'wikiId' => $this->wikiId,
				'subjects' => array_map(
					fn ( Neo4jPageSubject $pageSubject ) => [
						'id' => $pageSubject->getId(),
						'isMain' => $pageSubject->isMainSubject,
						'isDependent' => $pageSubject->schema->subjectsAreDependent(),
					],
					$subjects
				),
			]
		);
	}

	/**
	 * @param Neo4jPageSubject[] $subjects
	 * @param array<string, string[]> $currentLabels
	 */
	private function updateNodeLabels( array $subjects, array $currentLabels ): void {
		$labelsToRemove = [];
		$labelsToAdd = [];

		foreach ( $subjects as $pageSubject ) {
			$oldLabels = $currentLabels[$pageSubject->getId()] ?? [];
			$newLabels = [ 'Subject', $pageSubject->subject->getSchemaName()->getText() ];

			$labelsToRemove[$pageSubject->getId()] = array_diff( $oldLabels, $newLabels );
			$labelsToAdd[$pageSubject->getId()] = array_diff( $newLabels, $oldLabels );
		}

		Neo4jNodeLabels::remove( $this->transaction, $this->wikiId, $labelsToRemove );
		Neo4jNodeLabels::add( $this->transaction, $this->wikiId, $labelsToAdd );
	}

}
