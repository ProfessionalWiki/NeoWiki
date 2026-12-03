<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\GraphDatabasePlugins\Neo4j\Persistence;

use DateTimeImmutable;
use Laudis\Neo4j\Types\Date;
use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Domain\Value\MonolingualText;
use ProfessionalWiki\NeoWiki\Domain\Value\MonolingualTextValue;
use ProfessionalWiki\NeoWiki\Domain\Value\RelationValue;
use ProfessionalWiki\NeoWiki\Domain\Value\StringValue;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Persistence\Neo4jValueBuilderRegistry;
use ProfessionalWiki\NeoWiki\Tests\Data\TestRelation;

/**
 * @covers \ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Persistence\Neo4jValueBuilderRegistry
 */
class Neo4jValueBuilderRegistryTest extends TestCase {

	public function testBuildNeo4jValueForOneString(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertEquals(
			[ 'foo' ],
			$registry->buildNeo4jValue( 'url', new StringValue( 'foo' ) )
		);
	}

	public function testBuildNeo4jValueForMultipleStrings(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertEquals(
			[ 'foo', 'bar' ],
			$registry->buildNeo4jValue( 'url', new StringValue( 'foo', 'bar' ) )
		);
	}

	public function testUnregisteredTypeReturnsNull(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertNull(
			$registry->buildNeo4jValue( 'relation', new RelationValue( TestRelation::build() ) )
		);
	}

	public function testHasBuilderForRegisteredType(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertTrue( $registry->hasBuilder( 'text' ) );
		$this->assertTrue( $registry->hasBuilder( 'url' ) );
		$this->assertTrue( $registry->hasBuilder( 'number' ) );
		$this->assertTrue( $registry->hasBuilder( 'dateTime' ) );
		$this->assertTrue( $registry->hasBuilder( 'date' ) );
		$this->assertTrue( $registry->hasBuilder( 'monolingualText' ) );
	}

	public function testHasBuilderReturnsFalseForUnregisteredType(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertFalse( $registry->hasBuilder( 'relation' ) );
		$this->assertFalse( $registry->hasBuilder( 'nonexistent' ) );
	}

	public function testCustomBuilderCanBeRegistered(): void {
		$registry = new Neo4jValueBuilderRegistry();
		$registry->registerBuilder( 'custom', static fn( $value ) => 'custom-' . $value->toScalars()[0] );

		$this->assertSame(
			'custom-hello',
			$registry->buildNeo4jValue( 'custom', new StringValue( 'hello' ) )
		);
	}

	public function testTextBuilderConvertsToScalars(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertEquals(
			[ 'hello' ],
			$registry->buildNeo4jValue( 'text', new StringValue( 'hello' ) )
		);
	}

	public function testMonolingualTextBuilderJoinsEachTextWithItsLanguage(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertSame(
			[ 'Zinema@eu', 'Cine@es' ],
			$registry->buildNeo4jValue(
				'monolingualText',
				new MonolingualTextValue(
					new MonolingualText( 'Zinema', 'eu' ),
					new MonolingualText( 'Cine', 'es' ),
				)
			)
		);
	}

	// The tag goes on the end whatever the text holds, which is why a reader splits on the last `@`.
	public function testMonolingualTextBuilderTagsATextThatItselfHoldsAnAtSign(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertSame(
			[ 'a@b@eu' ],
			$registry->buildNeo4jValue( 'monolingualText', new MonolingualTextValue( new MonolingualText( 'a@b', 'eu' ) ) )
		);
	}

	public function testMonolingualTextBuilderGivenAnotherValueTypeBuildsNothing(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertSame( [], $registry->buildNeo4jValue( 'monolingualText', new StringValue( 'Zinema' ) ) );
	}

	public function testDateTimeBuilderConvertsStringsToDateTimeObjects(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertEquals(
			[
				new DateTimeImmutable( '2024-01-01T12:00:00Z' ),
				new DateTimeImmutable( '2025-06-15T08:30:00+02:00' ),
			],
			$registry->buildNeo4jValue(
				'dateTime',
				new StringValue( '2024-01-01T12:00:00Z', '2025-06-15T08:30:00+02:00' )
			)
		);
	}

	public function testDateBuilderConvertsStringsToDateObjects(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertEquals(
			[
				new Date( 19723 ), // 2024-01-01
				new Date( 20254 ), // 2025-06-15
				new Date( -165 ), // 1969-07-20
			],
			$registry->buildNeo4jValue(
				'date',
				new StringValue( '2024-01-01', '2025-06-15', '1969-07-20' )
			)
		);
	}

