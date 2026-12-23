<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\REST;

use MediaWiki\Rest\RequestInterface;
use UtfNormal\Validator as UtfNormalValidator;

final class SchemaRequestBody {

	/**
	 * Read from the raw body because MediaWiki's REST layer decodes JSON objects into PHP arrays, and an empty
	 * object, such as an empty `propertyDefinitions`, would come back out as a list. Unicode-normalized here as that
	 * layer does before decoding: an edit cannot, as the JSON passed to it escapes all non-ASCII text.
	 */
	public static function getSchemaJson( RequestInterface $request ): string {
		$body = json_decode( UtfNormalValidator::cleanUp( (string)$request->getBody() ) );

		return (string)json_encode( is_object( $body ) ? $body->schema ?? null : null );
	}

}
