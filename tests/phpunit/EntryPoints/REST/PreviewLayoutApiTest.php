<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints\REST;

use MediaWiki\Extension\Scribunto\ScribuntoContent;
use MediaWiki\MainConfigNames;
use MediaWiki\Permissions\Authority;
use MediaWiki\Rest\RequestData;
use MediaWiki\Tests\Rest\Handler\HandlerTestTrait;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\Subject\StatementList;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectLabel;
use ProfessionalWiki\NeoWiki\Domain\Value\NumberValue;
use ProfessionalWiki\NeoWiki\Tests\Data\TestStatement;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubject;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;
use ProfessionalWiki\NeoWiki\Tests\ParseTimePermissionFixtures;

/**
 * Needs the integration base and the database for the real parser, Scribunto, and the Subject and Layout pages the
 * preview reads.
 *
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\REST\PreviewLayoutApi
 * @covers \ProfessionalWiki\NeoWiki\Application\PreviewedLayoutLookup
 * @group Database
 */
class PreviewLayoutApiTest extends NeoWikiIntegrationTestCase {
	use HandlerTestTrait;
	use ParseTimePermissionFixtures;

	private const string PAGE = 'PreviewLayoutApiTestPage';
	private const string SUBJECT_ID = 's1previewLayout';
	private const string LAYOUT = 'PreviewLayoutApiTestCard';
	private const string MODULE = 'PreviewLayoutApiTest';
	private const string SCHEMA = 'PreviewLayoutApiTestSchema';

	private const string MODULE_CODE = "local nw = require( 'mw.neowiki' )\n"
		. "local p = {}\n"
		. "function p.view( frame )\n"
		. "	local subject = nw.getSubject( frame.args.subject )\n"
		. "	local shown = {}\n"
		. "	for _, statement in ipairs( nw.getViewStatements( frame.args.subject, frame.args.layout ) or {} ) do\n"
		. "		table.insert( shown, statement.property .. ' ' .. table.concat( statement.values, '/' ) )\n"
		. "	end\n"
		. "	return ( subject and subject.label or 'Nobody' ) .. ' shows ' .. table.concat( shown, ', ' )\n"
		. "		.. ' on ' .. mw.title.getCurrentTitle().prefixedText\n"
		. "end\n"
		. 'return p';

	protected function setUp(): void {
		parent::setUp();
		$this->markTestSkippedIfExtensionNotLoaded( 'Scribunto' );

		$this->createSchema(
			self::SCHEMA,
			'{"propertyDefinitions":{"Revenue":{"type":"number"},"Staff":{"type":"number"},"Founded":{"type":"text"}}}'
		);
		$this->createPageWithSubjects( self::PAGE, TestSubject::build(
			id: self::SUBJECT_ID,
			label: new SubjectLabel( 'Acme' ),
			schemaName: new SchemaName( self::SCHEMA ),
			statements: new StatementList( [
				TestStatement::build( 'Revenue', new NumberValue( 1000.5 ), 'number' ),
				TestStatement::build( 'Staff', new NumberValue( 12 ), 'number' ),
				TestStatement::build( 'Founded', '2019' ),
			] )
		) );
		$this->editPage( Title::makeTitle( NS_MODULE, self::MODULE ), new ScribuntoContent( self::MODULE_CODE ) );
		$this->createLayout( self::LAYOUT, json_encode( [
			'schema' => self::SCHEMA,
			'type' => 'lua',
			'displayRules' => [ [ 'property' => 'Founded' ] ],
			'settings' => [ 'module' => self::MODULE ],
		] ) );
	}

	public function testRendersTheViewWithTheLayoutAsSentRatherThanAsSaved(): void {
		[ $status, $body ] = $this->preview( self::LAYOUT, $this->luaLayout( 'Revenue', 'Staff' ) );

		$this->assertSame( 200, $status );
		$this->assertStringContainsString( 'Acme shows Revenue 1000.5, Staff 12', $body['html'] );
	}

	public function testFormatsTheValuesWithTheDisplayAttributesOfTheLayoutAsSent(): void {
		$layout = $this->luaLayout( 'Revenue' );
		$layout['displayRules'][0]['displayAttributes'] = [ 'precision' => 0 ];

		[ , $body ] = $this->preview( self::LAYOUT, $layout );

		$this->assertStringContainsString( 'Acme shows Revenue 1001', $body['html'] );
	}

	public function testRendersTheLayoutAsSentForANameWrittenWithTheLayoutNamespace(): void {
		[ , $body ] = $this->preview( 'Layout:' . self::LAYOUT, $this->luaLayout( 'Revenue', 'Staff' ) );

		$this->assertStringContainsString( 'Acme shows Revenue 1000.5, Staff 12', $body['html'] );
	}

	public function testRefusesALayoutNameOfAnotherNamespace(): void {
		[ $status ] = $this->preview( 'Help:' . self::LAYOUT, $this->luaLayout( 'Revenue' ) );

		$this->assertSame( 400, $status );
	}

	public function testRendersOnThePageHostingTheSubject(): void {
		[ , $body ] = $this->preview( self::LAYOUT, $this->luaLayout( 'Revenue' ) );

		$this->assertStringContainsString( 'on ' . self::PAGE, $body['html'] );
	}

