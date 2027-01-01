<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Persistence\MediaWiki;

use ProfessionalWiki\NeoWiki\Application\PageReadAuthorizer;
use ProfessionalWiki\NeoWiki\Application\Violations\ListedViolation;
use ProfessionalWiki\NeoWiki\Application\Violations\ViolationCursor;
use ProfessionalWiki\NeoWiki\Application\Violations\ViolationList;
use ProfessionalWiki\NeoWiki\Application\Violations\ViolationQuery;
use ProfessionalWiki\NeoWiki\Domain\Page\PageId;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\TextProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyCore;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinitions;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyName;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaReferenceResolver;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectId;
use ProfessionalWiki\NeoWiki\Domain\Validation\Severity;
use ProfessionalWiki\NeoWiki\Domain\Validation\SubjectViolation;
use ProfessionalWiki\NeoWiki\Domain\Validation\Violation;
use ProfessionalWiki\NeoWiki\Persistence\MediaWiki\DatabaseViolationIndex;
use ProfessionalWiki\NeoWiki\Persistence\MediaWiki\DatabaseViolationLookup;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSchema;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSources;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubject;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\InMemorySchemaLookup;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\SelectivePageReadAuthorizer;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\StubPageReadAuthorizer;

/**
 * Needs the integration base for the pages whose saves fill the Subject index the listing joins, and the database
 * for the Violation rows it reads.
 *
 * @covers \ProfessionalWiki\NeoWiki\Persistence\MediaWiki\DatabaseViolationLookup
 * @covers \ProfessionalWiki\NeoWiki\Persistence\MediaWiki\SubjectSearchCondition
 * @group Database
 */
class DatabaseViolationLookupTest extends NeoWikiIntegrationTestCase {

	private const string ADA = 's1aada111111111';
	private const string GRACE = 's1bgrace1111111';
	private const string HEDY = 's1chedy11111111';
	private const string ACME = 's1dacme11111111';

	public function testListsTheViolationsPageByPageInTheOrderRecorded(): void {
		$adaPage = $this->savePage( 'Ada Lovelace', self::ADA, 'Person' );
		$gracePage = $this->savePage( 'Grace Hopper', self::GRACE, 'Person' );
		$this->record( $gracePage, $this->missing( self::GRACE, 'Born' ) );
		$this->record( $adaPage, $this->missing( self::ADA, 'Born' ), $this->missing( self::ADA, 'Name' ) );

		$this->assertSame(
			[ [ self::ADA, 'Born' ], [ self::ADA, 'Name' ], [ self::GRACE, 'Born' ] ],
			$this->subjectsAndProperties( $this->listing() )
		);
	}

	public function testAListedViolationNamesItsSubjectAndSaysWhatIsWrong(): void {
		$pageId = $this->savePage( 'Ada Lovelace', self::ADA, 'Person' );
		$this->record( $pageId, $this->missing( self::ADA, 'Born' ) );

		$violation = $this->listing()->violations[0];

		$this->assertSame(
			[ 'Ada Lovelace', 'Person', 'Ada Lovelace', 'Born', 'required', Severity::Error, [] ],
			[
				$violation->subject->displayName,
				$violation->subject->schemaName,
				$violation->subject->pageTitle,
				$violation->propertyName,
				$violation->code,
				$violation->severity,
				$violation->args,
			]
		);
	}

	public function testListsOnlyTheViolationsOfSubjectsOfTheSchemaAskedFor(): void {
		$this->record( $this->savePage( 'Ada Lovelace', self::ADA, 'Person' ), $this->missing( self::ADA, 'Born' ) );
		$this->record( $this->savePage( 'Acme', self::ACME, 'Company' ), $this->missing( self::ACME, 'Founded', 'Company' ) );
		$this->record( $this->savePage( 'Grace Hopper', self::GRACE, 'Person' ), $this->missing( self::GRACE, 'Born' ) );

		$this->assertSame(
			[ [ self::ACME, 'Founded' ] ],
			$this->subjectsAndProperties( $this->listing( schema: 'Company' ) )
		);
	}

	public function testListsOnlyTheViolationsOfTheSeverityAskedFor(): void {
		$pageId = $this->savePage( 'Ada Lovelace', self::ADA, 'Person' );
		$this->record(
			$pageId,
			$this->missing( self::ADA, 'Born' ),
			$this->notFound( self::ADA, 'Employer', self::ACME ),
			$this->missing( self::ADA, 'Name' )
		);

		$this->assertSame(
			[ [ self::ADA, 'Employer' ] ],
			$this->subjectsAndProperties( $this->listing( severity: Severity::Warning ) )
		);
	}

	public function testListsOnlyTheViolationsOfSubjectsMatchingTheSearch(): void {
		$this->record( $this->savePage( 'Ada Lovelace', self::ADA, 'Person' ), $this->missing( self::ADA, 'Born' ) );
		$this->record( $this->savePage( 'Grace Hopper', self::GRACE, 'Person' ), $this->missing( self::GRACE, 'Born' ) );
		$this->record( $this->savePage( 'Hedy Lamarr', self::HEDY, 'Person' ), $this->missing( self::HEDY, 'Born' ) );

		$this->assertSame(
			[ [ self::GRACE, 'Born' ] ],
			$this->subjectsAndProperties( $this->listing( search: 'hopper' ) )
		);
	}

	public function testAFullPageOfViolationsLeadsOnToTheRest(): void {
		$pageId = $this->savePage( 'Ada Lovelace', self::ADA, 'Person' );
		$this->record( $pageId, $this->missing( self::ADA, 'Born' ), $this->missing( self::ADA, 'Name' ) );
		$this->record( $this->savePage( 'Grace Hopper', self::GRACE, 'Person' ), $this->missing( self::GRACE, 'Born' ) );

		$firstPage = $this->listing( limit: 2 );

		$this->assertSame(
			[ [ self::GRACE, 'Born' ] ],
			$this->subjectsAndProperties( $this->listing( after: $firstPage->nextCursor ) )
		);
	}

