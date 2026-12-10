<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Domain\Schema\Property;

use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\EdtfType;
use ProfessionalWiki\NeoWiki\Domain\Schema\InvalidFieldException;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyCore;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinition;

class EdtfProperty extends PropertyDefinition {

	private const string EXPECTED_SHOW_AS = '"words", "edtf" or "edtfAndWords"';

	public function __construct(
		PropertyCore $core,
		private readonly ?EdtfShowAs $showAs,
	) {
		parent::__construct( $core );
	}

	public function getPropertyType(): string {
		return EdtfType::NAME;
	}

	public static function fromPartialJson( PropertyCore $core, array $property ): self {
		return new self(
			core: $core,
			showAs: self::showAsFromJson( self::stringOrNull( $property, 'showAs', self::EXPECTED_SHOW_AS ) ),
		);
	}

	private static function showAsFromJson( ?string $showAs ): ?EdtfShowAs {
		if ( $showAs === null ) {
			return null;
		}

		return EdtfShowAs::tryFrom( $showAs )
			?? throw InvalidFieldException::mustBe( 'showAs', self::EXPECTED_SHOW_AS, $showAs );
	}

	public function getShowAs(): ?EdtfShowAs {
		return $this->showAs;
	}

	public function nonCoreToJson(): array {
		return [
			'showAs' => $this->showAs?->value,
		];
	}

	public function toJsonSchema(): array {
		return $this->listValueSchema( [ 'type' => 'string' ] );
	}

}