	public function testDateBuilderUsesTheEarliestDayOfYearAndMonthPrecisionDates(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertEquals(
			[
				new Date( 5113 ), // 1984-01-01
				new Date( 5265 ), // 1984-06-01
				new Date( 5279 ), // 1984-06-15
			],
			$registry->buildNeo4jValue( 'date', new StringValue( '1984', '1984-06', '1984-06-15' ) )
		);
	}

	public function testDateValuesWriteTheLatestDayOfEachDateUnderLatest(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertEquals(
			[ '_latest' => [
				new Date( 5478 ), // 1984-12-31
				new Date( 5294 ), // 1984-06-30
				new Date( 5279 ), // 1984-06-15
			] ],
			$registry->buildSuffixedValues( 'date', new StringValue( '1984', '1984-06', '1984-06-15' ) )
		);
	}

	public function testLatestDatesDropTheSameValuesAsTheDateBuilder(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertEquals(
			[ '_latest' => [ new Date( 5478 ), new Date( 5294 ) ] ],
			$registry->buildSuffixedValues( 'date', new StringValue( '1984', 'not a date', '1984-06' ) )
		);
	}

	public function testOtherCorePropertyTypesWriteNoSuffixedValues(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertSame( [], $registry->buildSuffixedValues( 'text', new StringValue( 'hello' ) ) );
	}

	public function testSuffixedBuildersOfAPropertyTypeAreKeyedBySuffix(): void {
		$registry = new Neo4jValueBuilderRegistry();
		$registry->registerSuffixedBuilder( 'shape', '_sides', static fn( $value ): array => [ 4 ] );
		$registry->registerSuffixedBuilder( 'color', '_hex', static fn( $value ): array => [ '#00ff00' ] );
		$registry->registerSuffixedBuilder( 'color', '_name', static fn( $value ): array => [ 'green' ] );
		$registry->registerSuffixedBuilder( 'size', '_inches', static fn( $value ): array => [ 12 ] );

		$this->assertSame(
			[ '_hex' => [ '#00ff00' ], '_name' => [ 'green' ] ],
			$registry->buildSuffixedValues( 'color', new StringValue( 'green' ) )
		);
	}

	public function testEdtfEarliestDaysHoldTheEarliestDayOfEachValueWithBothEnds(): void {
		$this->assertEquals(
			[
				new Date( -43829 ), // 1850-01-01
				new Date( 5265 ), // 1984-06-01
			],
			Neo4jValueBuilderRegistry::buildEdtfEarliestDays( new StringValue( '1850~', '../1900', '1984-06' ) )
		);
	}

	public function testEdtfLatestDaysHoldTheLatestDayOfEachValueWithBothEnds(): void {
		$this->assertEquals(
			[
				new Date( -43465 ), // 1850-12-31
				new Date( 5294 ), // 1984-06-30
			],
			Neo4jValueBuilderRegistry::buildEdtfLatestDays( new StringValue( '1850~', '../1900', '1984-06' ) )
		);
	}

	public function testDateBuilderDropsValuesThatAreNotIsoDates(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertEquals(
			[
				new Date( 19723 ), // 2024-01-01
				new Date( 20578 ), // 2026-05-05
			],
			$registry->buildNeo4jValue(
				'date',
				new StringValue(
					'2024-01-01',
					'Ignored bad value',
					'2024-01-01T12:00:00Z', // Time and timezone not allowed
					'2024-02-30', // Calendar overflow
					'2026-05-05',
				)
			)
		);
	}

	public function testDateTimeBuilderDropsValuesThatAreNotStrictIsoDateTimes(): void {
		$registry = Neo4jValueBuilderRegistry::withCoreBuilders();

		$this->assertEquals(
			[
				new DateTimeImmutable( '2024-01-01T12:00:00Z' ),
				new DateTimeImmutable( '2026-05-05T05:05:05+02:00' ),
			],
			$registry->buildNeo4jValue(
				'dateTime',
				new StringValue(
					'2024-01-01T12:00:00Z',
					'Ignored bad value',
					'2024-01-01T12:00:00',
					'2024-02-30T00:00:00Z',
					'2026-05-05T05:05:05+02:00',
				)
			)
		);
	}

}
