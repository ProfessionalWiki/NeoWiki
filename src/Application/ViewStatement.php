<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application;

use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinition;
use ProfessionalWiki\NeoWiki\Domain\Statement;

/**
 * A Statement a View shows, with its property as the View reads it: with the Display Attributes of the View's Layout.
 */
readonly class ViewStatement {

	public function __construct(
		public PropertyDefinition $property,
		public Statement $statement,
	) {
	}

}