	public function testRendersOnTheLayoutPageWhereTheCallerMayNotReadThePageHostingTheSubject(): void {
		$this->denyAnonymousReadOf( self::PAGE );

		[ , $body ] = $this->preview(
			self::LAYOUT,
			$this->luaLayout( 'Revenue' ),
			$this->getServiceContainer()->getUserFactory()->newAnonymous()
		);

		$this->assertStringContainsString( 'on Layout:' . self::LAYOUT, $body['html'] );
	}

	public function testRendersAViewOfASubjectNoPageHostsInTheLanguageOfTheWikiRatherThanOfTheLayoutPage(): void {
		$this->overrideConfigValue( MainConfigNames::LanguageCode, 'de' );

		[ , $body ] = $this->preview( self::LAYOUT, $this->luaLayout( 'Revenue' ), subjectId: 'remote:a=b' );

		$this->assertStringContainsString( 'lang="de"', $body['html'] );
	}

	public function testRendersForASubjectIdHoldingAnEqualsSign(): void {
		[ $status, $body ] = $this->preview( self::LAYOUT, $this->luaLayout( 'Revenue' ), subjectId: 'remote:a=b' );

		$this->assertSame( 200, $status );
		$this->assertStringContainsString( 'Nobody shows', $body['html'] );
	}

	public function testAcceptsDisplayAttributesThatSetNothing(): void {
		$layout = $this->luaLayout( 'Revenue' );
		$layout['displayRules'][0]['displayAttributes'] = (object)[];

		[ $status ] = $this->preview( self::LAYOUT, $layout );

		$this->assertSame( 200, $status );
	}

	public function testRendersALayoutNotSavedYet(): void {
		[ , $body ] = $this->preview( 'PreviewLayoutApiTestUnsaved', $this->luaLayout( 'Revenue' ) );

		$this->assertStringContainsString( 'Acme shows Revenue 1000.5', $body['html'] );
	}

	public function testReadsAsTheCaller(): void {
		$this->denyAnonymousReadOf( self::PAGE );

		[ , $body ] = $this->preview( self::LAYOUT, $this->luaLayout( 'Revenue' ), $this->mockAnonUltimateAuthority() );

		$this->assertStringContainsString( 'Nobody shows', $body['html'] );
		$this->assertStringNotContainsString( '1000.5', $body['html'] );
	}

	public function testShowsTheCallerWhatOnlyTheyMayRead(): void {
		$this->denyAnonymousReadOf( self::PAGE );

		[ , $body ] = $this->preview( self::LAYOUT, $this->luaLayout( 'Revenue' ) );

		$this->assertStringContainsString( 'Acme shows Revenue 1000.5', $body['html'] );
	}

	public function testRefusesALayoutOfAnotherViewType(): void {
		[ $status ] = $this->preview( self::LAYOUT, [ 'schema' => 'TestSchema', 'type' => 'infobox' ] );

		$this->assertSame( 400, $status );
	}

	public function testRefusesAMalformedLayout(): void {
		[ $status ] = $this->preview( self::LAYOUT, [ 'type' => 'lua' ] );

		$this->assertSame( 400, $status );
	}

	public function testRefusesALuaLayoutOnAWikiWithoutNeoWikiLua(): void {
		$this->overrideConfigValue( 'NeoWikiEnableLua', false );

		[ $status ] = $this->preview( self::LAYOUT, $this->luaLayout( 'Revenue' ) );

		$this->assertSame( 400, $status );
	}

	public function testRefusesAMalformedSubjectId(): void {
		[ $status ] = $this->preview( self::LAYOUT, $this->luaLayout( 'Revenue' ), subjectId: 'not}}a subject' );

		$this->assertSame( 400, $status );
	}

	public function testRefusesAnInvalidLayoutName(): void {
		[ $status ] = $this->preview( 'Card|Other', $this->luaLayout( 'Revenue' ) );

		$this->assertSame( 400, $status );
	}

	/**
	 * @return array<string, mixed>
	 */
	private function luaLayout( string ...$properties ): array {
		return [
			'schema' => self::SCHEMA,
			'type' => 'lua',
			'displayRules' => array_map( static fn ( string $property ): array => [ 'property' => $property ], $properties ),
			'settings' => [ 'module' => self::MODULE ],
		];
	}

	/**
	 * @param array<string, mixed> $layout
	 * @return array{0: int, 1: array<string, mixed>}
	 */
	private function preview(
		string $layoutName,
		array $layout,
		?Authority $authority = null,
		string $subjectId = self::SUBJECT_ID
	): array {
		$response = $this->executeHandler(
			NeoWikiExtension::newPreviewLayoutApi(),
			new RequestData( [
				'method' => 'POST',
				'pathParams' => [ 'layoutName' => $layoutName ],
				'bodyContents' => json_encode( [ 'subjectId' => $subjectId, 'layout' => $layout ] ),
				'headers' => [ 'Content-Type' => 'application/json' ],
			] ),
			authority: $authority ?? $this->getTestSysop()->getAuthority()
		);

		return [ $response->getStatusCode(), json_decode( $response->getBody()->getContents() ?: 'null', true ) ?? [] ];
	}

}
