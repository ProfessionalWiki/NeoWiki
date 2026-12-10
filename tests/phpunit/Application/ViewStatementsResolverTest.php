<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Application;

use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Application\ViewStatement;
use ProfessionalWiki\NeoWiki\Application\ViewStatementsResolver;
use ProfessionalWiki\NeoWiki\Domain\Layout\DisplayRule;
use ProfessionalWiki\NeoWiki\Domain\Layout\DisplayRules;
use ProfessionalWiki\NeoWiki\Domain\Layout\Layout;
use ProfessionalWiki\NeoWiki\Domain\Layout\LayoutName;
use ProfessionalWiki\NeoWiki\Domain\Relation\Relation;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\NumberProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinitions;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyName;
use ProfessionalWiki\NeoWiki\Domain\Schema\Schema;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\Statement;
use ProfessionalWiki\NeoWiki\Domain\Subject\StatementList;
use ProfessionalWiki\NeoWiki\Domain\Subject\Subject;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectId;
use ProfessionalWiki\NeoWiki\Domain\Value\NumberValue;
use ProfessionalWiki\NeoWiki\Domain\Value\StringValue;
use ProfessionalWiki\NeoWiki\Tests\Data\TestProperty;
use ProfessionalWiki\NeoWiki\Tests\Data\TestRelation;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSchema;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSources;
use ProfessionalWiki\NeoWiki\Tests\Data\TestStatement;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubject;
use ProfessionalWiki\NeoWiki\Tests\Data\ViewStatementVectors;

/**
 * @covers \ProfessionalWiki\NeoWiki\Application\ViewStatementsResolver
 */
class ViewStatementsResolverTest extends TestCase {

	private const string DEPENDENT_SUBJECT_ID = 's1dependent1111';

	/**
	 * @dataProvider vectorProvider
	 */
	public function testShowsThePropertiesOfTheSharedVector( array $vector ): void {
		$subject = TestSubject::build(
			schemaName: new SchemaName( 'Company' ),
			statements: new StatementList( array_map( $this->vectorStatement( ... ), $vector['statements'] ) )
		);
		$layout = $vector['layout'] === null ? null : $this->layout(
			$vector['layout']['forTheSubjectsSchema'] ? 'Company' : 'Person',
			array_fill_keys( $vector['layout']['displayRules'], [] )
		);
		$resolver = new ViewStatementsResolver(
			TestSources::newPropertyTypeRegistry(),
			static fn ( SubjectId $id ): bool => in_array( $id->text, ViewStatementVectors::namedAfterHostSubject(), true )
		);

		$this->assertSame( $vector['shown'], $this->propertyNames( $resolver->resolve( $this->vectorSchema(), $subject, $layout ) ) );
	}

	public static function vectorProvider(): iterable {
		foreach ( ViewStatementVectors::cases() as $vector ) {
			yield $vector['case'] => [ $vector ];
		}
	}

	public function testShowsEveryStatementWithAValueInSchemaOrderWithoutDisplayRules(): void {
		$shown = $this->resolve( $this->company(), null );

		$this->assertSame( [ 'Name', 'Founded', 'Revenue' ], $this->propertyNames( $shown ) );
	}

	public function testShowsTheStatementsTheDisplayRulesNameInTheirOrder(): void {
		$shown = $this->resolve( $this->company(), $this->layout( 'Company', [ 'Revenue' => [], 'Name' => [] ] ) );

		$this->assertSame( [ 'Revenue', 'Name' ], $this->propertyNames( $shown ) );
	}

	public function testLeavesOutARuleForAPropertyTheSchemaNoLongerHas(): void {
		$subject = $this->companyWith( TestStatement::build( 'Gone', 'still stored' ) );

		$shown = $this->resolve( $subject, $this->layout( 'Company', [ 'Gone' => [], 'Name' => [] ] ) );

		$this->assertSame( [ 'Name' ], $this->propertyNames( $shown ) );
	}

	public function testLeavesOutARuleForAPropertyTheSubjectHasNoValueFor(): void {
		$shown = $this->resolve( $this->company(), $this->layout( 'Company', [ 'Motto' => [], 'Founded' => [], 'Staff' => [] ] ) );

		$this->assertSame( [ 'Founded' ], $this->propertyNames( $shown ) );
	}

	public function testIgnoresTheDisplayRulesOfALayoutForAnotherSchema(): void {
		$shown = $this->resolve( $this->company(), $this->layout( 'Person', [ 'Revenue' => [] ] ) );

		$this->assertSame( [ 'Name', 'Founded', 'Revenue' ], $this->propertyNames( $shown ) );
	}

	public function testLeavesOutRelationsToDependentSubjectsWithoutDisplayRules(): void {
		$subject = $this->companyWith(
			TestStatement::buildRelation( 'Offices', [ TestRelation::build( targetId: self::DEPENDENT_SUBJECT_ID ) ] ),
		);

		$this->assertSame( [ 'Name' ], $this->propertyNames( $this->resolve( $subject, null ) ) );
	}

	public function testShowsRelationsToOtherSubjectsWithoutDisplayRules(): void {
		$subject = $this->companyWith(
			TestStatement::buildRelation( 'Offices', [ TestRelation::build( targetId: 's1ordinary11111' ) ] ),
		);

		$this->assertSame( [ 'Name', 'Offices' ], $this->propertyNames( $this->resolve( $subject, null ) ) );
	}

