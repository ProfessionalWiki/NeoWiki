<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application\Violations;

readonly class ViolationList {

	/**
	 * @param ListedViolation[] $violations
	 * @param ?ViolationCursor $nextCursor Null after the last
	 */
	public function __construct(
		public array $violations,
		public ?ViolationCursor $nextCursor,
	) {
	}

}
