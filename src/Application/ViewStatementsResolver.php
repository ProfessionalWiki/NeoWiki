<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application;

use Closure;
use InvalidArgumentException;
use ProfessionalWiki\NeoWiki\Domain\Layout\DisplayRule;
use ProfessionalWiki\NeoWiki\Domain\Layout\Layout;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\PropertyTypeLookup;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinition;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyName;
use ProfessionalWiki\NeoWiki\Domain\Schema\Schema;
use ProfessionalWiki\NeoWiki\Domain\Statement;
use ProfessionalWiki\NeoWiki\Domain\Subject\Subject;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectId;
use ProfessionalWiki\NeoWiki\Domain\Value\RelationValue;

/**
 * The Statements a View shows, as the browser's Views pick them: those the Display Rules of its Layout name, in their
 * order, or without rules every Statement with a value, in Schema order, but for relations to Dependent Subjects that
 * reads name after their Host Subject.
 */
class ViewStatementsResolver {

	/**
	 * @param Closure(SubjectId): bool $isNamedAfterHostSubject
	 */
	public function __construct(
		private readonly PropertyTypeLookup $propertyTypeLookup,
		private readonly Closure $isNamedAfterHostSubject,
	) {
	}

	/**
	 * @return ViewStatement[]
	 */
	public function resolve( Schema $schema, Subject $subject, ?Layout $layout ): array {
		$rules = $layout !== null && $layout->getSchema()->getText() === $subject->getSchemaName()->getText() ?
			iterator_to_array( $layout->getDisplayRules(), false ) :
			[];

		return $rules === [] ? $this->allWithAValue( $schema, $subject ) : $this->byDisplayRules( $schema, $subject, $rules );
	}

	/**
	 * @return ViewStatement[]
	 */
	private function allWithAValue( Schema $schema, Subject $subject ): array {
		$shown = [];

		foreach ( $schema->getAllProperties()->asMap() as $name => $property ) {
			$statement = $this->statementWithAValue( $subject, new PropertyName( (string)$name ) );

			if ( $statement !== null && !$this->pointsAtDependentSubjects( $statement ) ) {
				$shown[] = new ViewStatement( $property, $statement );
			}
		}

		return $shown;
	}

	/**
	 * @param DisplayRule[] $rules
	 * @return ViewStatement[]
	 */
	private function byDisplayRules( Schema $schema, Subject $subject, array $rules ): array {
		$shown = [];

		foreach ( $rules as $rule ) {
			$statement = $this->statementWithAValue( $subject, $rule->getProperty() );

			if ( $statement !== null && $schema->hasProperty( $rule->getProperty() ) ) {
				$shown[] = new ViewStatement( $this->withDisplayAttributes( $schema->getProperty( $rule->getProperty() ), $rule ), $statement );
			}
		}

		return $shown;
	}

	private function statementWithAValue( Subject $subject, PropertyName $propertyName ): ?Statement {
		$statement = $subject->getStatements()->getStatement( $propertyName );

		return $statement === null || $statement->getValue()->isEmpty() ? null : $statement;
	}

	private function pointsAtDependentSubjects( Statement $statement ): bool {
		$value = $statement->getValue();

		if ( !$value instanceof RelationValue ) {
			return false;
		}

		foreach ( $value->relations as $relation ) {
			if ( ( $this->isNamedAfterHostSubject )( $relation->targetId ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * A rule may set only what the Property Type declares a Display Attribute, and only to a value it can use: the
	 * Schema's attributes stand otherwise.
	 */
	private function withDisplayAttributes( PropertyDefinition $property, DisplayRule $rule ): PropertyDefinition {
		$displayAttributeNames = $this->propertyTypeLookup->getType( $property->getPropertyType() )?->getDisplayAttributeNames() ?? [];
		$overrides = array_intersect_key( $rule->getDisplayAttributes(), array_flip( $displayAttributeNames ) );

		if ( $overrides === [] ) {
			return $property;
		}

		try {
			return PropertyDefinition::fromJson( array_merge( $property->toJson(), $overrides ), $this->propertyTypeLookup );
		} catch ( InvalidArgumentException ) {
			return $property;
		}
	}

}
