<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\REST;

use UtfNormal\Validator as UtfNormalValidator;

trait JsonBodyFieldAsSent {

	/**
	 * Read from the raw body because MediaWiki's REST layer decodes JSON objects into PHP arrays, and an empty object
	 * would come back out as a list. Unicode-normalized here as that layer does before decoding.
	 */
	private function jsonBodyFieldAsSent( string $field ): string {
		$body = json_decode( UtfNormalValidator::cleanUp( (string)$this->getRequest()->getBody() ) );

		return (string)json_encode( is_object( $body ) ? $body->$field ?? null : null );
	}

}
