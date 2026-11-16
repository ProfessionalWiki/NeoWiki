<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints\REST;

use MediaWiki\Deferred\DeferredUpdates;
use MediaWiki\Rest\HttpException;
use MediaWiki\Rest\RequestData;
use MediaWiki\Tests\Rest\Handler\HandlerTestTrait;
use ProfessionalWiki\NeoWiki\Application\SubjectSummaries\SubjectSummarySearchTimeoutException;
use ProfessionalWiki\NeoWiki\Application\Violations\ViolationList;
use ProfessionalWiki\NeoWiki\Application\Violations\ViolationLookup;
use ProfessionalWiki\NeoWiki\Application\Violations\ViolationQuery;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\EntryPoints\REST\GetViolationsApi;
use ProfessionalWiki\NeoWiki\Infrastructure\AuthorityBasedRawQueryAuthorizer;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubject;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;

/**
 * Needs the integration base class for the pages whose saves queue the checks, and the database the list is read
 * from.
 *
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\REST\GetViolationsApi
 * @covers \ProfessionalWiki\NeoWiki\Presentation\ListedViolationSerializer
 * @covers \ProfessionalWiki\NeoWiki\Application\Violations\ViolationCursor
 * @group Database
 */
class GetViolationsApiTest extends NeoWikiIntegrationTestCase {

	use HandlerTestTrait;

	private const string ADA = 's1aada111111111';
	private const string GRACE = 's1bgrace1111111';

	protected function setUp(): void {
		parent::setUp();

		$this->createSchema( 'Person', '{"propertyDefinitions":{"Name":{"type":"text","required":true,"labels":{"de":"Name"}},'
			. '"Employer":{"type":"relation","targetSchemas":["Company"]}}}' );
	}

	public function testListsEachViolationWithItsSubject(): void {
		$this->savePerson( 'Ada Lovelace', self::ADA );

		$this->assertSame(
			[
				'subject' => [
					'id' => self::ADA,
					'displayName' => 'Ada Lovelace',
					'displayNameIsGenerated' => false,
					'schema' => 'Person',
					'pageId' => $this->pageIdOf( 'Ada Lovelace' ),
					'pageTitle' => 'Ada Lovelace',
				],
				'propertyName' => 'Name',
				'propertyLabels' => [ 'de' => 'Name' ],
				'code' => 'required',
				'args' => [],
				'severity' => 'warning',
			],
			$this->withoutEditTime( $this->get( [] )['violations'][0] )
		);
	}

	public function testFollowingTheCursorWalksAllViolations(): void {
		$this->savePerson( 'Ada Lovelace', self::ADA );
		$this->savePerson( 'Grace Hopper', self::GRACE );

		$first = $this->get( [ 'limit' => '1' ] );
		$second = $this->get( [ 'limit' => '1', 'cursor' => $first['nextCursor'] ] );

		$this->assertSame(
			[ [ self::ADA ], [ self::GRACE ], null ],
			[ $this->subjectIdsIn( $first ), $this->subjectIdsIn( $second ), $second['nextCursor'] ]
		);
	}

	public function testDeniesACallerWithoutTheQueryRight(): void {
		$response = $this->executeHandler(
			NeoWikiExtension::newGetViolationsApi(),
			new RequestData( [ 'method' => 'GET' ] ),
			authority: $this->mockAnonAuthorityWithoutPermissions( [ AuthorityBasedRawQueryAuthorizer::RIGHT ] )
		);

		$this->assertSame(
			[ 403, 'permissionDenied' ],
			[ $response->getStatusCode(), json_decode( $response->getBody()->getContents(), true )['errorType'] ]
		);
	}

	public function testListsOnlyTheSchemaAskedFor(): void {
		$this->savePerson( 'Ada Lovelace', self::ADA );

		$this->assertSame( [], $this->get( [ 'schema' => 'Company' ] )['violations'] );
	}

	public function testListsOnlyTheSubjectsMatchingTheSearch(): void {
		$this->savePerson( 'Ada Lovelace', self::ADA );
		$this->savePerson( 'Grace Hopper', self::GRACE );

		$this->assertSame( [ self::GRACE ], $this->subjectIdsIn( $this->get( [ 'search' => ' hopper ' ] ) ) );
	}

	public function testListsOnlyTheSeverityAskedFor(): void {
		$this->savePerson( 'Ada Lovelace', self::ADA );

		$this->assertSame( [], $this->get( [ 'severity' => 'error' ] )['violations'] );
	}

	public function testRejectsAnUnknownSeverity(): void {
		$this->expectException( HttpException::class );

		$this->get( [ 'severity' => 'fatal' ] );
	}

	public function testRejectsAMalformedCursor(): void {
		$this->expectException( HttpException::class );

		$this->get( [ 'cursor' => 'not a cursor' ] );
	}

	public function testASchemaNameNoSchemaCanHaveListsNothing(): void {
		$this->savePerson( 'Ada Lovelace', self::ADA );

		$this->assertSame( [], $this->get( [ 'schema' => 'Subject' ] )['violations'] );
	}

	public function testASearchThatRunsTooLongAnswersThatItTimedOut(): void {
		$lookup = new class implements ViolationLookup {
			public function getViolations( ViolationQuery $query ): ViolationList {
				throw new SubjectSummarySearchTimeoutException();
			}
		};

		$response = $this->executeHandler(
			new GetViolationsApi( $lookup ),
			new RequestData( [ 'method' => 'GET', 'queryParams' => [ 'search' => 'Ada' ] ] )
		);

		$this->assertSame(
			[ 503, 'searchTimeout' ],
			[ $response->getStatusCode(), json_decode( $response->getBody()->getContents(), true )['errorType'] ]
		);
	}

	private function savePerson( string $pageName, string $subjectId ): void {
		$this->createPageWithSubjects(
			$pageName,
			TestSubject::build( id: $subjectId, label: $pageName, schemaName: new SchemaName( 'Person' ) )
		);

		DeferredUpdates::doUpdates();
		$this->runJobs( [ 'minJobs' => 0 ] );
	}

	private function pageIdOf( string $pageName ): int {
		return $this->getServiceContainer()->getTitleFactory()->newFromText( $pageName )->getArticleID();
	}

	private function withoutEditTime( array $violation ): array {
		unset( $violation['subject']['lastEdited'] );

		return $violation;
	}

	/**
	 * @return string[]
	 */
	private function subjectIdsIn( array $response ): array {
		return array_map( static fn ( array $violation ): string => $violation['subject']['id'], $response['violations'] );
	}

	private function get( array $queryParams ): array {
		return json_decode( $this->executeHandler(
			NeoWikiExtension::newGetViolationsApi(),
			new RequestData( [ 'method' => 'GET', 'queryParams' => $queryParams ] )
		)->getBody()->getContents(), true );
	}

}
