<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints\REST;

use MediaWiki\Context\RequestContext;
use MediaWiki\MainConfigNames;
use MediaWiki\Rest\RequestData;
use MediaWiki\Rest\Response;
use MediaWiki\Revision\RevisionRecord;
use MediaWiki\Tests\Rest\Handler\HandlerTestTrait;
use ProfessionalWiki\NeoWiki\Domain\Rdf\RdfNamespaces;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\EntryPoints\REST\ExportSchemasRdfsApi;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Tests\Domain\Rdf\ParsedRdf;
use ProfessionalWiki\NeoWiki\Tests\Domain\Rdf\ParsedRdfXml;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\FixedRevisionPolicy;
use Wikimedia\Timestamp\ConvertibleTimestamp;

/**
 * Schemas are pages, so the tests save them in the database.
 *
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\REST\ExportSchemasRdfsApi
 * @group Database
 */
class ExportSchemasRdfsApiTest extends NeoWikiIntegrationTestCase {
	use HandlerTestTrait;

	protected function setUp(): void {
		parent::setUp();

		$this->createSchemaAt( '20200101000000', 'Person', '{"description":"","propertyDefinitions":{"Birth date":{"type":"date"}}}' );
	}

	/**
	 * @param array<string, string> $query
	 * @param array<string, string> $headers
	 */
	private function export( array $query = [], array $headers = [] ): Response {
		return $this->executeHandler(
			new ExportSchemasRdfsApi(),
			new RequestData( [
				'method' => 'GET',
				'queryParams' => $query,
				'headers' => $headers,
			] )
		);
	}

	/**
	 * A triple as ParsedRdf::canonicalQuads() writes it.
	 */
	private static function triple( string $subject, string $predicate, string $object ): string {
		return implode( "\t", [ $subject, $predicate, $object, '' ] );
	}

	private function domainTripleOf( string $schemaName, string $propertyName ): string {
		$ns = NeoWikiExtension::getInstance()->getRdfNamespaces();

		return self::triple(
			$ns->property( new SchemaName( $schemaName ), $propertyName )->value,
			RdfNamespaces::RDFS . 'domain',
			$ns->schemaClass( new SchemaName( $schemaName ) )->value
		);
	}

	/**
	 * @return list<string>
	 */
	private function exportedTriples(): array {
		return ParsedRdf::canonicalQuads( $this->export()->getBody()->getContents() );
	}

	private function ontologyTriple( string $predicate, string $object ): string {
		return self::triple( NeoWikiExtension::getInstance()->getRdfNamespaces()->schemaOntology()->value, $predicate, $object );
	}

	private function versionTriple( string $version ): string {
		return $this->ontologyTriple( RdfNamespaces::OWL . 'versionInfo', '"' . $version . '"' );
	}

	private function createSchemaAt( string $timestamp, string $name, string $json ): ?RevisionRecord {
		ConvertibleTimestamp::setFakeTime( $timestamp );

		return $this->createSchema( $name, $json );
	}

	private function denyReadingSchema( string $name ): void {
		RequestContext::getMain()->setUser( $this->getTestUser()->getUser() );
		$this->setTemporaryHook(
			'getUserPermissionsErrors',
			static function ( $title, $user, $action, &$result ) use ( $name ): bool {
				if ( $action === 'read' && $title->getDBkey() === $name ) {
					$result = [ 'badaccess-group0' ];
					return false;
				}
				return true;
			}
		);
	}

	public function testExportsTheSchemasAsTurtleByDefault(): void {
		$response = $this->export();

		$this->assertSame( 200, $response->getStatusCode() );
		$this->assertSame( 'text/turtle; charset=utf-8', $response->getHeaderLine( 'Content-Type' ) );
		$this->assertContains(
			$this->domainTripleOf( 'Person', 'Birth date' ),
			ParsedRdf::canonicalQuads( $response->getBody()->getContents() )
		);
	}

