<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application\Violations;

use ProfessionalWiki\NeoWiki\Application\SubjectSummaries\SubjectSummary;
use ProfessionalWiki\NeoWiki\Domain\Validation\Severity;

/**
 * A Violation of a Subject as the reader may see it.
 */
readonly class ListedViolation {

	/**
	 * @param ?string $propertyName Null for a Violation of the Subject as a whole
	 * @param array<string, string> $propertyLabels By language
	 */
	public function __construct(
		public SubjectSummary $subject,
		public ?string $propertyName,
		public array $propertyLabels,
		public string $code,
		public Severity $severity,
		public array $args,
	) {
	}

	public function withSubject( SubjectSummary $subject ): self {
		return new self( $subject, $this->propertyName, $this->propertyLabels, $this->code, $this->severity, $this->args );
	}

}
