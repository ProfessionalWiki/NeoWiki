<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints\REST;

use MediaWiki\Content\WikitextContent;
use MediaWiki\Extension\Scribunto\ScribuntoContent;
use MediaWiki\Context\RequestContext;
use MediaWiki\Rest\RequestData;
use MediaWiki\Tests\Rest\Handler\HandlerTestTrait;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;
use ProfessionalWiki\NeoWiki\Tests\ParseTimePermissionFixtures;

/**
 * Needs the integration base and the database for the Module pages it lists and Scribunto to run them.
 *
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\REST\GetLuaViewModulesApi
 * @covers \ProfessionalWiki\NeoWiki\Persistence\MediaWiki\DatabaseLuaViewModuleLookup
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\Scribunto\ScribuntoViewFunctionCheck
 * @group Database
 */
class GetLuaViewModulesApiTest extends NeoWikiIntegrationTestCase {
	use HandlerTestTrait;
	use ParseTimePermissionFixtures;

	private const string PREFIX = 'LuaViewModulesTest';

	protected function setUp(): void {
		parent::setUp();
		$this->markTestSkippedIfExtensionNotLoaded( 'Scribunto' );

		$this->createModule( 'Alpha', "local p = {}\nfunction p.view( frame ) return '' end\nreturn p" );
		$this->createModule( 'Beta', "return { other = function() return '' end }" );
		$this->createModule( 'Delta', "return { view = function() return '' end }" );
		$this->createModule( 'Gamma', "return { view = 'not a function' }" );
		$this->createModule( 'Epsilon', "error( 'fails as it loads' )" );
		$this->createModule( 'Zeta', 'return 42' );
		$this->editPage( Title::makeTitle( NS_MODULE, self::PREFIX . 'Alpha/doc' ), new WikitextContent( 'Documentation' ) );
	}

	public function testListsTheModulesWhoseViewIsAFunction(): void {
		$this->assertSame( [ self::PREFIX . 'Alpha', self::PREFIX . 'Delta' ], $this->modules( self::PREFIX ) );
	}

	public function testListsTheModulesWhoseViewIsAFunctionForAnEmptySearch(): void {
		$modules = $this->modules( '' );

		$this->assertContains( self::PREFIX . 'Alpha', $modules );
		$this->assertContains( self::PREFIX . 'Delta', $modules );
		$this->assertNotContains( self::PREFIX . 'Beta', $modules );
	}

	public function testListsNoModuleOnAWikiWithoutNeoWikiLua(): void {
		$this->overrideConfigValue( 'NeoWikiEnableLua', false );

		$this->assertSame( [], $this->modules( self::PREFIX ) );
	}

	public function testListsTheModulesWhoseNameStartsWithTheSearch(): void {
		$this->assertSame( [ self::PREFIX . 'Delta' ], $this->modules( self::PREFIX . 'D' ) );
	}

	public function testMatchesTheSearchAsATitleWithAnUppercaseFirstLetter(): void {
		$this->assertSame( [ self::PREFIX . 'Delta' ], $this->modules( 'luaViewModulesTestD' ) );
	}

	public function testMatchesTheSearchWithTheNamespaceTypedBeforeIt(): void {
		$this->assertSame( [ self::PREFIX . 'Delta' ], $this->modules( 'Module:' . self::PREFIX . 'D' ) );
	}

	public function testListsAtMostTheNumberAskedFor(): void {
		$this->assertSame( [ self::PREFIX . 'Alpha' ], $this->modules( self::PREFIX, 1 ) );
	}

	public function testLeavesOutAModuleTheCallerMayNotRead(): void {
		$this->denyAnonymousReadOf( 'Module:' . self::PREFIX . 'Alpha' );
		RequestContext::getMain()->setUser( $this->getServiceContainer()->getUserFactory()->newAnonymous() );

		$this->assertSame( [ self::PREFIX . 'Delta' ], $this->modules( self::PREFIX ) );
	}

	private function createModule( string $name, string $code ): void {
		$this->editPage( Title::makeTitle( NS_MODULE, self::PREFIX . $name ), new ScribuntoContent( $code ) );
	}

	/**
	 * @return string[]
	 */
	private function modules( string $search, int $limit = 10 ): array {
		$response = $this->executeHandler(
			NeoWikiExtension::newGetLuaViewModulesApi(),
			new RequestData( [ 'method' => 'GET', 'queryParams' => [ 'search' => $search, 'limit' => (string)$limit ] ] )
		);

		$this->assertSame( 200, $response->getStatusCode() );

		return json_decode( $response->getBody()->getContents(), true )['modules'];
	}

}
