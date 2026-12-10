<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Domain\Page;

class PagePropertyDeclarationRegistry {

	/**
	 * @var array<string, PagePropertyDeclaration> Keys are Page Property keys
	 */
	private array $declarations = [];

	public function addDeclaration( PagePropertyDeclaration $declaration ): void {
		$this->declarations[$declaration->key] = $declaration;
	}

	/**
	 * @return array<string, PagePropertyDeclaration> Keys are Page Property keys
	 */
	public function getDeclarations(): array {
		return $this->declarations;
	}

}
