<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints;

use MediaWiki\Extension\Scribunto\ScribuntoContent;
use MediaWiki\Parser\ParserOptions;
use MediaWiki\Parser\ParserOutput;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;
use ProfessionalWiki\NeoWiki\Tests\ParseTimePermissionFixtures;

/**
 * A page whose parse runs a graph query is marked with the `neowiki_graph_query` page property, so that
 * a change to a Graph Store can purge it, and so admins can list such pages on Special:PagesWithProp.
 *
 * The parses run as an anonymous user without the query right: the save-time parse of a page runs as
 * one, so a page has to be marked even where its queries are refused. That also keeps every query
 * here from reaching a store.
 *
 * Needs the integration base for the real parser, the parser functions and Lua library as registered,
 * and the module page the Lua functions run from.
 *
 * @covers \ProfessionalWiki\NeoWiki\Infrastructure\ParserPageDependencyRecorder
 * @covers \ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Neo4jPlugin
 * @covers \ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Application\Neo4jQueryService
 * @covers \ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\SparqlPlugin
 * @covers \ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\Application\SparqlQueryService
 * @group Database
 */
class GraphQueryPageMarkingTest extends NeoWikiIntegrationTestCase {

	use ParseTimePermissionFixtures;

	private const string PARSED_PAGE = 'GraphQueryPageMarkingTestParsedPage';
	private const string MODULE = 'GraphQueryPageMarkingTest';

	private const string MODULE_CODE = "local nw = require( 'mw.neowiki' )\n"
		. "local p = {}\n"
		. "function p.cypher() nw.query( 'RETURN 1 AS n' ) end\n"
		. "function p.sparql() nw.sparqlQuery( 'SELECT * WHERE { ?s ?p ?o }' ) end\n"
		. "function p.getValue() nw.getValue( 'Motto' ) end\n"
		. 'return p';

	protected function setUp(): void {
		parent::setUp();

		$this->configureAnUnreachableSparqlStore();
		$this->grantTheQueryRightToSysopsOnly();
	}

	private function parse( string $wikitext ): ParserOutput {
		return $this->parserOutputOn( self::PARSED_PAGE, $wikitext, ParserOptions::newFromAnon() );
	}

	private function saveModule(): void {
		$this->markTestSkippedIfExtensionNotLoaded( 'Scribunto' );
		$this->editPage( Title::makeTitle( NS_MODULE, self::MODULE ), new ScribuntoContent( self::MODULE_CODE ) );
	}

	private function invocation( string $function ): string {
		return '{{#invoke:' . self::MODULE . '|' . $function . '}}';
	}

	private function isMarked( ParserOutput $output ): bool {
		return $output->getPageProperty( 'neowiki_graph_query' ) !== null;
	}

	public function testRunningCypherRawMarksThePage(): void {
		$this->assertTrue( $this->isMarked( $this->parse( '{{#cypher_raw: RETURN 1 AS n }}' ) ) );
	}

	public function testRunningSparqlRawMarksThePage(): void {
		$this->assertTrue( $this->isMarked( $this->parse( '{{#sparql_raw: SELECT * WHERE { ?s ?p ?o } }}' ) ) );
	}

	public function testRunningACypherQueryFromLuaMarksThePage(): void {
		$this->saveModule();

		$this->assertTrue( $this->isMarked( $this->parse( $this->invocation( 'cypher' ) ) ) );
	}

	public function testRunningASparqlQueryFromLuaMarksThePage(): void {
		$this->saveModule();

		$this->assertTrue( $this->isMarked( $this->parse( $this->invocation( 'sparql' ) ) ) );
	}

	public function testUsingTheLuaLibraryWithoutQueryingDoesNotMarkThePage(): void {
		$this->saveModule();

		$this->assertFalse( $this->isMarked( $this->parse( $this->invocation( 'getValue' ) ) ) );
	}

}
