<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Application\Queries\ValidateInitialValues;

use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Application\Queries\ValidateInitialValues\ValidateInitialValuesQuery;
use ProfessionalWiki\NeoWiki\Application\StatementListBuilder;
use ProfessionalWiki\NeoWiki\Application\Validation\SubjectValidator;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\Validation\Violation;
use ProfessionalWiki\NeoWiki\Infrastructure\ProductionIdGenerator;
use ProfessionalWiki\NeoWiki\Persistence\MediaWiki\SchemaPersistenceDeserializer;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSources;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubjectIds;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\InMemorySubjectLookup;

/**
 * @covers \ProfessionalWiki\NeoWiki\Application\Queries\ValidateInitialValues\ValidateInitialValuesQuery
 */
class ValidateInitialValuesQueryTest extends TestCase {

	public function testReportsAnInitialValueThatBreaksAConstraint(): void {
		$violations = $this->validate( [
			'Height' => [ 'type' => 'number', 'maximum' => 5, 'default' => 3 ],
			'Weight' => [ 'type' => 'number', 'maximum' => 5, 'default' => 9 ],
			'Width' => [ 'type' => 'number', 'maximum' => 5, 'default' => 4 ],
			'Depth' => [ 'type' => 'number', 'maximum' => 5 ],
		] );

		$this->assertCount( 1, $violations );
		$this->assertSame( 'Weight', $violations[0]->propertyName?->text );
		$this->assertSame( 'max-value', $violations[0]->code );
	}

	public function testDoesNotReportARequiredPropertyWithoutAnInitialValue(): void {
		$this->assertSame( [], $this->validate( [
			'Name' => [ 'type' => 'text', 'required' => true ],
		] ) );
	}

	public function testDoesNotReportARequiredPropertyWithAnEmptyInitialValue(): void {
		$this->assertSame( [], $this->validate( [
			'Name' => [ 'type' => 'text', 'required' => true, 'default' => [] ],
		] ) );
	}

	/**
	 * @param array<string, array<string, mixed>> $propertyDefinitions
	 *
	 * @return Violation[]
	 */
	private function validate( array $propertyDefinitions ): array {
		$propertyTypes = TestSources::newPropertyTypeRegistry();

		$query = new ValidateInitialValuesQuery(
			subjectValidator: new SubjectValidator(
				propertyTypeLookup: $propertyTypes,
				subjectLookup: new InMemorySubjectLookup(),
				sourceRegistry: TestSources::newRegistry(),
			),
			statementListBuilder: new StatementListBuilder(
				$propertyTypes,
				new ProductionIdGenerator(),
				TestSubjectIds::newParser(),
			),
		);

		return $query->validate(
			( new SchemaPersistenceDeserializer( $propertyTypes ) )->deserialize(
				new SchemaName( 'Artwork' ),
				(string)json_encode( [ 'propertyDefinitions' => $propertyDefinitions ] )
			)
		);
	}

}
