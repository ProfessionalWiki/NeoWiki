<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Persistence\MediaWiki;

use MediaWiki\Title\Title;
use MediaWiki\Title\TitleFactory;
use ProfessionalWiki\NeoWiki\Application\PageReadAuthorizer;
use ProfessionalWiki\NeoWiki\Application\SubjectSummaries\SubjectSummary;
use ProfessionalWiki\NeoWiki\Application\SubjectSummaries\SubjectSummarySearchTimeoutException;
use ProfessionalWiki\NeoWiki\Application\Violations\ListedViolation;
use ProfessionalWiki\NeoWiki\Application\Violations\ViolationCursor;
use ProfessionalWiki\NeoWiki\Application\Violations\ViolationList;
use ProfessionalWiki\NeoWiki\Application\Violations\ViolationLookup;
use ProfessionalWiki\NeoWiki\Application\Violations\ViolationQuery;
use ProfessionalWiki\NeoWiki\Domain\Schema\Schema;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaReference;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaReferenceResolver;
use ProfessionalWiki\NeoWiki\Domain\Validation\Severity;
use stdClass;
use Wikimedia\Rdbms\DBQueryTimeoutError;
use Wikimedia\Rdbms\IConnectionProvider;
use Wikimedia\Rdbms\IReadableDatabase;
use Wikimedia\Rdbms\IResultWrapper;
use Wikimedia\Rdbms\SelectQueryBuilder;
use Wikimedia\Timestamp\ConvertibleTimestamp;

/**
 * Rows on pages the reader may not read are dropped as they are reached, and the request reads on past them, up to
 * the scan bound, as DatabaseSubjectSummaryLookup does. Rows of Subjects the Subject index no longer has, which the
 * job checking their page has yet to clear, are left out too.
 */
class DatabaseViolationLookup implements ViolationLookup {

	private const string VIOLATION = 'violation';
	private const string SUBJECT = 'subject';

	private const int OVERFETCH_FACTOR = 4;

	public function __construct(
		private readonly IConnectionProvider $connectionProvider,
		private readonly PageReadAuthorizer $readAuthorizer,
		private readonly TitleFactory $titleFactory,
		/** The most rows one request reads looking for readable ones. */
		private readonly int $scanBound,
		/** Milliseconds a search may run on MySQL and MariaDB, 0 for no limit. Other databases do not limit it. */
		private readonly int $searchTimeLimit,
		private readonly SchemaReferenceResolver $schemaResolver,
	) {
	}

	public function getViolations( ViolationQuery $query ): ViolationList {
		$listed = [];
		$lastServed = null;
		$position = $query->after;
		$scanned = 0;
		$requested = min( ( $query->limit + 1 ) * self::OVERFETCH_FACTOR, $this->scanBound );
		$readablePages = [];

		// A second fetch, if any, reads the rest of the bound, so a request makes at most two.
		while ( $requested > 0 ) {
			$rows = $this->fetchRows( $query, $position, $requested );

			/** @var stdClass $row */
			foreach ( $rows as $row ) {
				$scanned++;
				$position = new ViolationCursor( (int)$row->nwv_page_id, (int)$row->nwv_id );
				$violation = $this->asTheReaderMaySeeIt( $row, $readablePages );

				if ( $violation === null ) {
					continue;
				}

				// A readable row past a full page is what says there is a next page.
				if ( count( $listed ) === $query->limit ) {
					return new ViolationList( $listed, $lastServed );
				}

				$listed[] = $violation;
				$lastServed = $position;
			}

			if ( count( $rows ) < $requested ) {
				break;
			}

			$requested = $this->scanBound - $scanned;
		}

		return new ViolationList( $listed, null );
	}

	/**
	 * @throws SubjectSummarySearchTimeoutException
	 */
	private function fetchRows( ViolationQuery $query, ?ViolationCursor $after, int $limit ): IResultWrapper {
		$db = $this->connectionProvider->getReplicaDatabase();

		try {
			return $this->newSelect( $db, $query, $after, $limit )->fetchResultSet();
		} catch ( DBQueryTimeoutError $timeout ) {
			if ( $query->search === '' ) {
				throw $timeout;
			}

			throw new SubjectSummarySearchTimeoutException( previous: $timeout );
		}
	}

