<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Domain\PropertyType\Types;

use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\EdtfType;

/**
 * @covers \ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\EdtfType
 */
class EdtfTypeTest extends TestCase {

	public function testHowTheDateShowsIsADisplayAttribute(): void {
		$this->assertSame( [ 'showAs' ], ( new EdtfType() )->getDisplayAttributeNames() );
	}

	public function testValueWithSpacesAroundItParsesAsTheValueItself(): void {
		$this->assertEquals( EdtfType::parse( '1985-04' ), EdtfType::parse( " 1985-04\n" ) );
	}

}
