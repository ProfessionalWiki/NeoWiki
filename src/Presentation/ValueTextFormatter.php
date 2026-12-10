<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Presentation;

use Closure;
use DateTimeImmutable;
use DateTimeZone;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use IntlGregorianCalendar;
use MediaWiki\Language\LanguageCode;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\PropertyTypeLookup;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\EdtfHumanizer;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\ValueTextContext;
use ProfessionalWiki\NeoWiki\Domain\Relation\Relation;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinition;
use ProfessionalWiki\NeoWiki\Domain\Value\BooleanValue;
use ProfessionalWiki\NeoWiki\Domain\Value\MonolingualTextValue;
use ProfessionalWiki\NeoWiki\Domain\Value\NeoValue;
use ProfessionalWiki\NeoWiki\Domain\Value\NumberValue;
use ProfessionalWiki\NeoWiki\Domain\Value\RelationValue;
use ProfessionalWiki\NeoWiki\Domain\Value\StringValue;

/**
 * Each part of a value as plain text, read the way the browser's Views show it with the given property's Display
 * Attributes, as its Property Type writes it. Dates read in the given language, as the browser reads them in the
 * viewer's: through ICU. A date and time reads in UTC, as the server knows no viewer's time zone.
 */
class ValueTextFormatter implements ValueTextContext {

	private ?EdtfHumanizer $edtfHumanizer = null;

	/**
	 * @var array<string, ?IntlDateFormatter>
	 */
	private array $formattersBySkeleton = [];

	/**
	 * @param Closure(Relation): string $relationLabel
	 */
	public function __construct(
		private readonly PropertyTypeLookup $propertyTypeLookup,
		private readonly string $languageCode,
		private readonly string $trueText,
		private readonly string $falseText,
		private readonly Closure $relationLabel,
	) {
	}

	/**
	 * @return string[]
	 */
	public function texts( PropertyDefinition $property, NeoValue $value ): array {
		return $this->propertyTypeLookup->getType( $property->getPropertyType() )?->valueText( $value, $property, $this )
			?? $this->plainText( $value );
	}

	/**
	 * @return string[]
	 */
	public function plainText( NeoValue $value ): array {
		return match ( true ) {
			$value instanceof NumberValue => [ $this->numberText( $value->number ) ],
			$value instanceof BooleanValue => [ $value->boolean ? $this->trueText : $this->falseText ],
			$value instanceof RelationValue => array_map( $this->relationLabel, $value->relations ),
			$value instanceof MonolingualTextValue => array_values( $value->getTexts() ),
			$value instanceof StringValue => $value->strings,
			default => array_map( 'strval', array_filter( (array)$value->toScalars(), 'is_scalar' ) ),
		};
	}

	/**
	 * As JavaScript writes a number: a whole one without a fraction, any other in its shortest form.
	 */
	private function numberText( int|float $number ): string {
		if ( is_float( $number ) && floor( $number ) === $number && abs( $number ) < 1e15 ) {
			return (string)(int)$number;
		}

		return (string)json_encode( $number );
	}

	public function dateText( DateTimeImmutable $date, string $skeleton ): ?string {
		$this->formattersBySkeleton[$skeleton] ??= $this->newFormatter( $skeleton );
		$text = $this->formattersBySkeleton[$skeleton]?->format( $date->setTimezone( new DateTimeZone( 'UTC' ) ) );

		return $text === false ? null : $text;
	}

	private function newFormatter( string $skeleton ): ?IntlDateFormatter {
		$locale = LanguageCode::bcp47( $this->languageCode );
		$pattern = ( new IntlDatePatternGenerator( $locale ) )->getBestPattern( $skeleton );

		if ( $pattern === false ) {
			return null;
		}

		return new IntlDateFormatter(
			$locale,
			IntlDateFormatter::NONE,
			IntlDateFormatter::NONE,
			new DateTimeZone( 'UTC' ),
			$this->prolepticGregorianCalendar( $locale ),
			$pattern
		);
	}

	/**
	 * ICU's Gregorian calendar turns Julian before October 1582; the browser's stays Gregorian, as ECMA-402 asks.
	 */
	private function prolepticGregorianCalendar( string $locale ): IntlGregorianCalendar {
		$calendar = new IntlGregorianCalendar( new DateTimeZone( 'UTC' ), $locale );
		$calendar->setGregorianChange( -INF );

		return $calendar;
	}

	public function edtfWords( string $edtf ): ?string {
		$this->edtfHumanizer ??= new EdtfHumanizer( $this->languageCode );

		return $this->edtfHumanizer->humanize( $edtf );
	}

}
