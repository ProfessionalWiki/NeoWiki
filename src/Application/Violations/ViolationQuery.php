<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application\Violations;

use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\Validation\Severity;

readonly class ViolationQuery {

	/**
	 * @param ?SchemaName $schemaName Only the Violations of Subjects of this Schema; null for every Schema
	 * @param ?Severity $severity Only the Violations of this severity; null for both
	 * @param string $search Only the Violations of Subjects whose name or page title contains it, or whose id starts
	 *   with it; empty for every Subject
	 */
	public function __construct(
		public ?SchemaName $schemaName,
		public ?Severity $severity,
		public string $search,
		public ?ViolationCursor $after,
		public int $limit,
	) {
	}

}
