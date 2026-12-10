<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application;

use ProfessionalWiki\NeoWiki\Domain\Layout\Layout;
use ProfessionalWiki\NeoWiki\Domain\Layout\LayoutName;

class PreviewedLayoutLookup implements LayoutLookup {

	public function __construct(
		private readonly Layout $previewedLayout,
		private readonly LayoutLookup $layoutLookup,
	) {
	}

	public function getLayout( LayoutName $layoutName ): ?Layout {
		if ( $layoutName->getText() === $this->previewedLayout->getName()->getText() ) {
			return $this->previewedLayout;
		}

		return $this->layoutLookup->getLayout( $layoutName );
	}

}
