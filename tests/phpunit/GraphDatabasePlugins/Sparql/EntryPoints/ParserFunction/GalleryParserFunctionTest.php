<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\GraphDatabasePlugins\Sparql\EntryPoints\ParserFunction;

use DOMDocument;
use DOMElement;
use DOMXPath;
use MediaWiki\Html\TemplateParser;
use MediaWiki\Parser\Parser;
use MediaWiki\Parser\ParserOptions;
use MediaWiki\Parser\ParserOutput;
use MediaWiki\Title\Title;
use MediaWikiIntegrationTestCase;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\Application\Exception\SparqlQueryFailedException;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\Application\SparqlQueryLimits;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\Application\SparqlQueryService;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\EntryPoints\ParserFunction\GalleryParserFunction;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\FakeSparqlQueryEndpoint;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\StubRawQueryAuthorizer;

/**
 * Parses real wikitext: the parser splits the arguments at "|", owns the <nowiki> strip markers and collects the module
 * styles.
 *
 * @covers \ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\EntryPoints\ParserFunction\GalleryParserFunction
 * @group Database
 */
class GalleryParserFunctionTest extends MediaWikiIntegrationTestCase {

	private const string SUBJECT_IRI_BASE = 'https://wiki.example/entity/';
	private const string IMAGE_SOURCE = 'https://images.example/';
	private const string QUERY = 'SELECT ?title ?image WHERE { ?item <https://wiki.example/prop/Artwork/Image> ?image }';
	private const string TITLES = '//*[contains(@class, "ext-neowiki-gallery__title")]';

	private FakeSparqlQueryEndpoint $endpoint;
	private ParserOptions $parserOptions;
	private ParserOutput $parserOutput;

	protected function setUp(): void {
		parent::setUp();

		$this->parserOptions = ParserOptions::newFromAnon();
		$this->parserOptions->setOption( 'allowExternalImagesFrom', [ self::IMAGE_SOURCE ] );
		$this->parserOptions->setTargetLanguage( $this->getServiceContainer()->getLanguageFactory()->getLanguage( 'qqx' ) );
		$this->answering( [ 'title', 'image' ] );
	}

	public function testShowsTheImageOfEachRow(): void {
		$this->answering(
			[ 'title', 'image' ],
			[ 'title' => 'The Milkmaid', 'image' => self::IMAGE_SOURCE . 'milkmaid.jpg' ],
			[ 'title' => 'The Night Watch', 'image' => self::IMAGE_SOURCE . 'night-watch.jpg' ],
		);

		$this->assertSame(
			[ self::IMAGE_SOURCE . 'milkmaid.jpg', self::IMAGE_SOURCE . 'night-watch.jpg' ],
			$this->attributeValues( $this->galleryOf( self::QUERY ), '//img', 'src' )
		);
	}

	public function testGivesEachImageItsTitleAsAlternativeText(): void {
		$this->answering( [ 'title', 'image' ], [ 'title' => 'The Milkmaid', 'image' => self::IMAGE_SOURCE . 'milkmaid.jpg' ] );

		$this->assertSame( [ 'The Milkmaid' ], $this->attributeValues( $this->galleryOf( self::QUERY ), '//img', 'alt' ) );
	}

	public function testLinksTitleAndImageToThePageTheRowNames(): void {
		$this->answering(
			[ 'title', 'image', 'page' ],
			[ 'title' => 'The Milkmaid', 'image' => self::IMAGE_SOURCE . 'milkmaid.jpg', 'page' => 'The Milkmaid' ],
		);

		$pageUrl = Title::newFromText( 'The Milkmaid' )->getLocalURL();

		$this->assertSame( [ $pageUrl, $pageUrl ], $this->attributeValues( $this->galleryOf( self::QUERY ), '//a', 'href' ) );
	}

	public function testLinksToTheSubjectOfTheRowWhenItNamesNoPage(): void {
		$this->answering(
			[ 'item', 'title', 'image' ],
			[ 'item' => self::SUBJECT_IRI_BASE . 'sEpfwJLnxyQy6vR', 'title' => 'The Milkmaid', 'image' => self::IMAGE_SOURCE . 'milkmaid.jpg' ],
		);

		$this->assertStringEndsWith(
			'Special:Subject/sEpfwJLnxyQy6vR',
			$this->attributeValues( $this->galleryOf( self::QUERY ), self::TITLES . '/a', 'href' )[0]
		);
	}

