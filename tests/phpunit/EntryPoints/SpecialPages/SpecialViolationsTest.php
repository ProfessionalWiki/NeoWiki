<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints\SpecialPages;

use MediaWiki\Context\RequestContext;
use MediaWiki\Output\OutputPage;
use MediaWiki\SpecialPage\SpecialPage;
use ProfessionalWiki\NeoWiki\EntryPoints\SpecialPages\SpecialViolations;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;

/**
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\SpecialPages\SpecialViolations
 * @group Database
 */
class SpecialViolationsTest extends NeoWikiIntegrationTestCase {

	use HelpLinkAssertions;

	public function testPassesTheSubpageOnAsTheInitialSchemaInItsCanonicalForm(): void {
		$this->assertStringContainsString(
			'data-mw-neowiki-schema="Computer model"',
			$this->outputFor( 'computer_model' )
		);
	}

	public function testKeepsANamespacePrefixAsPartOfTheSchemaName(): void {
		$this->assertStringContainsString( 'data-mw-neowiki-schema="Help:Person"', $this->outputFor( 'Help:Person' ) );
	}

	public function testStartsOnEverySchemaWithoutASubpage(): void {
		$this->assertStringNotContainsString( 'data-mw-neowiki-schema', $this->outputFor( null ) );
	}

	public function testMountsTheList(): void {
		$this->assertStringContainsString( 'data-mw-neowiki-app="violations"', $this->outputFor( null ) );
	}

	public function testLoadsTheFrontendModule(): void {
		$this->assertContains( 'ext.neowiki.pages', $this->outputPageFor( null )->getModules() );
	}

	public function testTheHelpLinkLeadsToTheDocs(): void {
		$this->assertHelpLinkLeadsToTheDocs( $this->outputOf( new SpecialViolations() ) );
	}

	public function testThePageIsListedForEveryone(): void {
		$this->assertArrayHasKey(
			'Violations',
			$this->getServiceContainer()->getSpecialPageFactory()
				->getUsablePages( RequestContext::getMain()->getUser(), RequestContext::getMain() )
		);
	}

	private function outputFor( ?string $subPage ): string {
		return $this->outputPageFor( $subPage )->getHTML();
	}

	private function outputPageFor( ?string $subPage ): OutputPage {
		$context = new RequestContext();
		$context->setTitle( SpecialPage::getTitleFor( 'Violations' ) );
		$context->setAuthority( $this->getTestUser()->getAuthority() );
		$context->setLanguage( 'qqx' );

		$page = new SpecialViolations();
		$page->setContext( $context );
		$page->execute( $subPage );

		return $context->getOutput();
	}

}
