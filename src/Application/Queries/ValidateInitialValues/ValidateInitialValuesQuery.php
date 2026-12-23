<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application\Queries\ValidateInitialValues;

use InvalidArgumentException;
use ProfessionalWiki\NeoWiki\Application\StatementListBuilder;
use ProfessionalWiki\NeoWiki\Application\Validation\SubjectValidator;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinition;
use ProfessionalWiki\NeoWiki\Domain\Schema\Schema;
use ProfessionalWiki\NeoWiki\Domain\Subject\StatementList;
use ProfessionalWiki\NeoWiki\Domain\Validation\Violation;

readonly class ValidateInitialValuesQuery {

	public function __construct(
		private SubjectValidator $subjectValidator,
		private StatementListBuilder $statementListBuilder,
	) {
	}

	/**
	 * @return Violation[]
	 *
	 * @throws InvalidArgumentException when an initial value does not fit its Property Type.
	 */
	public function validate( Schema $schema ): array {
		$initialStatements = $this->initialStatements( $schema );

		return array_values( array_filter(
			$this->subjectValidator->validate( $initialStatements, $schema ),
			// The validator also reports the required properties that have no value, which a Schema may leave so.
			static fn ( Violation $violation ): bool => $violation->propertyName !== null
				&& $initialStatements->getStatement( $violation->propertyName ) !== null
		) );
	}

	private function initialStatements( Schema $schema ): StatementList {
		return $this->statementListBuilder->build( array_map(
			static fn ( PropertyDefinition $property ): array => [
				'propertyType' => $property->getPropertyType(),
				'value' => $property->getDefault(),
			],
			$schema->getAllProperties()
				->filter( static fn ( PropertyDefinition $property ): bool => $property->hasDefault() )
				->asMap()
		) );
	}

}
