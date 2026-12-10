<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Application;

use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Application\DependencyRecordingLayoutLookup;
use ProfessionalWiki\NeoWiki\Domain\Layout\DisplayRules;
use ProfessionalWiki\NeoWiki\Domain\Layout\Layout;
use ProfessionalWiki\NeoWiki\Domain\Layout\LayoutName;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\InMemoryLayoutLookup;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\SpyPageDependencyRecorder;

/**
 * @covers \ProfessionalWiki\NeoWiki\Application\DependencyRecordingLayoutLookup
 */
class DependencyRecordingLayoutLookupTest extends TestCase {

	public function testReturnsTheLayout(): void {
		$layout = new Layout( new LayoutName( 'Card' ), new SchemaName( 'Company' ), 'lua', '', new DisplayRules( [] ), [] );
		$lookup = new DependencyRecordingLayoutLookup( new InMemoryLayoutLookup( $layout ), new SpyPageDependencyRecorder() );

		$this->assertEquals( $layout, $lookup->getLayout( new LayoutName( 'Card' ) ) );
	}

	public function testRecordsTheLayoutAlsoWhereThereIsNone(): void {
		$recorder = new SpyPageDependencyRecorder();

		( new DependencyRecordingLayoutLookup( new InMemoryLayoutLookup(), $recorder ) )->getLayout( new LayoutName( 'Missing' ) );

		$this->assertEquals( [ new LayoutName( 'Missing' ) ], $recorder->recordedLayouts );
	}

}