	public function testFormatParameterSelectsRdfXml(): void {
		$response = $this->export( query: [ 'format' => 'rdfxml' ] );

		$this->assertSame( 'application/rdf+xml; charset=utf-8', $response->getHeaderLine( 'Content-Type' ) );
		$this->assertContains(
			$this->domainTripleOf( 'Person', 'Birth date' ),
			ParsedRdfXml::canonicalTriples( $response->getBody()->getContents() )
		);
	}

	/**
	 * @dataProvider negotiationProvider
	 * @param array<string, string> $query
	 * @param array<string, string> $headers
	 */
	public function testPicksTheSerialization( array $query, array $headers, string $contentType ): void {
		$this->assertSame( $contentType, $this->export( $query, $headers )->getHeaderLine( 'Content-Type' ) );
	}

	public static function negotiationProvider(): iterable {
		yield 'Accept naming RDF/XML' => [ [], [ 'Accept' => 'application/rdf+xml' ], 'application/rdf+xml; charset=utf-8' ];
		yield 'Accept naming both' => [ [], [ 'Accept' => 'application/rdf+xml, text/turtle' ], 'text/turtle; charset=utf-8' ];
		yield 'format over Accept' => [ [ 'format' => 'turtle' ], [ 'Accept' => 'application/rdf+xml' ], 'text/turtle; charset=utf-8' ];
	}

	public function testExportVariesOnAcceptWhenTheHeaderPicksTheSerialization(): void {
		$this->assertSame( 'Accept', $this->export()->getHeaderLine( 'Vary' ) );
	}

	public function testExportDoesNotVaryWhenTheFormatParameterFixesTheSerialization(): void {
		$this->assertSame( '', $this->export( query: [ 'format' => 'turtle' ] )->getHeaderLine( 'Vary' ) );
	}

	/**
	 * @dataProvider downloadNameProvider
	 */
	public function testNamesTheDownloadAfterItsFormat( string $format, string $disposition ): void {
		$this->assertSame( $disposition, $this->export( query: [ 'format' => $format ] )->getHeaderLine( 'Content-Disposition' ) );
	}

	public static function downloadNameProvider(): iterable {
		yield 'Turtle' => [ 'turtle', 'inline; filename="schemas.ttl"' ];
		yield 'RDF/XML' => [ 'rdfxml', 'inline; filename="schemas.rdf"' ];
	}

	public function testExportsTheSchemasPastAPageWhoseTitleNamesNoSchema(): void {
		// A reserved title can be neither saved nor moved to, but an import can still leave one in the namespace.
		$this->createSchema( 'Placeholder' );
		$this->getDb()->newUpdateQueryBuilder()
			->update( 'page' )
			->set( [ 'page_title' => 'Subject' ] )
			->where( [ 'page_namespace' => NeoWikiExtension::NS_SCHEMA, 'page_title' => 'Placeholder' ] )
			->caller( __METHOD__ )
			->execute();
		$this->createSchema( 'Venue', '{"description":"","propertyDefinitions":{"City":{"type":"text"}}}' );

		$triples = $this->exportedTriples();

		$this->assertContains( $this->domainTripleOf( 'Person', 'Birth date' ), $triples );
		$this->assertContains( $this->domainTripleOf( 'Venue', 'City' ), $triples );
	}

	public function testLeavesOutSchemasTheCallerMayNotRead(): void {
		$this->createSchema( 'Secret', '{"description":"","propertyDefinitions":{"Code":{"type":"text"}}}' );
		$this->denyReadingSchema( 'Secret' );

		$triples = $this->exportedTriples();

		$this->assertContains( $this->domainTripleOf( 'Person', 'Birth date' ), $triples );
		$this->assertNotContains( $this->domainTripleOf( 'Secret', 'Code' ), $triples );
	}

