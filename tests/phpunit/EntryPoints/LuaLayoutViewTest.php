<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints;

use MediaWiki\Extension\Scribunto\ScribuntoContent;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubject;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;
use ProfessionalWiki\NeoWiki\Tests\ParseTimePermissionFixtures;

/**
 * Needs the integration base and the database for the real parser, Scribunto, and the Layout and
 * Subject pages the View reads.
 *
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\ViewParserFunction
 * @covers \ProfessionalWiki\NeoWiki\NeoWikiExtension::newParseTimeLayoutLookup
 * @group Database
 */
class LuaLayoutViewTest extends NeoWikiIntegrationTestCase {

	use ParseTimePermissionFixtures;

	private const string PAGE = 'LuaLayoutViewTestPage';
	private const string SUBJECT_ID = 's1uaLayoutView1';
	private const string LAYOUT = 'LuaLayoutViewTestCard';
	private const string MODULE = 'LuaLayoutViewTest';

	private const string MODULE_CODE = "local p = {}\n"
		. "function p.view( frame ) return 'Card of ' .. frame.args.subject .. ' by ' .. frame.args.layout end\n"
		. 'return p';

	protected function setUp(): void {
		parent::setUp();
		$this->markTestSkippedIfExtensionNotLoaded( 'Scribunto' );

		$this->createPageWithSubjects( self::PAGE, TestSubject::build( id: self::SUBJECT_ID ) );
		$this->editPage( Title::makeTitle( NS_MODULE, self::MODULE ), new ScribuntoContent( self::MODULE_CODE ) );
		$this->createLayout(
			self::LAYOUT,
			'{ "schema": "TestSchema", "type": "lua", "settings": { "module": "' . self::MODULE . '" } }'
		);
	}

	public function testShowsWhatTheModuleOfTheLayoutRenders(): void {
		$this->assertStringContainsString(
			'Card of ' . self::SUBJECT_ID . ' by ' . self::LAYOUT,
			$this->parseWikitextOn( self::PAGE, '{{#view: layout=' . self::LAYOUT . ' }}' )
		);
	}

	public function testShowsThePlaceholderWhereTheReaderMayNotReadTheLayout(): void {
		$this->denyAnonymousReadOf( 'Layout:' . self::LAYOUT );

		$html = $this->parseWikitextOn( self::PAGE, '{{#view: layout=' . self::LAYOUT . ' }}' );

		$this->assertStringContainsString( 'ext-neowiki-view', $html );
		$this->assertStringNotContainsString( 'Card of', $html );
	}

	public function testShowsThePlaceholderForAPageOfAnotherNamespaceNamedAsTheLayout(): void {
		$html = $this->parseWikitextOn( self::PAGE, '{{#view: layout=Module:' . self::MODULE . ' }}' );

		$this->assertStringContainsString( 'ext-neowiki-view', $html );
	}

	public function testShowsThePlaceholderOnAWikiWithoutNeoWikiLua(): void {
		$this->overrideConfigValue( 'NeoWikiEnableLua', false );

		$html = $this->parseWikitextOn( self::PAGE, '{{#view: layout=' . self::LAYOUT . ' }}' );

		$this->assertStringContainsString( 'ext-neowiki-view', $html );
		$this->assertStringNotContainsString( 'Card of', $html );
	}

}
