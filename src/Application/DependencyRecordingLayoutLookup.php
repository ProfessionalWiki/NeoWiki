<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application;

use ProfessionalWiki\NeoWiki\Domain\Layout\Layout;
use ProfessionalWiki\NeoWiki\Domain\Layout\LayoutName;

/**
 * Records the Layout's page also where the read finds no Layout or is refused, so that creating or editing
 * the Layout refreshes what was built from the read.
 */
class DependencyRecordingLayoutLookup implements LayoutLookup {

	public function __construct(
		private readonly LayoutLookup $layoutLookup,
		private readonly PageDependencyRecorder $pageDependencyRecorder,
	) {
	}

	public function getLayout( LayoutName $layoutName ): ?Layout {
		$this->pageDependencyRecorder->recordDependencyOnLayout( $layoutName );

		return $this->layoutLookup->getLayout( $layoutName );
	}

}