	public function testShowsRelationsToDependentSubjectsADisplayRuleNames(): void {
		$subject = $this->companyWith(
			TestStatement::buildRelation( 'Offices', [ TestRelation::build( targetId: self::DEPENDENT_SUBJECT_ID ) ] ),
		);

		$this->assertSame( [ 'Offices' ], $this->propertyNames( $this->resolve( $subject, $this->layout( 'Company', [ 'Offices' => [] ] ) ) ) );
	}

	public function testReadsAPropertyWithTheDisplayAttributesItsRuleSets(): void {
		$shown = $this->resolve( $this->company(), $this->layout( 'Company', [ 'Revenue' => [ 'precision' => 0 ] ] ) );

		$this->assertSame( 0, $this->revenueProperty( $shown )->getPrecision() );
	}

	public function testIgnoresARuleSettingAnAttributeThatIsNoDisplayAttribute(): void {
		$shown = $this->resolve( $this->company(), $this->layout( 'Company', [ 'Revenue' => [ 'minimum' => 5000 ] ] ) );

		$this->assertNull( $this->revenueProperty( $shown )->getMinimum() );
	}

	public function testIgnoresADisplayAttributeValueThePropertyTypeCannotUse(): void {
		$shown = $this->resolve( $this->company(), $this->layout( 'Company', [ 'Revenue' => [ 'precision' => 'many' ] ] ) );

		$this->assertSame( 2, $this->revenueProperty( $shown )->getPrecision() );
	}

	/**
	 * @return ViewStatement[]
	 */
	private function resolve( Subject $subject, ?Layout $layout ): array {
		$resolver = new ViewStatementsResolver(
			TestSources::newPropertyTypeRegistry(),
			static fn ( SubjectId $id ): bool => $id->text === self::DEPENDENT_SUBJECT_ID
		);

		return $resolver->resolve( $this->companySchema(), $subject, $layout );
	}

	private function vectorSchema(): Schema {
		$properties = [];

		foreach ( ViewStatementVectors::properties() as $property ) {
			$properties[$property['name']] = match ( $property['type'] ) {
				'number' => TestProperty::buildNumber(),
				'relation' => TestProperty::buildRelation( multiple: true ),
				default => TestProperty::buildText(),
			};
		}

		return TestSchema::build( name: 'Company', properties: new PropertyDefinitions( $properties ) );
	}

	/**
	 * @param array{property: string, type: string, value: mixed} $statement
	 */
	private function vectorStatement( array $statement ): Statement {
		return match ( $statement['type'] ) {
			'number' => TestStatement::build( $statement['property'], new NumberValue( $statement['value'] ), 'number' ),
			'relation' => TestStatement::buildRelation(
				$statement['property'],
				array_map( static fn ( string $id ): Relation => TestRelation::build( targetId: $id ), $statement['value'] )
			),
			default => TestStatement::build( $statement['property'], new StringValue( ...$statement['value'] ) ),
		};
	}

	private function companySchema(): Schema {
		return TestSchema::build(
			name: 'Company',
			properties: new PropertyDefinitions( [
				'Name' => TestProperty::buildText(),
				'Motto' => TestProperty::buildText(),
				'Founded' => TestProperty::buildNumber(),
				'Revenue' => TestProperty::buildNumber( precision: 2 ),
				'Offices' => TestProperty::buildRelation( multiple: true ),
			] )
		);
	}

	private function company(): Subject {
		return $this->companyWith(
			TestStatement::build( 'Revenue', new NumberValue( 1000.5 ), 'number' ),
			TestStatement::build( 'Founded', new NumberValue( 1999 ), 'number' ),
			TestStatement::build( 'Motto', new StringValue(), 'text' ),
		);
	}

	private function companyWith( Statement ...$statements ): Subject {
		return TestSubject::build(
			schemaName: new SchemaName( 'Company' ),
			statements: new StatementList( [ TestStatement::build( 'Name', 'ACME' ), ...$statements ] )
		);
	}

	/**
	 * @param array<string, array<string, mixed>> $rules Display Attributes by property name.
	 */
	private function layout( string $schemaName, array $rules ): Layout {
		return new Layout(
			new LayoutName( 'Card' ),
			new SchemaName( $schemaName ),
			'lua',
			'',
			new DisplayRules( array_map(
				static fn ( string $property, array $attributes ): DisplayRule => new DisplayRule( new PropertyName( $property ), $attributes ),
				array_keys( $rules ),
				$rules
			) ),
			[]
		);
	}

	/**
	 * @param ViewStatement[] $shown
	 * @return string[]
	 */
	private function propertyNames( array $shown ): array {
		return array_map( static fn ( ViewStatement $statement ): string => $statement->statement->getPropertyName()->text, $shown );
	}

	/**
	 * @param ViewStatement[] $shown
	 */
	private function revenueProperty( array $shown ): NumberProperty {
		foreach ( $shown as $statement ) {
			if ( $statement->statement->getPropertyName()->text === 'Revenue' ) {
				$this->assertInstanceOf( NumberProperty::class, $statement->property );
				return $statement->property;
			}
		}

		$this->fail( 'Revenue is not shown' );
	}

}
