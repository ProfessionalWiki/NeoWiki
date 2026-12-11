<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Infrastructure;

use Closure;
use ProfessionalWiki\NeoWiki\Domain\GraphDatabase\GraphDatabasePlugin;
use ProfessionalWiki\NeoWiki\Domain\Page\Page;
use ProfessionalWiki\NeoWiki\Domain\Page\PageId;

/**
 * Queues a purge of the pages showing graph query results after each write to the stores: after it, so
 * a page the purge re-parses reads the new data.
 */
class PurgingGraphStore implements GraphDatabasePlugin {

	/**
	 * @param Closure(): void $queuePurge
	 */
	public function __construct(
		private readonly GraphDatabasePlugin $store,
		private readonly Closure $queuePurge,
	) {
	}

	public function initialize(): void {
		$this->store->initialize();
	}

	public function savePage( Page $page ): void {
		$this->store->savePage( $page );
		( $this->queuePurge )();
	}

	public function deletePage( PageId $pageId ): void {
		$this->store->deletePage( $pageId );
		( $this->queuePurge )();
	}

}
