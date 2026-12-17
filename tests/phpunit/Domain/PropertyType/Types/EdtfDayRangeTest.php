<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Domain\PropertyType\Types;

use DateTimeImmutable;
use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\EdtfDayRange;

/**
 * @covers \ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\EdtfDayRange
 */
class EdtfDayRangeTest extends TestCase {

	private function assertSpans( string $earliest, string $latest, ?EdtfDayRange $range ): void {
		$this->assertNotNull( $range );
		$this->assertEquals( new DateTimeImmutable( $earliest . 'T00:00:00Z' ), $range->earliest );
		$this->assertEquals( new DateTimeImmutable( $latest . 'T00:00:00Z' ), $range->latest );
	}

	public function testApproximateYearSpansTheWholeYear(): void {
		$this->assertSpans( '1850-01-01', '1850-12-31', EdtfDayRange::tryParse( '1850~' ) );
	}

	public function testUnspecifiedDigitsSpanEveryYearTheyCanStandFor(): void {
		$this->assertSpans( '1560-01-01', '1569-12-31', EdtfDayRange::tryParse( '156X' ) );
	}

	public function testUnspecifiedDigitInsideAYearSpansEveryYearItCanStandFor(): void {
		$this->assertSpans( '1905-01-01', '1995-12-31', EdtfDayRange::tryParse( '19X5' ) );
	}

	public function testIntervalSpansFromItsStartToItsEnd(): void {
		$this->assertSpans( '1960-01-01', '1970-06-30', EdtfDayRange::tryParse( '1960/1970-06' ) );
	}

	public function testSetSpansFromItsEarliestToItsLatestMember(): void {
		$this->assertSpans( '1667-01-01', '1672-12-31', EdtfDayRange::tryParse( '{1667,1670..1672}' ) );
	}

	public function testSeasonSpansItsMonths(): void {
		$this->assertSpans( '2001-03-01', '2001-05-31', EdtfDayRange::tryParse( '2001-21' ) );
	}

	public function testWinterSpansIntoTheNextYear(): void {
		$this->assertSpans( '2001-12-01', '2002-02-28', EdtfDayRange::tryParse( '2001-24' ) );
	}

	public function testDateWithTimeSpansItsDay(): void {
		$this->assertSpans( '1985-04-12', '1985-04-12', EdtfDayRange::tryParse( '1985-04-12T23:20:30Z' ) );
	}

	public function testMonthOfAnUnspecifiedYearSpansThatMonthOfEveryFourDigitYear(): void {
		$this->assertSpans( '0000-12-01', '9999-12-31', EdtfDayRange::tryParse( 'XXXX-12' ) );
	}

	public function testYearOfMoreThanFourDigitsSpansTheWholeYear(): void {
		$this->assertSpans( '-170000002-01-01', '-170000002-12-31', EdtfDayRange::tryParse( 'Y-170000002' ) );
	}

	/**
	 * @dataProvider timezoneProvider
	 */
	public function testBoundsAreTheSameDaysInEveryTimezone( string $timezone ): void {
		$originalTimezone = date_default_timezone_get();
		date_default_timezone_set( $timezone );

		try {
			$range = EdtfDayRange::tryParse( '1900' );
		} finally {
			date_default_timezone_set( $originalTimezone );
		}

		$this->assertSpans( '1900-01-01', '1900-12-31', $range );
	}

	public static function timezoneProvider(): iterable {
		yield 'ahead of UTC' => [ 'Pacific/Kiritimati' ];
		yield 'behind UTC' => [ 'Pacific/Pago_Pago' ];
		yield 'skipping the last moment of 1900' => [ 'Europe/Madrid' ];
	}

	/**
	 * @dataProvider valueWithoutDaysProvider
	 */
	public function testValueWithoutDaysToGiveHasNoRange( string $value ): void {
		$this->assertNull( EdtfDayRange::tryParse( $value ) );
	}

	public static function valueWithoutDaysProvider(): iterable {
		yield 'open start' => [ '../1900' ];
		yield 'open end' => [ '1900/..' ];
		yield 'unknown start' => [ '/1900' ];
		yield 'set with an open member' => [ '[..1760-12-03]' ];
		yield 'not EDTF' => [ 'not-a-date' ];
		yield 'year past 999,999,999' => [ 'Y1E9' ];
		yield 'unspecified digits reaching past 999,999,999' => [ 'X000000000' ];
		yield 'winter ending past 999,999,999' => [ 'Y999999999-24' ];
		yield 'year before -999,999,999' => [ 'Y-45E8' ];
		yield 'year the library overflows on' => [ 'Y1E20' ];
		yield 'interval starting before -999,999,999' => [ 'Y-2000000000/1850' ];
	}

}
