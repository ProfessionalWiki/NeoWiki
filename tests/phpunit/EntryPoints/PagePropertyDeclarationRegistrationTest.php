<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints;

use ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyDeclaration;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;

/**
 * Needs the integration base class for a temporary NeoWikiRegistration hook and for the wiki's interface messages.
 *
 * @covers \ProfessionalWiki\NeoWiki\NeoWikiExtension
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\NeoWikiRegistrar
 * @covers \ProfessionalWiki\NeoWiki\Persistence\CorePagePropertyProvider
 * @covers \ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyDeclarationRegistry
 */
class PagePropertyDeclarationRegistrationTest extends NeoWikiIntegrationTestCase {

	protected function tearDown(): void {
		parent::tearDown();
		NeoWikiExtension::resetInstance();
	}

	public function testDeclaresTheBuiltInPageProperties(): void {
		$this->assertArrayHasKey( 'categories', $this->getDeclarations() );
	}

	public function testDeclaredPagePropertiesHaveLabelMessages(): void {
		$keysWithoutMessage = array_keys( array_filter(
			$this->getDeclarations(),
			static fn ( PagePropertyDeclaration $declaration ): bool => !wfMessage( $declaration->labelMessageKey )->exists()
		) );

		$this->assertSame( [], $keysWithoutMessage );
	}

	public function testExtensionDeclarationReplacesTheBuiltInOneOnEveryRead(): void {
		$declaration = new PagePropertyDeclaration(
			key: 'lastEditor',
			propertyType: 'user',
			multiple: false,
			labelMessageKey: 'myext-page-property-lasteditor'
		);
		$this->registerPagePropertyDeclarations( $declaration );

		$this->getDeclarations();

		$this->assertEquals( $declaration, $this->getDeclarations()['lastEditor'] );
	}

	/**
	 * @return array<string, PagePropertyDeclaration>
	 */
	private function getDeclarations(): array {
		return NeoWikiExtension::getInstance()->getPagePropertyDeclarations();
	}

}
