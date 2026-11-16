<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Persistence\MediaWiki;

use ProfessionalWiki\NeoWiki\Domain\Page\PageId;
use ProfessionalWiki\NeoWiki\Domain\Validation\SubjectViolation;
use ProfessionalWiki\NeoWiki\Persistence\ViolationIndex;
use stdClass;
use Wikimedia\Rdbms\IDatabase;

class DatabaseViolationIndex implements ViolationIndex {

	public const string TABLE = 'neowiki_violation';

	private const int COLUMN_BYTES = 255;

	private const array VALUE_COLUMNS = [
		'nwv_subject_id', 'nwv_schema', 'nwv_property', 'nwv_code', 'nwv_severity', 'nwv_target_id', 'nwv_args',
	];

	public function __construct(
		private readonly IDatabase $db,
	) {
	}

	/**
	 * Writes only what changed, as DatabasePublishedSubjectIndex does: a check mostly finds what the last one found,
	 * and then takes no locks. Read without a lock: two checks of one page at once can leave a row twice, until the
	 * page is checked again.
	 */
	public function setViolationsOfPage( PageId $pageId, SubjectViolation ...$violations ): void {
		$storedRows = self::keyed( $this->storedRows( $pageId ) );
		$wantedRows = self::keyed( array_map(
			fn ( SubjectViolation $violation ): array => $this->rowOf( $violation ),
			$violations
		) );

		$deletions = array_diff_key( $storedRows, $wantedRows );
		$insertions = array_diff_key( $wantedRows, $storedRows );

		if ( $deletions === [] && $insertions === [] ) {
			return;
		}

		$this->db->startAtomic( __METHOD__ );

		if ( $deletions !== [] ) {
			$this->db->newDeleteQueryBuilder()
				->deleteFrom( self::TABLE )
				->where( [ 'nwv_id' => array_values( array_column( $deletions, 'nwv_id' ) ) ] )
				->caller( __METHOD__ )
				->execute();
		}

		if ( $insertions !== [] ) {
			$this->db->newInsertQueryBuilder()
				->insertInto( self::TABLE )
				->rows( array_values( array_map(
					static fn ( array $row ): array => [ 'nwv_page_id' => $pageId->id ] + $row,
					$insertions
				) ) )
				->caller( __METHOD__ )
				->execute();
		}

		$this->db->endAtomic( __METHOD__ );
	}

	/**
	 * @return list<array<string, mixed>> With their nwv_id, which keyed() leaves out of the key
	 */
	private function storedRows( PageId $pageId ): array {
		$result = $this->db->newSelectQueryBuilder()
			->select( [ 'nwv_id', ...self::VALUE_COLUMNS ] )
			->from( self::TABLE )
			->where( [ 'nwv_page_id' => $pageId->id ] )
			->orderBy( 'nwv_id' )
			->caller( __METHOD__ )
			->fetchResultSet();

		$rows = [];

		/** @var stdClass $row */
		foreach ( $result as $row ) {
			$rows[] = (array)$row;
		}

		return $rows;
	}

	/**
	 * Keyed by their values and how many rows with the same values came before, so a Violation that occurs twice
	 * keeps two rows.
	 *
	 * @param array<array-key, array<string, mixed>> $rows
	 * @return array<string, array<string, mixed>>
	 */
	private static function keyed( array $rows ): array {
		$keyed = [];
		$occurrences = [];

		foreach ( $rows as $row ) {
			$values = json_encode( self::valuesOf( $row ), JSON_THROW_ON_ERROR );
			$occurrences[$values] = ( $occurrences[$values] ?? -1 ) + 1;
			$keyed[$values . '#' . $occurrences[$values]] = $row;
		}

		return $keyed;
	}

	/**
	 * As text, the way the database hands them back.
	 *
	 * @param array<string, mixed> $row
	 * @return array<string, ?string>
	 */
	private static function valuesOf( array $row ): array {
		$values = [];

		foreach ( self::VALUE_COLUMNS as $column ) {
			$values[$column] = is_scalar( $row[$column] ) ? (string)$row[$column] : null;
		}

		return $values;
	}

	/**
	 * @return array<string, mixed>
	 */
	private function rowOf( SubjectViolation $subjectViolation ): array {
		$violation = $subjectViolation->violation;

		return [
			'nwv_subject_id' => $subjectViolation->subjectId->text,
			'nwv_schema' => self::fitColumn( $subjectViolation->schemaName ),
			'nwv_property' => $violation->propertyName === null ? null : self::fitColumn( (string)$violation->propertyName ),
			'nwv_code' => self::fitColumn( $violation->code ),
			'nwv_severity' => $violation->severity->value,
			'nwv_target_id' => $subjectViolation->relationTarget?->text,
			'nwv_args' => json_encode( $violation->args, JSON_THROW_ON_ERROR ),
		];
	}

	private static function fitColumn( string $text ): string {
		return mb_strcut( $text, 0, self::COLUMN_BYTES, 'UTF-8' );
	}

}
