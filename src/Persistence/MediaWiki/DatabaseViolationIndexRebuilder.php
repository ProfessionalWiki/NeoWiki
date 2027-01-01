<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Persistence\MediaWiki;

use ProfessionalWiki\NeoWiki\Application\Validation\PageViolationChecker;
use ProfessionalWiki\NeoWiki\Domain\Page\PageId;
use Wikimedia\Rdbms\IDatabase;

/**
 * Checks every page holding Subjects, in page id order, a batch at a time. Rows a page keeps after losing its Subjects
 * without a hook firing stay, out of the list's sight: it shows only the Subjects the Subject index has.
 */
class DatabaseViolationIndexRebuilder {

	public const int DEFAULT_BATCH_SIZE = 100;

	public function __construct(
		private readonly IDatabase $db,
		private readonly PageViolationChecker $checker,
		private readonly int $batchSize,
	) {
	}

	/**
	 * @return ?int The page id the next batch starts after, null after the last
	 */
	public function checkBatch( int $afterPageId ): ?int {
		$pageIds = SubjectSlotPages::pageIdsAfter( $this->db, $afterPageId, $this->batchSize );

		foreach ( $pageIds as $pageId ) {
			$this->checker->checkPage( new PageId( $pageId ) );
		}

		return count( $pageIds ) === $this->batchSize ? $pageIds[array_key_last( $pageIds )] : null;
	}

}
