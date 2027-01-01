<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application\Violations;

use ProfessionalWiki\NeoWiki\Domain\Validation\SchemaViolation;

readonly class ListedSchemaViolation {

	/**
	 * @param array<string, string> $schemaLabels By language
	 */
	public function __construct(
		public string $schemaName,
		public array $schemaLabels,
		public SchemaViolation $violation,
	) {
	}

}