	public function testLinksToThePageRatherThanTheSubjectWhenTheRowNamesBoth(): void {
		$this->answering(
			[ 'item', 'title', 'image', 'page' ],
			[
				'item' => self::SUBJECT_IRI_BASE . 'sEpfwJLnxyQy6vR',
				'title' => 'The Milkmaid',
				'image' => self::IMAGE_SOURCE . 'milkmaid.jpg',
				'page' => 'The Milkmaid',
			],
		);

		$this->assertSame(
			[ Title::newFromText( 'The Milkmaid' )->getLocalURL() ],
			$this->attributeValues( $this->galleryOf( self::QUERY ), self::TITLES . '/a', 'href' )
		);
	}

	public function testLeavesTheTitleUnlinkedWhenTheItemIsNoSubjectOfThisWiki(): void {
		$this->answering(
			[ 'item', 'title', 'image' ],
			[ 'item' => 'https://else.example/entity/sEpfwJLnxyQy6vR', 'title' => 'The Milkmaid', 'image' => self::IMAGE_SOURCE . 'milkmaid.jpg' ],
		);

		$this->assertSame( [], $this->attributeValues( $this->galleryOf( self::QUERY ), '//a', 'href' ) );
	}

	public function testShowsTheCaptionBelowTheTitle(): void {
		$this->answering(
			[ 'title', 'image', 'caption' ],
			[ 'title' => 'The Kiss', 'image' => self::IMAGE_SOURCE . 'kiss.jpg', 'caption' => 'Gustav Klimt, 1908' ],
		);

		$this->assertSame(
			[ 'Gustav Klimt, 1908' ],
			$this->texts( $this->galleryOf( self::QUERY ), '//*[contains(@class, "ext-neowiki-gallery__caption")]' )
		);
	}

	public function testLeavesOutRowsWithoutTitleOrImage(): void {
		$this->answering(
			[ 'title', 'image' ],
			[ 'title' => 'Lost Sketch' ],
			[ 'title' => 'The Kiss', 'image' => self::IMAGE_SOURCE . 'kiss.jpg' ],
			[ 'image' => self::IMAGE_SOURCE . 'untitled.jpg' ],
		);

		$this->assertSame(
			[ 'The Kiss' ],
			$this->texts( $this->galleryOf( self::QUERY ), self::TITLES )
		);
	}

	public function testLeavesOutImagesFromSourcesTheWikiDoesNotAllow(): void {
		$this->answering(
			[ 'title', 'image' ],
			[ 'title' => 'Tracker', 'image' => 'https://tracker.example/pixel.gif' ],
			[ 'title' => 'The Kiss', 'image' => self::IMAGE_SOURCE . 'kiss.jpg' ],
		);

		$this->assertSame( [ self::IMAGE_SOURCE . 'kiss.jpg' ], $this->attributeValues( $this->galleryOf( self::QUERY ), '//img', 'src' ) );
	}

	public function testShowsImagesFromAnySourceWhereTheWikiAllowsAllExternalImages(): void {
		$this->parserOptions->setOption( 'allowExternalImagesFrom', '' );
		$this->parserOptions->setOption( 'allowExternalImages', true );
		$this->answering( [ 'title', 'image' ], [ 'title' => 'Elsewhere', 'image' => 'https://elsewhere.example/a.jpg' ] );

		$this->assertSame( [ 'https://elsewhere.example/a.jpg' ], $this->attributeValues( $this->galleryOf( self::QUERY ), '//img', 'src' ) );
	}

	public function testShowsNoImagesFromOtherSitesUnderTheDefaultSettings(): void {
		$this->parserOptions->setOption( 'allowExternalImagesFrom', '' );
		$this->parserOptions->setOption( 'allowExternalImages', false );
		$this->answering( [ 'title', 'image' ], [ 'title' => 'The Kiss', 'image' => self::IMAGE_SOURCE . 'kiss.jpg' ] );

		$this->assertSame( [], $this->attributeValues( $this->galleryOf( self::QUERY ), '//img', 'src' ) );
	}

	public function testShowsNoImagesFromOtherSitesWhenTheAllowedSourcesAreFalse(): void {
		$this->parserOptions->setOption( 'allowExternalImagesFrom', false );
		$this->answering( [ 'title', 'image' ], [ 'title' => 'The Kiss', 'image' => self::IMAGE_SOURCE . 'kiss.jpg' ] );

		$this->assertSame( [], $this->attributeValues( $this->galleryOf( self::QUERY ), '//img', 'src' ) );
	}

