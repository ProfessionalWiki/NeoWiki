<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Presentation;

use ProfessionalWiki\NeoWiki\Application\Violations\ListedSchemaViolation;
use ProfessionalWiki\NeoWiki\Application\Violations\ListedViolation;

/**
 * Uses the keys ViolationSerializer gives a Violation, so a client reads both the same way.
 */
final class ListedViolationSerializer {

	/**
	 * @return array<string, mixed>
	 */
	public static function serialize( ListedViolation $listed ): array {
		return [
			'subject' => SubjectSummarySerializer::serialize( $listed->subject ),
			'propertyName' => $listed->propertyName,
		] + ( $listed->propertyLabels === [] ? [] : [ 'propertyLabels' => $listed->propertyLabels ] ) + [
			'code' => $listed->code,
			'args' => $listed->args,
			'severity' => $listed->severity->value,
		];
	}

	/**
	 * @return array<string, mixed>
	 */
	public static function serializeSchemaViolation( ListedSchemaViolation $listed ): array {
		return [
			'schema' => $listed->schemaName,
		] + SubjectPresentationSerializer::schemaLabelsEntry( $listed->schemaLabels ) + [
			'propertyName' => $listed->violation->propertyName,
			'code' => $listed->violation->code,
			'args' => $listed->violation->args,
		];
	}

}
