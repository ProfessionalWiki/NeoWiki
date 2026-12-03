<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Domain\PropertyType\Types;

use DateTimeImmutable;
use EDTF\EdtfValue;
use EDTF\Model\ExtDate;
use EDTF\Model\ExtDateTime;
use EDTF\Model\Interval;
use EDTF\Model\Season;
use EDTF\Model\Set;
use EDTF\Model\SetElement;
use EDTF\Model\SetElement\RangeSetElement;
use EDTF\Model\SetElement\SingleDateSetElement;

/**
 * The earliest and the latest day an EDTF value can stand for. Both ends are at UTC midnight.
 */
readonly class EdtfDayRange {

	/**
	 * Neo4j's last year. The library computes days correctly well past it.
	 */
	private const int MAX_YEAR = 999_999_999;

	private function __construct(
		public DateTimeImmutable $earliest,
		public DateTimeImmutable $latest,
	) {
	}

	/**
	 * Null for a value that is not EDTF, lacks an end, such as an open interval, or has a day past Neo4j's last year.
	 */
	public static function tryParse( string $value ): ?self {
		$edtf = EdtfType::parse( $value );

		if ( $edtf === null || !self::hasComputableEnds( $edtf ) ) {
			return null;
		}

		[ $earliest, $latest ] = self::daysOf( $edtf );

		return new self( $earliest, $latest );
	}

	/**
	 * The library reads a missing end as 1970-01-01, or fails on it, and overflows on years far past MAX_YEAR.
	 */
	private static function hasComputableEnds( EdtfValue|SetElement $edtf ): bool {
		return match ( true ) {
			$edtf instanceof ExtDate => $edtf->getYear() !== null && self::isStorableYear( $edtf->getYear() )
				&& self::isStorableYear( $edtf->getUnspecifiedDigit()->yearWithUnspecifiedDigitsAsNine() ?? $edtf->getYear() ),
			$edtf instanceof ExtDateTime, $edtf instanceof SingleDateSetElement => self::hasComputableEnds( $edtf->getDate() ),
			$edtf instanceof Season => self::isStorableYear( $edtf->getStartYear() )
				&& self::isStorableYear( $edtf->getEndYear() ),
			$edtf instanceof Interval => $edtf->hasStartDate() && $edtf->hasEndDate()
				&& self::hasComputableEnds( $edtf->getStartDate() ) && self::hasComputableEnds( $edtf->getEndDate() ),
			$edtf instanceof Set => self::allHaveComputableEnds( $edtf->getElements() ),
			$edtf instanceof RangeSetElement => self::hasComputableEnds( $edtf->getStart() )
				&& self::hasComputableEnds( $edtf->getEnd() ),
			default => false,
		};
	}

	private static function isStorableYear( int $year ): bool {
		return abs( $year ) <= self::MAX_YEAR;
	}

	/**
	 * @param SetElement[] $elements
	 */
	private static function allHaveComputableEnds( array $elements ): bool {
		foreach ( $elements as $element ) {
			if ( !self::hasComputableEnds( $element ) ) {
				return false;
			}
		}

		return true;
	}

	/**
	 * The library builds its days in PHP's default timezone, which MediaWiki sets to the wiki's, and moves a day whose
	 * boundary that timezone skips. UTC skips none.
	 *
	 * @return DateTimeImmutable[] The earliest and the latest day
	 */
	private static function daysOf( EdtfValue $edtf ): array {
		$timezone = date_default_timezone_get();
		date_default_timezone_set( 'UTC' );

		try {
			return [ self::dayOf( $edtf->getMin() ), self::dayOf( $edtf->getMax() ) ];
		} finally {
			date_default_timezone_set( $timezone );
		}
	}

	private static function dayOf( int $timestamp ): DateTimeImmutable {
		return ( new DateTimeImmutable( '@' . $timestamp ) )->setTime( 0, 0 );
	}

}
