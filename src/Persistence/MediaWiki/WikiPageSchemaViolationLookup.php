<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Persistence\MediaWiki;

use MediaWiki\Title\TitleFactory;
use ProfessionalWiki\NeoWiki\Persistence\SchemaNameLookup;
use ProfessionalWiki\NeoWiki\Application\Violations\ListedSchemaViolation;
use ProfessionalWiki\NeoWiki\Application\Violations\SchemaViolationLookup;
use ProfessionalWiki\NeoWiki\Domain\Schema\Labels;

/**
 * Reads every Schema the reader may read as it is asked: a wiki has a few hundred Schemas at most, and their JSON is
 * cached per revision.
 */
readonly class WikiPageSchemaViolationLookup implements SchemaViolationLookup {

	public function __construct(
		private SchemaNameLookup $schemaNameLookup,
		private TitleFactory $titleFactory,
		private PublishedPageJsonLookup $jsonLookup,
		private SchemaPersistenceDeserializer $deserializer,
	) {
	}

	public function getSchemaViolations(): array {
		$listed = [];

		foreach ( $this->schemaNameLookup->getReadableSchemaNames() as $schemaTitle ) {
			$json = $this->jsonLookup->getJson( $this->titleFactory->newFromLinkTarget( $schemaTitle ) );
			$leftOut = $json === null ? [] : $this->deserializer->leftOutProperties( $json );

			if ( $leftOut === [] ) {
				continue;
			}

			$schema = json_decode( (string)$json, true );
			$labels = Labels::fromJson( is_array( $schema ) ? $schema['labels'] ?? [] : [] );

			foreach ( $leftOut as $violation ) {
				$listed[] = new ListedSchemaViolation( $schemaTitle->getText(), $labels, $violation );
			}
		}

		return $listed;
	}

}
