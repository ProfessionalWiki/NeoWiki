<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\REST;

use MediaWiki\Rest\Response;
use MediaWiki\Rest\SimpleHandler;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Presentation\ListedViolationSerializer;

class GetSchemaViolationsApi extends SimpleHandler {

	use ReadOnlyEndpoint;

	public function run(): Response {
		return $this->getResponseFactory()->createJson( [
			'violations' => array_map(
				ListedViolationSerializer::serializeSchemaViolation( ... ),
				NeoWikiExtension::getInstance()->newSchemaViolationLookup()->getSchemaViolations()
			),
		] );
	}

}
