<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application\Validation;

use ProfessionalWiki\NeoWiki\Application\SubjectLookup;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\PropertyTypeLookup;
use ProfessionalWiki\NeoWiki\Domain\Relation\Relation;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\RelationProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinition;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyName;
use ProfessionalWiki\NeoWiki\Domain\Schema\Schema;
use ProfessionalWiki\NeoWiki\Domain\Source\SourceRegistry;
use ProfessionalWiki\NeoWiki\Domain\Statement;
use ProfessionalWiki\NeoWiki\Domain\Subject\StatementList;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectId;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectIdList;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectMap;
use ProfessionalWiki\NeoWiki\Domain\Validation\Severity;
use ProfessionalWiki\NeoWiki\Domain\Validation\Violation;
use ProfessionalWiki\NeoWiki\Domain\Value\RelationValue;

readonly class SubjectValidator {

	public function __construct(
		private PropertyTypeLookup $propertyTypeLookup,
		private SubjectLookup $subjectLookup,
		private SourceRegistry $sourceRegistry,
	) {
	}

	/**
	 * @param SubjectMap $writtenAlongside Subjects stored by the same write, as it leaves them. They count as existing
	 *   relation targets.
	 *
	 * @return Violation[]
	 */
	public function validate( StatementList $statements, Schema $schema, SubjectMap $writtenAlongside = new SubjectMap() ): array {
		return array_merge(
			$this->validateStatements( $statements, $schema, $writtenAlongside ),
			$this->validateRequiredProperties( $statements, $schema )
		);
	}

	/**
	 * Leaves out what the Schema requires and the Statements lack.
	 *
	 * @param SubjectMap $writtenAlongside As in {@see validate()}.
	 *
	 * @return Violation[]
	 */
	public function validateStatements(
		StatementList $statements,
		Schema $schema,
		SubjectMap $writtenAlongside = new SubjectMap()
	): array {
		$violations = $this->validateRelationTargetSources( $statements );

		// Resolved in one lookup ahead of the per-Statement pass: resolving each target where it is
		// checked costs a round trip apiece, paid serially. Ids absent from the map resolved to no
		// Subject this caller may read. Where the Schema has drifted this reaches targets the pass
		// below never checks: they cannot produce a violation, but they are not free either - a
		// target on a page no other target shares costs that page's revision load and slot
		// deserialization.
		$relationTargets = $this->relationTargets( $statements->getReferencedSubjects(), $writtenAlongside );

		foreach ( $statements->asArray() as $statement ) {
			if ( $schema->hasProperty( $statement->getPropertyName() ) ) {
				$violations = array_merge(
					$violations,
					$this->validateStatement(
						$statement,
						$schema->getProperty( $statement->getPropertyName() ),
						$relationTargets
					)
				);
			}
		}

		return $violations;
	}

	private function relationTargets( SubjectIdList $targetIds, SubjectMap $writtenAlongside ): SubjectMap {
		$storedTargetIds = array_filter(
			$targetIds->asArray(),
			static fn ( SubjectId $targetId ): bool => !$writtenAlongside->hasSubject( $targetId )
		);

		return $this->subjectLookup->getSubjects( new SubjectIdList( $storedTargetIds ) )
			->union( $writtenAlongside->onlyWithIds( $targetIds ) );
	}

	/**
	 * Every relation target naming a Source this wiki has no way to reach, wherever it sits.
	 *
	 * Unlike every other check here this one is not Schema-scoped: it needs no PropertyDefinition, and
	 * what it reports is not data failing a Schema rule but a reference nothing can resolve. Scoping it
	 * would mean a Statement the Schema no longer declares, or a Subject whose Schema cannot be loaded
	 * at all, could be written with a target that is unreadable from the moment it lands — the one
	 * outcome the guard exists to prevent (ADR 23). Callers that cannot resolve a Schema run this on
	 * its own.
	 *
	 * @return Violation[]
	 */
	public function validateRelationTargetSources( StatementList $statements ): array {
		$violations = [];

		foreach ( $statements->asArray() as $statement ) {
			$value = $statement->getValue();

			if ( !$value instanceof RelationValue ) {
				continue;
			}

			foreach ( $value->relations as $index => $relation ) {
				if ( !$this->sourceRegistry->canResolve( $relation->targetId ) ) {
					$violations[] = new Violation(
						propertyName: $statement->getPropertyName(),
						code: Violation::UNRESOLVABLE_RELATION_TARGET_SOURCE,
						args: [ $relation->targetId->text ],
						valuePartIndex: (int)$index,
						severity: Severity::Error,
					);
				}
			}
		}

		return $violations;
	}

	/**
	 * @return Violation[]
	 */
	private function validateStatement(
		Statement $statement,
		PropertyDefinition $definition,
		SubjectMap $relationTargets
	): array {
		$propertyName = $statement->getPropertyName();

		// Writer's-schema drift (ADR 11 / ADR 12): the Schema property's type
		// has changed since this Statement was written. Surface as a violation
		// and skip per-type validation, which would no-op against a wrong-typed
		// PropertyDefinition anyway.
		if ( $statement->getPropertyType() !== $definition->getPropertyType() ) {
			return [ new Violation(
				propertyName: $propertyName,
				code: 'type-mismatch',
				args: [ $statement->getPropertyType(), $definition->getPropertyType() ],
				severity: Severity::Error,
			) ];
		}

		// The extension owning the type is disabled or failed to load, so the Value
		// cannot be interpreted, let alone validated. It is preserved verbatim, and
		// the degraded state is reported without blocking the write (ADR 12 / ADR 21).
		// Covers both a Statement written before the type went away and a new one.
		$propertyType = $this->propertyTypeLookup->getType( $statement->getPropertyType() );
		if ( $propertyType === null ) {
			return [ $this->newUnregisteredTypeViolation( $propertyName, $statement->getPropertyType() ) ];
		}

		$violations = [];

		foreach ( $propertyType->validate( $statement->getValue(), $definition ) as $rawViolation ) {
			$violations[] = $rawViolation->withPropertyName( $propertyName );
		}

		return array_merge( $violations, $this->validateRelationTargets( $statement, $definition, $relationTargets ) );
	}

	/**
	 * Server-side relation-target checks. Schema-scoped by necessity: both need the writer's-schema
	 * RelationProperty (for its target Schemas) and a Subject lookup, neither of which
	 * PropertyType::validate() has access to. This runs after the per-type dispatch, so the
	 * Statement's type still matches the Schema's relation property here; a type-mismatched
	 * Statement returned earlier and is not treated as a relation.
	 *
	 * A missing target is a non-blocking `relation-target-not-found` warning (red-link philosophy: the
	 * target may be minted later, e.g. during import); a resolvable target whose own Schema is none of
	 * the target Schemas is a blocking `relation-target-schema-mismatch` error. A target whose
	 * Source this wiki cannot reach is left to {@see validateRelationTargetSources()}.
	 *
	 * The Schema compared is the target's own writer's-schema, read from its revision slot rather
	 * than from a graph node property. Reaching that slot resolves the target id through the
	 * subject -> page index, which a read replica may not carry yet for a target minted moments
	 * earlier elsewhere, so such a target reports as not found. That is the same degradation the
	 * read path has, and the reason not-found is non-blocking.
	 *
	 * Not-found also covers a target the caller may not read: the injected lookup withholds those,
	 * so nothing about a restricted Subject reaches the caller through the pair of codes (#1266).
	 *
	 * @return Violation[]
	 */
	private function validateRelationTargets(
		Statement $statement,
		PropertyDefinition $definition,
		SubjectMap $relationTargets
	): array {
		$value = $statement->getValue();

		if ( !$definition instanceof RelationProperty || !$value instanceof RelationValue ) {
			return [];
		}

		$violations = [];

		foreach ( $value->relations as $index => $relation ) {
			$violation = $this->validateRelationTarget(
				$relation,
				$statement->getPropertyName(),
				$definition,
				(int)$index,
				$relationTargets
			);

			if ( $violation !== null ) {
				$violations[] = $violation;
			}
		}

		return $violations;
	}

	/**
	 * The target's position in the multi-value RelationValue is carried as valuePartIndex so
	 * ViolationDiff can tell a newly-added bad target apart from a pre-existing same-code
	 * violation on the same property, exactly as SelectType/UrlType do for their parts.
	 */
	private function validateRelationTarget(
		Relation $relation,
		PropertyName $propertyName,
		RelationProperty $definition,
		int $valuePartIndex,
		SubjectMap $relationTargets
	): ?Violation {
		// Already reported by validateRelationTargetSources(), which runs over every Statement. The
		// checks below would only add noise about a target nothing can fetch.
		if ( !$this->sourceRegistry->canResolve( $relation->targetId ) ) {
			return null;
		}

		$target = $relationTargets->getSubject( $relation->targetId );

		if ( $target === null ) {
			return new Violation(
				propertyName: $propertyName,
				code: 'relation-target-not-found',
				args: [ $relation->targetId->text ],
				valuePartIndex: $valuePartIndex,
				severity: Severity::Warning,
			);
		}

		if ( !$definition->hasTargetSchema( $target->getSchemaReference() ) ) {
			return new Violation(
				propertyName: $propertyName,
				code: 'relation-target-schema-mismatch',
				args: [ $target->getSchemaReference()->getText() ],
				valuePartIndex: $valuePartIndex,
				severity: Severity::Error,
			);
		}

		return null;
	}

	/**
	 * Catch required-but-missing: the Schema declares the property as required, but no
	 * Statement for it is present on the Subject. This also covers the "empty Value
	 * dropped by StatementListBuilder" case, since dropped statements look the same as
	 * absent statements from the validator's perspective.
	 *
	 * @return Violation[]
	 */
	private function validateRequiredProperties( StatementList $statements, Schema $schema ): array {
		$violations = [];

		foreach ( $schema->getAllProperties()->asMap() as $name => $definition ) {
			$propertyName = new PropertyName( $name );

			if ( !$definition->isRequired() || $statements->getStatement( $propertyName ) !== null ) {
				continue;
			}

			// A required property of an unregistered type cannot be satisfied: the
			// extension that owned the type provided the only editor for its values.
			// A blocking `required` here would make the Subject uncreatable until the
			// extension returns. Report the degraded type instead.
			$violations[] = $this->propertyTypeLookup->getType( $definition->getPropertyType() ) === null
				? $this->newUnregisteredTypeViolation( $propertyName, $definition->getPropertyType() )
				: new Violation( propertyName: $propertyName, code: 'required', severity: $definition->severityOf( 'required' ) );
		}

		return $violations;
	}

	private function newUnregisteredTypeViolation( PropertyName $propertyName, string $propertyType ): Violation {
		return new Violation(
			propertyName: $propertyName,
			code: 'unregistered-type',
			args: [ $propertyType ],
			severity: Severity::Warning,
		);
	}

}
