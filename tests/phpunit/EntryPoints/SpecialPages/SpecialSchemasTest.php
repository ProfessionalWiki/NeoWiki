<?php

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints\SpecialPages;

use ProfessionalWiki\NeoWiki\EntryPoints\SpecialPages\SpecialSchemas;
use ProfessionalWiki\NeoWiki\Tests\ModelBundles\SwitchesModelBundles;
use SpecialPageTestBase;

/**
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\SpecialPages\SpecialSchemas
 */
class SpecialSchemasTest extends SpecialPageTestBase {

	use HelpLinkAssertions;
	use SwitchesModelBundles;

	protected function newSpecialPage(): SpecialSchemas {
		return new SpecialSchemas();
	}

	public function testLoadsTheFrontendModule(): void {
		$this->assertContains( 'ext.neowiki.pages', $this->outputOf( $this->newSpecialPage() )->getModules() );
	}

	public function testTheHelpLinkLeadsToTheDocs(): void {
		$this->assertHelpLinkLeadsToTheDocs( $this->outputOf( $this->newSpecialPage() ) );
	}

	public function testTellsTheFrontendWhenModelBundlesIsOn(): void {
		$this->setModelBundlesEnabled( true );

		$this->assertTrue( $this->outputOf( $this->newSpecialPage() )->getJsConfigVars()['wgNeoWikiModelBundlesEnabled'] );
	}

}
