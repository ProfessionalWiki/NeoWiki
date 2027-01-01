<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application\Violations;

use ProfessionalWiki\NeoWiki\Application\SubjectSummaries\SubjectSummarySearchTimeoutException;

interface ViolationLookup {

	/**
	 * Leaves out the Violations on pages the reader may not read.
	 *
	 * @throws SubjectSummarySearchTimeoutException
	 */
	public function getViolations( ViolationQuery $query ): ViolationList;

}
