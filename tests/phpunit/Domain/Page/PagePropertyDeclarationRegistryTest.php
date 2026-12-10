<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Domain\Page;

use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyDeclaration;
use ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyDeclarationRegistry;

/**
 * @covers \ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyDeclarationRegistry
 */
class PagePropertyDeclarationRegistryTest extends TestCase {

	public function testDeclaringAKeyAgainReplacesOnlyItsEarlierDeclaration(): void {
		$registry = new PagePropertyDeclarationRegistry();
		$registry->addDeclaration( $this->newDeclaration( 'p1', 'text' ) );
		$registry->addDeclaration( $this->newDeclaration( 'p2', 'text' ) );
		$registry->addDeclaration( $this->newDeclaration( 'p3', 'text' ) );

		$registry->addDeclaration( $this->newDeclaration( 'p2', 'number' ) );

		$this->assertEquals(
			[
				'p1' => $this->newDeclaration( 'p1', 'text' ),
				'p2' => $this->newDeclaration( 'p2', 'number' ),
				'p3' => $this->newDeclaration( 'p3', 'text' ),
			],
			$registry->getDeclarations()
		);
	}

	private function newDeclaration( string $key, string $propertyType ): PagePropertyDeclaration {
		return new PagePropertyDeclaration(
			key: $key,
			propertyType: $propertyType,
			multiple: false,
			labelMessageKey: 'label-' . $key
		);
	}

}