	public function testTheLastViolationsLeadNowhere(): void {
		$this->record( $this->savePage( 'Ada Lovelace', self::ADA, 'Person' ), $this->missing( self::ADA, 'Born' ) );

		$this->assertNull( $this->listing( limit: 1 )->nextCursor );
	}

	public function testLeavesOutTheViolationsOnPagesTheReaderMayNotRead(): void {
		$adaPage = $this->savePage( 'Ada Lovelace', self::ADA, 'Person' );
		$gracePage = $this->savePage( 'Grace Hopper', self::GRACE, 'Person' );
		$hedyPage = $this->savePage( 'Hedy Lamarr', self::HEDY, 'Person' );
		$this->record( $adaPage, $this->missing( self::ADA, 'Born' ) );
		$this->record( $gracePage, $this->missing( self::GRACE, 'Born' ) );
		$this->record( $hedyPage, $this->missing( self::HEDY, 'Born' ) );

		$this->assertSame(
			[ [ self::ADA, 'Born' ], [ self::HEDY, 'Born' ] ],
			$this->subjectsAndProperties( $this->listing( readAuthorizer: new SelectivePageReadAuthorizer( [ $gracePage ] ) ) )
		);
	}

	public function testLeavesOutTheViolationsOfSubjectsThePageNoLongerPublishes(): void {
		$pageId = $this->savePage( 'Ada Lovelace', self::ADA, 'Person' );
		$this->record( $pageId, $this->missing( self::ADA, 'Born' ), $this->missing( self::GRACE, 'Born' ) );

		$this->assertSame( [ [ self::ADA, 'Born' ] ], $this->subjectsAndProperties( $this->listing() ) );
	}

	public function testLeavesOutTheViolationsOfASubjectThatMovedToAnotherPage(): void {
		$this->savePage( 'Ada Lovelace', self::ADA, 'Person' );
		$this->record( $this->savePage( 'Grace Hopper', self::GRACE, 'Person' ), $this->missing( self::ADA, 'Born' ) );

		$this->assertSame( [], $this->listing()->violations );
	}

	public function testCarriesTheLabelsOfTheProperty(): void {
		$this->record( $this->savePage( 'Ada Lovelace', self::ADA, 'Person' ), $this->missing( self::ADA, 'Born' ) );

		$listing = $this->listing( schemaResolver: TestSources::newSchemaResolver( new InMemorySchemaLookup(
			TestSchema::build(
				name: 'Person',
				properties: new PropertyDefinitions( [ 'Born' => new TextProperty(
					new PropertyCore( description: '', required: true, default: null, labels: [ 'de' => 'Geboren' ] ),
					multiple: false,
					uniqueItems: false,
					minLength: null,
					maxLength: null
				) ] )
			)
		) ) );

		$this->assertSame( [ 'de' => 'Geboren' ], $listing->violations[0]->propertyLabels );
	}

	private function savePage( string $pageName, string $subjectId, string $schemaName ): int {
		$revision = $this->createPageWithSubjects(
			$pageName,
			TestSubject::build( id: $subjectId, label: $pageName, schemaName: new SchemaName( $schemaName ) )
		);
		$this->assertNotNull( $revision );

		return $revision->getPageId();
	}

	private function record( int $pageId, SubjectViolation ...$violations ): void {
		( new DatabaseViolationIndex( $this->getDb() ) )->setViolationsOfPage( new PageId( $pageId ), ...$violations );
	}

	private function missing( string $subjectId, string $propertyName, string $schemaName = 'Person' ): SubjectViolation {
		return new SubjectViolation(
			new SubjectId( $subjectId ),
			$schemaName,
			new Violation( propertyName: new PropertyName( $propertyName ), code: 'required', severity: Severity::Error ),
			null
		);
	}

	private function notFound( string $subjectId, string $propertyName, string $targetId ): SubjectViolation {
		return new SubjectViolation(
			new SubjectId( $subjectId ),
			'Person',
			new Violation(
				propertyName: new PropertyName( $propertyName ),
				code: 'relation-target-not-found',
				args: [ $targetId ],
				valuePartIndex: 0,
				severity: Severity::Warning
			),
			new SubjectId( $targetId )
		);
	}

	private function listing(
		?string $schema = null,
		?Severity $severity = null,
		string $search = '',
		?ViolationCursor $after = null,
		int $limit = 10,
		?PageReadAuthorizer $readAuthorizer = null,
		?SchemaReferenceResolver $schemaResolver = null,
	): ViolationList {
		$lookup = new DatabaseViolationLookup(
			connectionProvider: $this->getServiceContainer()->getConnectionProvider(),
			readAuthorizer: $readAuthorizer ?? new StubPageReadAuthorizer( allowed: true ),
			titleFactory: $this->getServiceContainer()->getTitleFactory(),
			scanBound: 100,
			searchTimeLimit: 0,
			schemaResolver: $schemaResolver ?? TestSources::newSchemaResolver(),
		);

		return $lookup->getViolations( new ViolationQuery(
			schemaName: $schema === null ? null : new SchemaName( $schema ),
			severity: $severity,
			search: $search,
			after: $after,
			limit: $limit,
		) );
	}

	/**
	 * @return list<array{string, ?string}>
	 */
	private function subjectsAndProperties( ViolationList $listing ): array {
		return array_map(
			static fn ( ListedViolation $violation ): array => [ $violation->subject->subjectId, $violation->propertyName ],
			$listing->violations
		);
	}

}
