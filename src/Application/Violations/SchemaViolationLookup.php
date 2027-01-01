<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application\Violations;

interface SchemaViolationLookup {

	/**
	 * Leaves out the Schemas the reader may not read.
	 *
	 * @return ListedSchemaViolation[] Schema by Schema
	 */
	public function getSchemaViolations(): array;

}
