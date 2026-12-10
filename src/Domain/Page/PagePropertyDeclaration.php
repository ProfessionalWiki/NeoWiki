<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Domain\Page;

readonly class PagePropertyDeclaration {

	public function __construct(
		public string $key,
		public string $propertyType,
		public bool $multiple,
		public string $labelMessageKey,
	) {
	}

}