	public function testNamesTheOntologyAfterTheWiki(): void {
		$this->overrideConfigValue( MainConfigNames::Sitename, 'Example Wiki' );

		$this->assertContains( $this->ontologyTriple( RdfNamespaces::RDFS . 'label', '"Example Wiki"' ), $this->exportedTriples() );
	}

	public function testLicensesTheOntologyUnderTheWikisLicence(): void {
		$this->overrideConfigValue( MainConfigNames::RightsUrl, 'https://creativecommons.org/licenses/by/4.0/' );

		$this->assertContains(
			$this->ontologyTriple( RdfNamespaces::DCTERMS . 'license', 'https://creativecommons.org/licenses/by/4.0/' ),
			$this->exportedTriples()
		);
	}

	/**
	 * @dataProvider blankRightsUrlProvider
	 */
	public function testBlankRightsUrlNamesNoLicence( string $rightsUrl ): void {
		$this->overrideConfigValue( MainConfigNames::RightsUrl, $rightsUrl );

		$this->assertStringNotContainsString( RdfNamespaces::DCTERMS . 'license', implode( "\n", $this->exportedTriples() ) );
	}

	public static function blankRightsUrlProvider(): iterable {
		yield 'empty, as the installer writes it' => [ '' ];
		yield 'whitespace' => [ ' ' ];
	}

	public function testDescriptionsAreInTheWikisContentLanguageAsABcp47Tag(): void {
		$this->overrideConfigValue( MainConfigNames::LanguageCode, 'sr-ec' );
		$this->createSchema( 'Venue', '{"description":"Место","propertyDefinitions":{}}' );

		$this->assertContains(
			self::triple(
				NeoWikiExtension::getInstance()->getRdfNamespaces()->schemaClass( new SchemaName( 'Venue' ) )->value,
				RdfNamespaces::RDFS . 'comment',
				'"Место"@sr-cyrl'
			),
			$this->exportedTriples()
		);
	}

	public function testDescribesTheOntologyWhenTheCallerMayReadNoSchema(): void {
		$this->denyReadingSchema( 'Person' );

		$this->assertContains(
			$this->ontologyTriple( RdfNamespaces::RDF . 'type', RdfNamespaces::OWL . 'Ontology' ),
			$this->exportedTriples()
		);
	}

	public function testVersionsTheOntologyByTheLatestSchemaEdit(): void {
		$this->createSchemaAt( '20300101000000', 'Venue', '{"description":"","propertyDefinitions":{}}' );
		$this->createSchemaAt( '20290101000000', 'Museum', '{"description":"","propertyDefinitions":{}}' );

		$this->assertContains( $this->versionTriple( '2030-01-01T00:00:00Z' ), $this->exportedTriples() );
	}

	public function testEditToASchemaTheCallerMayNotReadDoesNotVersionTheOntology(): void {
		$this->createSchemaAt( '20290101000000', 'Venue', '{"description":"","propertyDefinitions":{}}' );
		$this->createSchemaAt( '20300101000000', 'Secret', '{"description":"","propertyDefinitions":{}}' );
		$this->denyReadingSchema( 'Secret' );

		$this->assertContains( $this->versionTriple( '2029-01-01T00:00:00Z' ), $this->exportedTriples() );
	}

	public function testVersionsTheOntologyByTheRevisionASchemaPublishes(): void {
		$published = $this->createSchemaAt( '20290101000000', 'Venue', '{"description":"","propertyDefinitions":{}}' );
		$this->createSchemaAt( '20300101000000', 'Venue', '{"description":"Draft","propertyDefinitions":{}}' );
		$this->registerRevisionPolicy( FixedRevisionPolicy::publishing( $published ) );

		$this->assertContains( $this->versionTriple( '2029-01-01T00:00:00Z' ), $this->exportedTriples() );
	}

	public function testDeclaresNoNamespaceOfSubjectData(): void {
		$this->assertStringNotContainsString(
			NeoWikiExtension::getInstance()->getRdfNamespaces()->subjectIriBase(),
			$this->export()->getBody()->getContents()
		);
	}

}
