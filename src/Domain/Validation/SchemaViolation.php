<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Domain\Validation;

/**
 * A Property Definition the server leaves out of the Schema it reads, and why.
 */
readonly class SchemaViolation {

	/**
	 * Args: the field and why its Property Type cannot use its value, in English.
	 */
	public const string UNREADABLE_PROPERTY_FIELD = 'unreadable-property-field';
	public const string UNREADABLE_PROPERTY_DEFINITION = 'unreadable-property-definition';
	public const string NUMERIC_PROPERTY_NAME = 'numeric-property-name';

	/**
	 * @param string[] $args
	 */
	public function __construct(
		public string $propertyName,
		public string $code,
		public array $args = [],
	) {
	}

}