	private function newSelect(
		IReadableDatabase $db,
		ViolationQuery $query,
		?ViolationCursor $after,
		int $limit
	): SelectQueryBuilder {
		$builder = $db->newSelectQueryBuilder()
			->select( [
				'nwv_id', 'nwv_page_id', 'nwv_subject_id', 'nwv_schema', 'nwv_property', 'nwv_code', 'nwv_severity',
				'nwv_args', 'nws_display_name', 'nws_edited', 'page_id', 'page_namespace', 'page_title',
			] )
			->from( DatabaseViolationIndex::TABLE, self::VIOLATION )
			->join( DatabasePublishedSubjectIndex::SUBJECT_TABLE, self::SUBJECT, [
				self::SUBJECT . '.nws_subject_id = ' . self::VIOLATION . '.nwv_subject_id',
				self::SUBJECT . '.nws_page_id = ' . self::VIOLATION . '.nwv_page_id',
			] )
			->join( 'page', null, 'page_id = ' . self::VIOLATION . '.nwv_page_id' )
			->orderBy( [ self::VIOLATION . '.nwv_page_id', self::VIOLATION . '.nwv_id' ] )
			->limit( $limit )
			// Walks the Violation index in its order and stops at the limit, rather than starting from another table.
			->straightJoinOption()
			->caller( __METHOD__ );

		if ( $query->schemaName !== null ) {
			$builder->andWhere( [ self::VIOLATION . '.nwv_schema' => $query->schemaName->getText() ] );
		}

		if ( $query->severity !== null ) {
			$builder->andWhere( [ self::VIOLATION . '.nwv_severity' => $query->severity->value ] );
		}

		if ( $query->search !== '' ) {
			$builder->andWhere( SubjectSearchCondition::of( $db, self::SUBJECT, $query->search ) );
			$builder->setMaxExecutionTime( $this->searchTimeLimit );
		}

		if ( $after !== null ) {
			$builder->andWhere( $db->buildComparison( '>', [
				self::VIOLATION . '.nwv_page_id' => $after->pageId,
				self::VIOLATION . '.nwv_id' => $after->rowId,
			] ) );
		}

		return $builder;
	}

	/**
	 * @param array<int, bool> $readablePages Page id → readable, filled as pages are reached.
	 */
	private function asTheReaderMaySeeIt( stdClass $row, array &$readablePages ): ?ListedViolation {
		$page = $this->titleFactory->newFromRow( $row );
		$readablePages[$page->getId()] ??= $this->readAuthorizer->authorizeReadByPageTitle( $page );

		if ( !$readablePages[$page->getId()] ) {
			return null;
		}

		$schemaName = (string)$row->nwv_schema;
		$schema = $this->schemaResolver->getSchema( SchemaReference::local( new SchemaName( $schemaName ) ) );
		$propertyName = $row->nwv_property === null ? null : (string)$row->nwv_property;

		return new ListedViolation(
			subject: $this->subjectSummaryOf( $row, $page, $schemaName, $schema ),
			propertyName: $propertyName,
			propertyLabels: $propertyName !== null && $schema?->hasProperty( $propertyName )
				? $schema->getProperty( $propertyName )->getLabels()
				: [],
			code: (string)$row->nwv_code,
			severity: Severity::from( (string)$row->nwv_severity ),
			args: self::argsOf( $row ),
		);
	}

	private function subjectSummaryOf( stdClass $row, Title $page, string $schemaName, ?Schema $schema ): SubjectSummary {
		$name = $row->nws_display_name === null ? null : (string)$row->nws_display_name;

		return new SubjectSummary(
			subjectId: (string)$row->nwv_subject_id,
			displayName: $name ?? $schemaName,
			displayNameIsGenerated: $name === null,
			schemaName: $schemaName,
			pageId: $page->getId(),
			pageTitle: $page->getPrefixedText(),
			lastEdited: (string)ConvertibleTimestamp::convert( TS_ISO_8601, $row->nws_edited ),
			hostSubject: null,
			schemaLabels: $schema?->getLabels() ?? [],
		);
	}

	private static function argsOf( stdClass $row ): array {
		$args = json_decode( (string)$row->nwv_args, true );

		return is_array( $args ) ? array_values( $args ) : [];
	}

}
