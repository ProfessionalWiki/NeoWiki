<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Infrastructure;

use HTMLCacheUpdateJob;
use JobQueueGroup;
use MediaWiki\Title\Title;
use stdClass;
use Wikimedia\Rdbms\IConnectionProvider;

class GraphQueryPagesPurger {

	/**
	 * @param int<1, max> $batchSize
	 */
	public function __construct(
		private readonly IConnectionProvider $connectionProvider,
		private readonly JobQueueGroup $jobQueueGroup,
		private readonly int $batchSize,
	) {
	}

	/**
	 * Without a root job: core drops a one-page purge job while an identical one waits in the queue, and
	 * a root job would let this purge cancel the one that waits.
	 */
	public function purgeGraphQueryPages(): void {
		$lastPageId = 0;

		do {
			$pages = $this->graphQueryPagesAfter( $lastPageId );

			if ( $pages !== [] ) {
				$this->jobQueueGroup->push( $this->newPurgeJob( $pages ) );
				$lastPageId = array_key_last( $pages );
			}
		} while ( count( $pages ) === $this->batchSize );
	}

	/**
	 * @return array<int, array{0: int, 1: string}> Page IDs mapped to namespace and DB key, in ID order
	 */
	private function graphQueryPagesAfter( int $pageId ): array {
		$db = $this->connectionProvider->getReplicaDatabase();

		$rows = $db->newSelectQueryBuilder()
			->select( [ 'page_id', 'page_namespace', 'page_title' ] )
			->from( 'page_props' )
			->join( 'page', null, 'page_id = pp_page' )
			->where( [ 'pp_propname' => ParserPageDependencyRecorder::GRAPH_QUERY_PAGE_PROPERTY ] )
			->andWhere( $db->buildComparison( '>', [ 'pp_page' => $pageId ] ) )
			->orderBy( 'pp_page' )
			->limit( $this->batchSize )
			->caller( __METHOD__ )
			->fetchResultSet();

		$pages = [];

		/** @var stdClass $row */
		foreach ( $rows as $row ) {
			$pages[(int)$row->page_id] = [ (int)$row->page_namespace, (string)$row->page_title ];
		}

		return $pages;
	}

	/**
	 * @param non-empty-array<int, array{0: int, 1: string}> $pages
	 */
	private function newPurgeJob( array $pages ): HTMLCacheUpdateJob {
		[ $namespace, $dbKey ] = reset( $pages );

		return new HTMLCacheUpdateJob(
			Title::makeTitle( $namespace, $dbKey ),
			[ 'pages' => $pages, 'causeAction' => 'neowiki-graph-store-change' ]
		);
	}

}
