<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\TestDoubles;

use ProfessionalWiki\NeoWiki\Application\LayoutLookup;
use ProfessionalWiki\NeoWiki\Domain\Layout\Layout;
use ProfessionalWiki\NeoWiki\Domain\Layout\LayoutName;

class InMemoryLayoutLookup implements LayoutLookup {

	/**
	 * @var array<string, Layout>
	 */
	private array $layouts = [];

	public function __construct( Layout ...$layouts ) {
		foreach ( $layouts as $layout ) {
			$this->layouts[$layout->getName()->getText()] = $layout;
		}
	}

	public function getLayout( LayoutName $layoutName ): ?Layout {
		return $this->layouts[$layoutName->getText()] ?? null;
	}

}
