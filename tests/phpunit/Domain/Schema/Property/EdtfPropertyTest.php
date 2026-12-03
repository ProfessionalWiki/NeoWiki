<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Domain\Schema\Property;

use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\EdtfType;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinition;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSources;

/**
 * @covers \ProfessionalWiki\NeoWiki\Domain\Schema\Property\EdtfProperty
 */
class EdtfPropertyTest extends PropertyTestCase {

	protected function fromJson( string $json ): PropertyDefinition {
		$types = TestSources::newPropertyTypeRegistry();
		$types->registerType( new EdtfType() );

		return PropertyDefinition::fromJson( json_decode( $json, true ), $types );
	}

	public function testLeavesHowTheDateShowsUnsetByDefault(): void {
		$this->assertNull( $this->fromJson( '{ "type": "edtf" }' )->toJson()['showAs'] );
	}

	/**
	 * @dataProvider showAsProvider
	 */
	public function testKeepsHowTheDateShows( string $showAs ): void {
		$this->assertSerializationDoesNotChange(
			'{ "type": "edtf", "description": "", "required": false, "default": null, "showAs": "' . $showAs . '" }'
		);
	}

	public static function showAsProvider(): iterable {
		yield 'words' => [ 'words' ];
		yield 'EDTF' => [ 'edtf' ];
		yield 'EDTF and words' => [ 'edtfAndWords' ];
	}

	/**
	 * @dataProvider showAsThatIsNoChoiceProvider
	 */
	public function testRefusesAShowAsThatIsNoChoice( string $showAs ): void {
		$this->assertFieldIsRefused(
			'{ "type": "edtf", "showAs": ' . $showAs . ' }',
			'showAs',
			'must be "words", "edtf" or "edtfAndWords", not ' . $showAs
		);
	}

	public static function showAsThatIsNoChoiceProvider(): iterable {
		yield 'unknown choice' => [ '"reading"' ];
		yield 'not text' => [ '1' ];
	}

}
