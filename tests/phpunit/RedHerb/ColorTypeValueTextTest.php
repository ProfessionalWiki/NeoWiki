<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\RedHerb;

use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\PropertyTypeRegistry;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyCore;
use ProfessionalWiki\NeoWiki\Domain\Value\NumberValue;
use ProfessionalWiki\NeoWiki\Domain\Value\StringValue;
use ProfessionalWiki\NeoWiki\Presentation\ValueTextFormatter;
use ProfessionalWiki\RedHerb\ColorProperty;
use ProfessionalWiki\RedHerb\ColorType;

/**
 * @covers \ProfessionalWiki\RedHerb\ColorType
 */
class ColorTypeValueTextTest extends TestCase {

	/**
	 * @dataProvider notationProvider
	 * @param string[] $texts
	 */
	public function testWritesEachColorInTheCodeNotationOfItsProperty( ?string $notation, array $texts ): void {
		$this->assertSame( $texts, $this->text( $notation, new StringValue( '#ff8000', '#808080' ) ) );
	}

	public static function notationProvider(): iterable {
		yield 'hex without a notation' => [ null, [ '#ff8000', '#808080' ] ];
		yield 'hex' => [ 'hex', [ '#ff8000', '#808080' ] ];
		yield 'rgb' => [ 'rgb', [ 'rgb(255, 128, 0)', 'rgb(128, 128, 128)' ] ];
		yield 'hsl' => [ 'hsl', [ 'hsl(30, 100%, 50%)', 'hsl(0, 0%, 50%)' ] ];
	}

	public function testWritesAColorNotInTheFormItIsStoredInAsItIs(): void {
		$this->assertSame( [ 'red' ], $this->text( 'rgb', new StringValue( 'red' ) ) );
	}

	public function testWritesAValueOfAnotherShapeAsTheContextDoes(): void {
		$this->assertSame( [ '42' ], $this->text( 'rgb', new NumberValue( 42 ) ) );
	}

	/**
	 * @return string[]
	 */
	private function text( ?string $notation, StringValue|NumberValue $value ): array {
		return ( new ColorType() )->valueText(
			$value,
			new ColorProperty( new PropertyCore( description: '', required: false, default: null ), [], codeNotation: $notation ),
			new ValueTextFormatter( new PropertyTypeRegistry(), 'en', 'Yes', 'No', static fn (): string => '' )
		);
	}

}
