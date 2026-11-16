<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\REST;

use InvalidArgumentException;
use MediaWiki\Rest\Response;
use MediaWiki\Rest\ResponseException;
use MediaWiki\Rest\SimpleHandler;
use ProfessionalWiki\NeoWiki\Infrastructure\AuthorityBasedRawQueryAuthorizer;
use ProfessionalWiki\NeoWiki\Application\SubjectSummaries\SubjectSummarySearchTimeoutException;
use ProfessionalWiki\NeoWiki\Application\Violations\ListedViolation;
use ProfessionalWiki\NeoWiki\Application\Violations\ViolationCursor;
use ProfessionalWiki\NeoWiki\Application\Violations\ViolationList;
use ProfessionalWiki\NeoWiki\Application\Violations\ViolationLookup;
use ProfessionalWiki\NeoWiki\Application\Violations\ViolationQuery;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\Validation\Severity;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Presentation\ListedViolationSerializer;
use Wikimedia\ParamValidator\ParamValidator;
use Wikimedia\ParamValidator\TypeDef\IntegerDef;

class GetViolationsApi extends SimpleHandler {

	use ReadOnlyEndpoint;

	public function __construct(
		private readonly ViolationLookup $lookup,
	) {
	}

	public function run(): Response {
		// The rows come from checks that read every page, as the results of a raw query do.
		if ( !$this->getAuthority()->isAllowed( AuthorityBasedRawQueryAuthorizer::RIGHT ) ) {
			return $this->getResponseFactory()->createHttpError( 403, [
				'errorType' => 'permissionDenied',
				'message' => 'You do not have permission to list Violations.',
			] );
		}

		$params = $this->getValidatedParams();
		$after = $this->cursorFrom( $params['cursor'] );

		try {
			$schemaName = $params['schema'] === null ? null : new SchemaName( $params['schema'] );
		} catch ( InvalidArgumentException ) {
			// No Subject has a Schema that cannot exist, such as one named "Subject".
			return $this->listingResponse( new ViolationList( [], null ) );
		}

		try {
			return $this->listingResponse( $this->lookup->getViolations( new ViolationQuery(
				schemaName: $schemaName,
				severity: $params['severity'] === null ? null : Severity::from( $params['severity'] ),
				search: trim( $params['search'] ),
				after: $after,
				limit: $params['limit'],
			) ) );
		} catch ( SubjectSummarySearchTimeoutException ) {
			return $this->getResponseFactory()->createHttpError( 503, [
				'errorType' => 'searchTimeout',
				'message' => 'The search took too long. Search within one Schema to search fewer Subjects.',
			] );
		}
	}

	private function listingResponse( ViolationList $list ): Response {
		$subjects = NeoWikiExtension::getInstance()->newSubjectSummaryHostSubjects()->addTo(
			array_map( static fn ( ListedViolation $listed ) => $listed->subject, $list->violations )
		);

		return $this->getResponseFactory()->createJson( [
			'violations' => array_map(
				static fn ( ListedViolation $listed, $subject ): array => ListedViolationSerializer::serialize( $listed->withSubject( $subject ) ),
				$list->violations,
				$subjects
			),
			'nextCursor' => $list->nextCursor?->encode(),
		] );
	}

	private function cursorFrom( ?string $cursor ): ?ViolationCursor {
		if ( $cursor === null || $cursor === '' ) {
			return null;
		}

		try {
			return ViolationCursor::decode( $cursor );
		} catch ( InvalidArgumentException ) {
			throw new ResponseException(
				$this->getResponseFactory()->createHttpError( 400, [ 'message' => 'Invalid cursor' ] )
			);
		}
	}

	public function getParamSettings(): array {
		return [
			'schema' => [
				self::PARAM_SOURCE => 'query',
				ParamValidator::PARAM_TYPE => 'string',
				ParamValidator::PARAM_REQUIRED => false,
				ParamValidator::PARAM_DEFAULT => null,
				self::PARAM_DESCRIPTION => 'Only the Violations of Subjects of this Schema (case-sensitive). Omit it for every Schema.',
			],
			'severity' => [
				self::PARAM_SOURCE => 'query',
				ParamValidator::PARAM_TYPE => array_column( Severity::cases(), 'value' ),
				ParamValidator::PARAM_REQUIRED => false,
				ParamValidator::PARAM_DEFAULT => null,
				self::PARAM_DESCRIPTION => 'Only the Violations of this severity. Omit it for both.',
			],
			'search' => [
				self::PARAM_SOURCE => 'query',
				ParamValidator::PARAM_TYPE => 'string',
				ParamValidator::PARAM_REQUIRED => false,
				ParamValidator::PARAM_DEFAULT => '',
				self::PARAM_DESCRIPTION => 'Only the Violations of Subjects whose name or page title contains it, in any case, or whose ID starts with it.',
			],
			'cursor' => [
				self::PARAM_SOURCE => 'query',
				ParamValidator::PARAM_TYPE => 'string',
				ParamValidator::PARAM_REQUIRED => false,
				ParamValidator::PARAM_DEFAULT => null,
				self::PARAM_DESCRIPTION => 'Opaque pagination cursor: the nextCursor of the previous response. Omit for the first page.',
			],
			'limit' => [
				self::PARAM_SOURCE => 'query',
				ParamValidator::PARAM_TYPE => 'integer',
				ParamValidator::PARAM_REQUIRED => false,
				ParamValidator::PARAM_DEFAULT => 10,
				IntegerDef::PARAM_MIN => 1,
				IntegerDef::PARAM_MAX => 50,
				self::PARAM_DESCRIPTION => 'Maximum number of Violations to return.',
			],
		];
	}

}
