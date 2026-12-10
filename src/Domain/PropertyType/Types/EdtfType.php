<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Domain\PropertyType\Types;

use EDTF\EdtfFactory;
use EDTF\EdtfValue;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\PropertyType;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\EdtfShowAs;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\ValueTextContext;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\EdtfProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyCore;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinition;
use ProfessionalWiki\NeoWiki\Domain\Validation\Severity;
use ProfessionalWiki\NeoWiki\Domain\Validation\Violation;
use ProfessionalWiki\NeoWiki\Domain\Value\NeoValue;
use ProfessionalWiki\NeoWiki\Domain\Value\StringValue;
use ProfessionalWiki\NeoWiki\Domain\Value\ValueType;
use TypeError;

class EdtfType implements PropertyType {

	public const NAME = 'edtf';

	public function getTypeName(): string {
		return self::NAME;
	}

	public function getValueType(): ValueType {
		return ValueType::String;
	}

	public function getDisplayAttributeNames(): array {
		return [ 'showAs' ];
	}

	public function buildPropertyDefinitionFromJson( PropertyCore $core, array $property ): EdtfProperty {
		return EdtfProperty::fromPartialJson( $core, $property );
	}

	/**
	 * @return Violation[]
	 */
	public function validate( NeoValue $value, PropertyDefinition $definition ): array {
		if ( !$definition instanceof EdtfProperty ) {
			return [];
		}

		$rawValue = $value instanceof StringValue ? $value->firstTrimmedPart() : null;

		if ( $rawValue === null ) {
			return $definition->isRequired()
				? [ new Violation( propertyName: null, code: 'required', severity: $definition->severityOf( 'required' ) ) ]
				: [];
		}

		if ( EdtfFactory::newValidator()->isValidEdtf( $rawValue ) ) {
			return [];
		}

		return [ new Violation( propertyName: null, code: 'invalid-edtf', severity: Severity::Error ) ];
	}

	/**
	 * Null for a value that is not EDTF, including one the library fails on, such as a winter season of a year at PHP's
	 * integer limit: `9223372036854775807-24`.
	 */
	public static function parse( string $value ): ?EdtfValue {
		try {
			$parsingResult = EdtfFactory::newParser()->parse( $value );
		} catch ( TypeError ) {
			return null;
		}

		return $parsingResult->isValid() ? $parsingResult->getEdtfValue() : null;
	}

	public function searchText( NeoValue $value, ?PropertyDefinition $definition ): array {
		return $value instanceof StringValue ? $value->strings : [];
	}

	/**
	 * @return string[]
	 */
	public function valueText( NeoValue $value, PropertyDefinition $definition, ValueTextContext $context ): array {
		if ( !$value instanceof StringValue || !$definition instanceof EdtfProperty ) {
			return $context->plainText( $value );
		}

		$showAs = $definition->getShowAs() ?? EdtfShowAs::Words;

		return array_map( static fn ( string $edtf ): string => self::edtfText( $edtf, $showAs, $context ), $value->strings );
	}

	private static function edtfText( string $edtf, EdtfShowAs $showAs, ValueTextContext $context ): string {
		if ( $showAs === EdtfShowAs::Edtf ) {
			return $edtf;
		}

		$words = $context->edtfWords( $edtf );

		if ( $words === null ) {
			return $edtf;
		}

		return $showAs === EdtfShowAs::EdtfAndWords ? "$edtf ($words)" : $words;
	}

}
