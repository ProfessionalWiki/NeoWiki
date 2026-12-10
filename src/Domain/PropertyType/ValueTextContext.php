<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Domain\PropertyType;

use DateTimeImmutable;
use ProfessionalWiki\NeoWiki\Domain\Value\NeoValue;

/**
 * What the text of a value takes from where it is read: the reader's language, and the Subjects the reader may read.
 */
interface ValueTextContext {

	/**
	 * Each part of the value as text without a Property Type's knowledge: a number as JavaScript writes it, a boolean
	 * in words, a relation as its target's label, a monolingual text without its language, a string as stored.
	 *
	 * @return string[]
	 */
	public function plainText( NeoValue $value ): array;

	/**
	 * The moment in UTC, in the reader's language, through an ICU skeleton such as `yMMMd`. Null where the language
	 * has no pattern for the skeleton.
	 */
	public function dateText( DateTimeImmutable $date, string $skeleton ): ?string;

	/**
	 * An EDTF date in words, in the reader's language. Null where it has none.
	 */
	public function edtfWords( string $edtf ): ?string;

}
