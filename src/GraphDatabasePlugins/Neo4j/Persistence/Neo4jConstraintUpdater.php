<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Persistence;

class Neo4jConstraintUpdater {

	public function __construct(
		private Neo4jWriteQueryEngine $queryEngine
	) {
	}

	public function createDefaultConstraints(): void {
		// Pages and Subjects are identified per wiki: wikis sharing a graph can hold the same page id, and
		// the same Subject id once content is copied between them.
		$this->queryEngine->runWriteQuery(
			'CREATE CONSTRAINT `Page wiki_id id` IF NOT EXISTS FOR (node:Page) REQUIRE (node.wiki_id, node.id) IS UNIQUE'
		);

		$this->queryEngine->runWriteQuery(
			'CREATE CONSTRAINT `Subject wiki_id id` IF NOT EXISTS FOR (node:Subject) REQUIRE (node.wiki_id, node.id) IS UNIQUE'
		);

		// Graphs from before Subjects were identified per wiki have this constraint, which refuses the same
		// Subject id in a second wiki.
		$this->queryEngine->runWriteQuery( 'DROP CONSTRAINT `Subject id` IF EXISTS' );
	}

	public function createDefaultIndexes(): void {
		// Not a uniqueness constraint: a failed projection can leave a node holding a title its page no
		// longer has, and a constraint would then reject the projection of the page that took that title.
		$this->queryEngine->runWriteQuery(
			'CREATE INDEX `Page namespaceId dbKey` IF NOT EXISTS FOR (node:Page) ON (node.namespaceId, node.dbKey)'
		);
	}

}
