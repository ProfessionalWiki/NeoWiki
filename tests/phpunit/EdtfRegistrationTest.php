<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests;

use Laudis\Neo4j\Types\Date;
use ProfessionalWiki\NeoWiki\Domain\Value\StringValue;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;

/**
 * Integration test: the settings are MediaWiki config, which only the integration base class overrides.
 *
 * @covers \ProfessionalWiki\NeoWiki\NeoWikiExtension
 */
class EdtfRegistrationTest extends NeoWikiIntegrationTestCase {

	protected function tearDown(): void {
		NeoWikiExtension::resetInstance();
		parent::tearDown();
	}

	public function testEdtfIsAPropertyTypeWhereTheWikiEnablesIt(): void {
		$this->setEdtfEnabled( true );

		$this->assertNotNull( NeoWikiExtension::getInstance()->getPropertyTypeLookup()->getType( 'edtf' ) );
	}

	public function testEdtfIsNoPropertyTypeWhereTheWikiDoesNotEnableIt(): void {
		$this->setEdtfEnabled( false );

		$this->assertNull( NeoWikiExtension::getInstance()->getPropertyTypeLookup()->getType( 'edtf' ) );
	}

	public function testEdtfValuesProjectToRdfWhereTheWikiEnablesIt(): void {
		$this->setEdtfEnabled( true );

		$this->assertTrue( NeoWikiExtension::getInstance()->getRdfValueMapperRegistry()->hasMapper( 'edtf' ) );
	}

	public function testEdtfValuesStayOutOfRdfWhereTheWikiDoesNotEnableIt(): void {
		$this->setEdtfEnabled( false );

		$this->assertFalse( NeoWikiExtension::getInstance()->getRdfValueMapperRegistry()->hasMapper( 'edtf' ) );
	}

	public function testEdtfValuesProjectToNeo4jWhereTheWikiEnablesIt(): void {
		$this->setEdtfEnabled( true );

		$this->assertTrue( NeoWikiExtension::getInstance()->getValueBuilderRegistry()->hasBuilder( 'edtf' ) );
	}

	public function testEdtfValuesStayOutOfNeo4jWhereTheWikiDoesNotEnableIt(): void {
		$this->setEdtfEnabled( false );

		$this->assertFalse( NeoWikiExtension::getInstance()->getValueBuilderRegistry()->hasBuilder( 'edtf' ) );
	}

	public function testEdtfValuesGetTheirEarliestAndLatestDaysInNeo4jWhereTheWikiEnablesIt(): void {
		$this->setEdtfEnabled( true );

		$this->assertEquals(
			[
				'_earliest' => [ new Date( -43829 ) ], // 1850-01-01
				'_latest' => [ new Date( -43465 ) ], // 1850-12-31
			],
			NeoWikiExtension::getInstance()->getValueBuilderRegistry()->buildSuffixedValues( 'edtf', new StringValue( '1850~' ) )
		);
	}

	private function setEdtfEnabled( bool $enabled ): void {
		$this->overrideConfigValues( [
			'NeoWikiEnabledPropertyTypes' => $enabled ? [ 'edtf' ] : [],
			'NeoWikiEnableExperimentalFeatures' => false,
		] );
	}

}
