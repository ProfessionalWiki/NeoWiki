<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application\Violations;

use InvalidArgumentException;

/**
 * The position of a row in the Violation listing, which runs page by page, a page's Violations in the order they
 * were recorded.
 */
readonly class ViolationCursor {

	public function __construct(
		public int $pageId,
		public int $rowId,
	) {
	}

	/**
	 * Opaque to clients, who hand it back unread.
	 */
	public function encode(): string {
		return rtrim( strtr( base64_encode( (string)json_encode( [ $this->pageId, $this->rowId ] ) ), '+/', '-_' ), '=' );
	}

	/**
	 * @throws InvalidArgumentException
	 */
	public static function decode( string $encoded ): self {
		$json = base64_decode( strtr( $encoded, '-_', '+/' ), true );
		$fields = $json === false ? null : json_decode( $json, true );

		if ( !is_array( $fields ) || !array_is_list( $fields ) || count( $fields ) !== 2
			|| !is_int( $fields[0] ) || !is_int( $fields[1] )
		) {
			throw new InvalidArgumentException( 'Invalid cursor' );
		}

		return new self( $fields[0], $fields[1] );
	}

}
