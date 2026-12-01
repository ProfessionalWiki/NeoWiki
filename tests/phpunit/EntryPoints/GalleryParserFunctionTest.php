<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints;

use MediaWiki\Language\RawMessage;
use MediaWiki\Parser\Parser;
use MediaWiki\Parser\ParserOutput;
use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Domain\Rdf\RdfNamespaces;
use ProfessionalWiki\NeoWiki\Domain\Rdf\SparqlPrefixes;
use ProfessionalWiki\NeoWiki\EntryPoints\GalleryParserFunction;

/**
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\GalleryParserFunction
 */
class GalleryParserFunctionTest extends TestCase {

	private const string QUERY = 'SELECT ?item ?title ?image WHERE { ?item Artwork:Image ?image ; rdfs:label ?title }';

	private ParserOutput $parserOutput;

	protected function setUp(): void {
		$this->parserOutput = new ParserOutput();
	}

	public function testEmitsAGalleryPlaceholderAsHtml(): void {
		$result = $this->callGallery( self::QUERY );

		$this->assertIsArray( $result );
		$this->assertTrue( $result['isHTML'] );
		$this->assertTrue( $result['noparse'] );
		$this->assertStringContainsString( 'class="ext-neowiki-gallery"', $result[0] );
	}

	public function testThePlaceholderCarriesTheQueryWithItsPrefixesDeclared(): void {
		$query = $this->placeholderQuery( $this->callGallery( self::QUERY ) );

		$this->assertStringContainsString( 'PREFIX Artwork: <https://wiki.example/prop/Artwork/>', $query );
		$this->assertStringEndsWith( self::QUERY, $query );
	}

	public function testKeepsAPipeThatSplitTheQueryIntoArguments(): void {
		$query = $this->placeholderQuery(
			$this->callGallery( 'SELECT ?item WHERE { ?item rdfs:label', 'skos:prefLabel ?title }' )
		);

		$this->assertStringEndsWith( 'SELECT ?item WHERE { ?item rdfs:label|skos:prefLabel ?title }', $query );
	}

	public function testKeepsAnEqualsSignInTheQuery(): void {
		$query = $this->placeholderQuery( $this->callGallery( 'SELECT ?item WHERE { ?item Artwork:Year ?y FILTER( ?y = 1658 ) }' ) );

		$this->assertStringEndsWith( 'FILTER( ?y = 1658 ) }', $query );
	}

	public function testEscapesTheQueryInTheAttribute(): void {
		$result = $this->callGallery( 'SELECT ?item WHERE { ?item rdfs:label "a<b>&\"c" }' );

		$this->assertStringNotContainsString( '<b>', $result[0] );
		$this->assertStringEndsWith( 'SELECT ?item WHERE { ?item rdfs:label "a<b>&\"c" }', $this->placeholderQuery( $result ) );
	}

	public function testRendersAnErrorForAnEmptyQuery(): void {
		$result = $this->callGallery( '   ' );

		$this->assertIsString( $result );
		$this->assertStringContainsString( 'class="error"', $result );
		$this->assertStringContainsString( 'neowiki-gallery-error-empty-query', $result );
	}

	public function testLoadsTheFrontend(): void {
		$this->callGallery( self::QUERY );

		$this->assertContains( 'ext.neowiki', $this->parserOutput->getModules() );
		$this->assertContains( 'ext.neowiki.styles', $this->parserOutput->getModuleStyles() );
	}

	public function testCarriesTheThumbnailSizeGivenAsNamedArgument(): void {
		$result = $this->callGallery( self::QUERY, 'size=200' );

		$this->assertSame( '200', $this->placeholderAttribute( $result, 'data-mw-neowiki-gallery-size' ) );
		$this->assertStringEndsWith( self::QUERY, $this->placeholderQuery( $result ) );
	}

	public function testTakesTheSizeWhereverItStands(): void {
		$result = $this->callGallery( ' size = 120 ', self::QUERY );

		$this->assertSame( '120', $this->placeholderAttribute( $result, 'data-mw-neowiki-gallery-size' ) );
		$this->assertStringEndsWith( self::QUERY, $this->placeholderQuery( $result ) );
	}

	public function testTakesAnEmptySizeAsTheDefault(): void {
		$result = $this->callGallery( self::QUERY, 'size=' );

		$this->assertSame( '', $this->placeholderAttribute( $result, 'data-mw-neowiki-gallery-size' ) );
		$this->assertStringEndsWith( self::QUERY, $this->placeholderQuery( $result ) );
	}

	public function testAcceptsAPixelUnitOnTheSize(): void {
		$result = $this->callGallery( self::QUERY, 'size=240px' );

		$this->assertSame( '240', $this->placeholderAttribute( $result, 'data-mw-neowiki-gallery-size' ) );
	}

	/**
	 * @dataProvider invalidSizeProvider
	 */
	public function testRendersAnErrorForAnInvalidSize( string $size ): void {
		$result = $this->callGallery( self::QUERY, 'size=' . $size );

		$this->assertIsString( $result );
		$this->assertStringContainsString( 'neowiki-gallery-error-invalid-size', $result );
	}

	public static function invalidSizeProvider(): iterable {
		yield 'not a number' => [ 'large' ];
		yield 'below the minimum' => [ '49' ];
		yield 'above the maximum' => [ '1001' ];
		yield 'a fraction' => [ '120.5' ];
	}

	/**
	 * @return string|array{0: string, noparse: true, isHTML: true}
	 */
	private function callGallery( string ...$args ): string|array {
		return ( new GalleryParserFunction( new SparqlPrefixes( new RdfNamespaces( 'https://wiki.example' ) ) ) )
			->handle( $this->newParser(), ...$args );
	}

	private function newParser(): Parser {
		$parser = $this->createStub( Parser::class );
		$parser->method( 'getOutput' )->willReturn( $this->parserOutput );
		$parser->method( 'msg' )->willReturnCallback(
			static fn ( string $key, ...$params ) => new RawMessage( $key, $params )
		);

		return $parser;
	}

	/**
	 * @param string|array{0: string, noparse: true, isHTML: true} $result
	 */
	private function placeholderQuery( string|array $result ): string {
		return $this->placeholderAttribute( $result, 'data-mw-neowiki-gallery-query' );
	}

	/**
	 * @param string|array{0: string, noparse: true, isHTML: true} $result
	 */
	private function placeholderAttribute( string|array $result, string $name ): string {
		$this->assertIsArray( $result );

		$document = new \DOMDocument();
		$document->loadHTML( '<?xml encoding="utf-8"?>' . $result[0] );
		$element = $document->getElementsByTagName( 'div' )->item( 0 );
		$this->assertNotNull( $element );

		return $element->getAttribute( $name );
	}

}