	public function testKeepsTheLayoutOfACaptionThatSpansLines(): void {
		$this->answering(
			[ 'title', 'image', 'caption' ],
			[ 'title' => 'The Kiss', 'image' => self::IMAGE_SOURCE . 'kiss.jpg', 'caption' => "Gustav Klimt\n* 1908" ],
		);

		$html = $this->galleryOf( self::QUERY );

		$this->assertSame( [ 'Gustav Klimt * 1908' ], $this->texts( $html, '//*[contains(@class, "ext-neowiki-gallery__caption")]' ) );
		$this->assertSame( [], $this->attributeValues( $html, '//p//img', 'src' ) );
	}

	public function testSaysHowManyImagesTheWikiDoesNotAllow(): void {
		$this->answering(
			[ 'title', 'image' ],
			[ 'title' => 'Tracker', 'image' => 'https://tracker.example/pixel.gif' ],
			[ 'title' => 'The Kiss', 'image' => self::IMAGE_SOURCE . 'kiss.jpg' ],
			[ 'title' => 'Elsewhere', 'image' => 'https://elsewhere.example/a.jpg' ],
		);

		$this->assertStringContainsString( '(neowiki-gallery-images-not-allowed: 2)', $this->galleryOf( self::QUERY ) );
	}

	public function testDoesNotSayTheQueryFoundNoImagesWhenTheWikiAllowsNoneOfThem(): void {
		$this->answering( [ 'title', 'image' ], [ 'title' => 'Tracker', 'image' => 'https://tracker.example/pixel.gif' ] );

		$this->assertStringNotContainsString( '(neowiki-gallery-empty)', $this->galleryOf( self::QUERY ) );
	}

	public function testSaysSoWhenTheQueryFindsNoImages(): void {
		$this->assertStringContainsString( '(neowiki-gallery-empty)', $this->galleryOf( self::QUERY ) );
	}

	/**
	 * @dataProvider incompleteColumnsProvider
	 * @param string[] $vars
	 */
	public function testExplainsAQueryThatSelectsNoTitleOrNoImage( array $vars ): void {
		$this->answering( $vars );

		$this->assertStringContainsString( '(neowiki-gallery-error-missing-columns)', $this->galleryOf( self::QUERY ) );
	}

	public static function incompleteColumnsProvider(): iterable {
		yield 'no image' => [ [ 'title' ] ];
		yield 'no title' => [ [ 'image' ] ];
	}

	public function testShowsWhyTheStoreRejectedTheQuery(): void {
		$this->endpoint = FakeSparqlQueryEndpoint::failingWith(
			new SparqlQueryFailedException( 'https://store.example', 400, 'bad token FOO' )
		);

		$html = $this->galleryOf( 'FOO' );

		$this->assertStringContainsString( '(neowiki-sparql-error-syntax: bad token FOO)', $html );
	}

	public function testEscapesTitlesAndCaptions(): void {
		$this->answering(
			[ 'title', 'image', 'caption', 'page' ],
			[ 'title' => '<script>alert(1)</script>', 'image' => self::IMAGE_SOURCE . 'a.jpg', 'caption' => '<b>bold</b>' ],
			[ 'title' => '<i>linked</i>', 'image' => self::IMAGE_SOURCE . 'b.jpg', 'page' => 'The Kiss' ],
		);

		$html = $this->galleryOf( self::QUERY );

		$this->assertStringNotContainsString( '<script>', $html );
		$this->assertStringNotContainsString( '<b>', $html );
		$this->assertStringNotContainsString( '<i>', $html );
	}

	public function testEscapesTheSizeInItsError(): void {
		$this->assertStringNotContainsString( '<b>', $this->galleryOf( self::QUERY . ' | size=<b>big</b>' ) );
	}

	public function testKeepsAPipeThatSplitTheQueryIntoArguments(): void {
		$this->galleryOf( 'SELECT ?title WHERE { ?item rdfs:label|skos:prefLabel ?title }' );

		$this->assertSame( 'SELECT ?title WHERE { ?item rdfs:label|skos:prefLabel ?title }', $this->endpoint->lastQuery );
	}

	public function testRunsAQueryWrittenOnLinesOfItsOwn(): void {
		$this->galleryOf( "\n| size=200\n| " . self::QUERY . "\n|" );

		$this->assertSame( self::QUERY, $this->endpoint->lastQuery );
	}

	public function testRunsAQueryWhoseBracesAreProtectedWithNowiki(): void {
		$this->galleryOf( 'SELECT ?title WHERE { ?item rdfs:label ?title <nowiki>}</nowiki>' );

		$this->assertSame( 'SELECT ?title WHERE { ?item rdfs:label ?title }', $this->endpoint->lastQuery );
	}

	public function testRunsAQueryHoldingAPageNameWithAnApostrophe(): void {
		$this->galleryOf( 'SELECT ?title WHERE { ?p neo:pageName "{{FULLPAGENAME}}" }', "Musée d'Orsay" );

		$this->assertSame( 'SELECT ?title WHERE { ?p neo:pageName "Musée d\'Orsay" }', $this->endpoint->lastQuery );
	}

