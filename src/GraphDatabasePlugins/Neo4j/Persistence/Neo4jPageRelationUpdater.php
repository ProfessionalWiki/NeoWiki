<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Persistence;

use Laudis\Neo4j\Contracts\TransactionInterface;
use Laudis\Neo4j\Databags\SummarizedResult;
use ProfessionalWiki\NeoWiki\Domain\Relation\TypedRelationList;

/**
 * Reconciles the outgoing relations of a set of Subjects with the relations those Subjects hold.
 *
 * One query per concern rather than per relation: dropping relations that are gone, dropping those
 * whose type or target changed, and upserting the rest.
 */
class Neo4jPageRelationUpdater {

	public function __construct(
		private readonly TransactionInterface $transaction,
		private readonly string $wikiId,
		private readonly Neo4jOrphanCandidates $orphanCandidates,
	) {
	}

	/**
	 * @param array<string, TypedRelationList> $relationsBySubjectId
	 */
	public function updateRelations( array $relationsBySubjectId ): void {
		if ( $relationsBySubjectId === [] ) {
			return;
		}

		$relationsBySubjectId = array_map( $this->withoutRepeatedIds( ... ), $relationsBySubjectId );

		$this->removeNonexistentRelations( $relationsBySubjectId );

		$relationRows = $this->relationRows( $relationsBySubjectId );

		if ( $relationRows === [] ) {
			return;
		}

		$this->removeRelationsWithChangedTypeOrTarget( $relationRows );
		$this->createOrUpdateRelations( $relationRows );
	}

	/**
	 * A relation id addresses one edge of one Subject, so a repeated id keeps the last relation
	 * holding it: without this the batch would ask for two edges under the same id at once.
	 */
	private function withoutRepeatedIds( TypedRelationList $relations ): TypedRelationList {
		$byId = [];

		foreach ( $relations->relations as $relation ) {
			$byId[$relation->id->asString()] = $relation;
		}

		return new TypedRelationList( array_values( $byId ) );
	}

	/**
	 * @param array<string, TypedRelationList> $relationsBySubjectId
	 */
	private function removeNonexistentRelations( array $relationsBySubjectId ): void {
		$subjects = [];

		foreach ( $relationsBySubjectId as $subjectId => $relations ) {
			$subjects[] = [
				'subjectId' => (string)$subjectId,
				'relationIds' => $relations->getIdsAsStringArray(),
			];
		}

		$this->collectOrphanCandidates( $this->transaction->run(
			'UNWIND $subjects AS subject
				MATCH (:Subject {wiki_id: $wikiId, id: subject.subjectId})-[relation]->(target)
				WHERE NOT relation.id IN subject.relationIds
				DELETE relation
				RETURN DISTINCT target.id AS id',
			[ 'subjects' => $subjects, 'wikiId' => $this->wikiId ]
		) );
	}

	/**
	 * @param array<string, TypedRelationList> $relationsBySubjectId
	 * @return list<array<string, mixed>>
	 */
	private function relationRows( array $relationsBySubjectId ): array {
		$rows = [];

		foreach ( $relationsBySubjectId as $subjectId => $relations ) {
			foreach ( $relations->relations as $relation ) {
				$rows[] = [
					'subjectId' => (string)$subjectId,
					'relationId' => $relation->id->asString(),
					'relationType' => $relation->propertyName->text,
					'targetId' => $relation->targetId->text,
				];
			}
		}

		return $rows;
	}

	/**
	 * @param list<array<string, mixed>> $relationRows
	 */
	private function removeRelationsWithChangedTypeOrTarget( array $relationRows ): void {
		$this->collectOrphanCandidates( $this->transaction->run(
			'UNWIND $relations AS row
				MATCH (subject:Subject {wiki_id: $wikiId, id: row.subjectId})-[oldRelation {id: row.relationId}]->(oldTarget)
				WHERE type(oldRelation) <> row.relationType
					OR NOT (subject)-[oldRelation]->(:Subject {wiki_id: $wikiId, id: row.targetId})
				DELETE oldRelation
				RETURN DISTINCT oldTarget.id AS id',
			[ 'relations' => $relationRows, 'wikiId' => $this->wikiId ]
		) );
	}

	/**
	 * Records the targets of the relations just deleted: losing an incoming relation is what can leave
	 * a target as an orphan stub, swept at the end of the transaction.
	 */
	private function collectOrphanCandidates( SummarizedResult $deletedRelationTargets ): void {
		$this->orphanCandidates->add( ...array_map(
			fn ( $record ) => $record->get( 'id' ),
			$deletedRelationTargets->toArray()
		) );
	}

	/**
	 * @param list<array<string, mixed>> $relationRows
	 */
	private function createOrUpdateRelations( array $relationRows ): void {
		// A relation whose target Subject does not exist yet creates it as a stub: a node with only
		// the id and wiki_id properties and the Subject label. The stub is upgraded in place when the real
		// Subject is later saved, since the save path matches the same :Subject label, wiki_id and id.
		$this->transaction->run(
			'UNWIND $relations AS row
				MERGE (subject:Subject {wiki_id: $wikiId, id: row.subjectId})
				MERGE (target:Subject {wiki_id: $wikiId, id: row.targetId})
				MERGE (subject)-[relation:$(row.relationType) {id: row.relationId}]->(target)',
			[
				'relations' => $relationRows,
				'wikiId' => $this->wikiId,
			]
		);
	}

}
