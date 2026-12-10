<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Application;

use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Application\PreviewedLayoutLookup;
use ProfessionalWiki\NeoWiki\Domain\Layout\DisplayRules;
use ProfessionalWiki\NeoWiki\Domain\Layout\Layout;
use ProfessionalWiki\NeoWiki\Domain\Layout\LayoutName;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\InMemoryLayoutLookup;

/**
 * @covers \ProfessionalWiki\NeoWiki\Application\PreviewedLayoutLookup
 */
class PreviewedLayoutLookupTest extends TestCase {

	public function testAnswersWithThePreviewedLayoutInPlaceOfTheSavedOne(): void {
		$previewed = $this->layout( 'Card', 'lua' );
		$lookup = new PreviewedLayoutLookup( $previewed, new InMemoryLayoutLookup( $this->layout( 'Card', 'infobox' ) ) );

		$this->assertEquals( $previewed, $lookup->getLayout( new LayoutName( 'Card' ) ) );
	}

	public function testAnswersWithTheSavedLayoutOfAnotherName(): void {
		$saved = $this->layout( 'Overview', 'infobox' );
		$lookup = new PreviewedLayoutLookup( $this->layout( 'Card', 'lua' ), new InMemoryLayoutLookup( $saved ) );

		$this->assertEquals( $saved, $lookup->getLayout( new LayoutName( 'Overview' ) ) );
	}

	private function layout( string $name, string $viewType ): Layout {
		return new Layout( new LayoutName( $name ), new SchemaName( 'Company' ), $viewType, '', new DisplayRules( [] ), [] );
	}

}