	public function testTakesTheSizeWhereverItStands(): void {
		$html = $this->galleryOf( ' size = 120px | ' . self::QUERY );

		$this->assertThumbnailSize( '120px', $html );
		$this->assertSame( self::QUERY, $this->endpoint->lastQuery );
	}

	public function testSizesTheThumbnailsTo160PixelsForAnEmptySize(): void {
		$this->assertThumbnailSize( '160px', $this->galleryOf( self::QUERY . ' | size=' ) );
	}

	/**
	 * @dataProvider validSizeProvider
	 */
	public function testAcceptsSizesInRange( string $size ): void {
		$this->assertThumbnailSize( $size . 'px', $this->galleryOf( self::QUERY . ' | size=' . $size ) );
	}

	public static function validSizeProvider(): iterable {
		yield 'the minimum' => [ '50' ];
		yield 'the maximum' => [ '1000' ];
	}

	/**
	 * @dataProvider invalidSizeProvider
	 */
	public function testRendersAnErrorForAnInvalidSize( string $size ): void {
		$html = $this->galleryOf( self::QUERY . ' | size=' . $size );

		$this->assertStringContainsString( '(neowiki-gallery-error-invalid-size: ' . $size, $html );
	}

	public static function invalidSizeProvider(): iterable {
		yield 'not a number' => [ 'large' ];
		yield 'below the minimum' => [ '49' ];
		yield 'above the maximum' => [ '1001' ];
		yield 'a fraction' => [ '120.5' ];
	}

	public function testLoadsTheGalleryStyles(): void {
		$this->galleryOf( self::QUERY );

		$this->assertContains( 'ext.neowiki.gallery.styles', $this->parserOutput->getModuleStyles() );
	}

	/**
	 * @param string[] $vars
	 * @param array<string, string> ...$rows
	 */
	private function answering( array $vars, array ...$rows ): void {
		$bindings = array_map(
			static fn ( array $row ): array => array_map( static fn ( string $value ): array => [ 'value' => $value ], $row ),
			$rows
		);

		$this->endpoint = FakeSparqlQueryEndpoint::returning(
			json_encode( [ 'head' => [ 'vars' => $vars ], 'results' => [ 'bindings' => $bindings ] ] )
		);
	}

	private function galleryOf( string $arguments, string $pageTitle = 'GalleryParserFunctionTest' ): string {
		$parser = $this->getServiceContainer()->getParserFactory()->create();

		$parser->setFunctionHook(
			'gallery',
			fn ( Parser $parser, string ...$args ): string|array => ( new GalleryParserFunction(
				new SparqlQueryService( $this->endpoint, new StubRawQueryAuthorizer( true ) ),
				new SparqlQueryLimits( 30 ),
				self::SUBJECT_IRI_BASE,
				new TemplateParser( NeoWikiExtension::getInstance()->getNeoWikiRootDirectory() . '/templates' ),
			) )->handle( $parser, ...$args )
		);

		$this->parserOutput = $parser->parse(
			'{{#gallery: ' . $arguments . ' }}',
			Title::newFromText( $pageTitle ),
			$this->parserOptions
		);

		return $this->parserOutput->runOutputPipeline( $this->parserOptions, [] )->getContentHolderText();
	}

	private function assertThumbnailSize( string $expected, string $html ): void {
		$this->assertMatchesRegularExpression(
			'/--ext-neowiki-gallery-size:\s*' . preg_quote( $expected, '/' ) . '\b/',
			$this->attributeValues( $html, '//*[contains(@class, "ext-neowiki-gallery")]', 'style' )[0] ?? ''
		);
	}

	/**
	 * @return string[]
	 */
	private function attributeValues( string $html, string $xpath, string $attribute ): array {
		return array_map(
			static fn ( DOMElement $element ): string => $element->getAttribute( $attribute ),
			iterator_to_array( $this->xpath( $html )->query( $xpath ) )
		);
	}

	/**
	 * @return string[]
	 */
	private function texts( string $html, string $xpath ): array {
		return array_map(
			static fn ( DOMElement $element ): string => trim( $element->textContent ),
			iterator_to_array( $this->xpath( $html )->query( $xpath ) )
		);
	}

	private function xpath( string $html ): DOMXPath {
		$document = new DOMDocument();
		$document->loadHTML( '<?xml encoding="utf-8"?><body>' . $html . '</body>', LIBXML_NOERROR );

		return new DOMXPath( $document );
	}

}
