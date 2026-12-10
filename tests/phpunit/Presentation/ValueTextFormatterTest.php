<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Presentation;

use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Domain\Relation\Relation;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\EdtfProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\EdtfShowAs;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\SelectOption;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyCore;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinition;
use ProfessionalWiki\NeoWiki\Domain\Value\BooleanValue;
use ProfessionalWiki\NeoWiki\Domain\Value\MonolingualText;
use ProfessionalWiki\NeoWiki\Domain\Value\MonolingualTextValue;
use ProfessionalWiki\NeoWiki\Domain\Value\NeoValue;
use ProfessionalWiki\NeoWiki\Domain\Value\NumberValue;
use ProfessionalWiki\NeoWiki\Domain\Value\RelationValue;
use ProfessionalWiki\NeoWiki\Domain\Value\StringValue;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\PropertyTypeRegistry;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\EdtfType;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\TextType;
use ProfessionalWiki\NeoWiki\Presentation\ValueTextFormatter;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSources;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\DefinitionReportingPropertyType;
use ProfessionalWiki\NeoWiki\Tests\Data\TestProperty;
use ProfessionalWiki\NeoWiki\Tests\Data\TestRelation;

/**
 * @covers \ProfessionalWiki\NeoWiki\Presentation\ValueTextFormatter
 */
class ValueTextFormatterTest extends TestCase {

	/**
	 * @dataProvider numberProvider
	 */
	public function testShowsANumberWithThePrecisionItsPropertySets( int|float $number, int|float|null $precision, string $text ): void {
		$this->assertSame( [ $text ], $this->texts( TestProperty::buildNumber( precision: $precision ), new NumberValue( $number ) ) );
	}

	public static function numberProvider(): iterable {
		yield 'rounded to whole numbers' => [ 1000.5, 0, '1001' ];
		yield 'padded to two decimals' => [ 1000.5, 2, '1000.50' ];
		yield 'as entered without a precision' => [ 1000.5, null, '1000.5' ];
		yield 'a whole number as entered' => [ 1999, null, '1999' ];
		yield 'a whole decimal number without its fraction' => [ 2.0, null, '2' ];
		yield 'as entered for a precision no View can show' => [ 1000.5, 101, '1000.5' ];
	}

	public function testShowsEachTextPartLeavingOutBlankOnes(): void {
		$this->assertSame( [ 'Berlin', 'Paris' ], $this->texts( TestProperty::buildText(), new StringValue( 'Berlin', ' ', 'Paris' ) ) );
	}

	public function testShowsABooleanInWords(): void {
		$this->assertSame( [ 'Yes' ], $this->texts( TestProperty::buildBoolean(), new BooleanValue( true ) ) );
		$this->assertSame( [ 'No' ], $this->texts( TestProperty::buildBoolean(), new BooleanValue( false ) ) );
	}

	public function testShowsTheLabelOfASelectOptionOrTheStoredValueOfAnOptionItLacks(): void {
		$property = TestProperty::buildSelect(
			options: [ new SelectOption( 'o1', 'Active' ), new SelectOption( 'o2', 'Closed' ) ],
			multiple: true
		);

		$this->assertSame( [ 'Closed', 'o9' ], $this->texts( $property, new StringValue( 'o2', 'o9' ) ) );
	}

	public function testShowsTheLabelOfEachRelationTarget(): void {
		$texts = $this->texts(
			TestProperty::buildRelation(),
			new RelationValue( TestRelation::build( targetId: 's1target1111111' ), TestRelation::build( targetId: 's1target2222222' ) )
		);

		$this->assertSame( [ 'Label of s1target1111111', 'Label of s1target2222222' ], $texts );
	}

	public function testShowsTheTextOfEachMonolingualTextPart(): void {
		$value = new MonolingualTextValue( new MonolingualText( 'Onwards', 'en' ), new MonolingualText( 'Vorwärts', 'de' ) );

		$this->assertSame( [ 'Onwards', 'Vorwärts' ], $this->texts( TestProperty::buildText(), $value ) );
	}

	/**
	 * @dataProvider dateProvider
	 */
	public function testShowsADateToItsPrecisionInTheLanguage( string $date, string $text ): void {
		$this->assertSame( [ $text ], $this->texts( TestProperty::buildDate(), new StringValue( $date ) ) );
	}

	public static function dateProvider(): iterable {
		yield 'a year' => [ '2025', '2025' ];
		yield 'a month' => [ '2025-06', 'Jun 2025' ];
		yield 'a day' => [ '2025-06-15', 'Jun 15, 2025' ];
		yield 'a day before the Gregorian calendar began, in it as the browser reads it' => [ '1500-06-15', 'Jun 15, 1500' ];
		yield 'a day a millennium back' => [ '1000-01-01', 'Jan 1, 1000' ];
		yield 'as stored, when not a date' => [ 'soon', 'soon' ];
	}

	public function testShowsADateAndTimeInTheLanguage(): void {
		[ $text ] = $this->texts( TestProperty::buildDateTime(), new StringValue( '2025-06-15T14:22:23Z' ) );

		$this->assertStringContainsString( 'Jun 15, 2025', $text );
		$this->assertStringContainsString( '22:23', $text );
	}

	public function testShowsADateAndTimeThatIsNotOneAsStored(): void {
		$this->assertSame( [ '2025' ], $this->texts( TestProperty::buildDateTime(), new StringValue( '2025' ) ) );
	}

	public function testShowsAnEdtfDateInWordsByDefault(): void {
		[ $text ] = $this->texts( $this->edtfProperty( null ), new StringValue( '1985?' ) );

		$this->assertNotSame( '1985?', $text );
		$this->assertStringContainsString( '1985', $text );
	}

	public function testShowsAnEdtfDateAsWrittenWhereItsPropertySaysSo(): void {
		$this->assertSame( [ '1985?' ], $this->texts( $this->edtfProperty( EdtfShowAs::Edtf ), new StringValue( '1985?' ) ) );
	}

	public function testShowsAnEdtfDateAsWrittenWithItsWordsWhereItsPropertySaysSo(): void {
		[ $text ] = $this->texts( $this->edtfProperty( EdtfShowAs::EdtfAndWords ), new StringValue( '1985?' ) );

		$this->assertStringStartsWith( '1985? (', $text );
	}

	public function testShowsAValueAsItsPropertyTypeWritesIt(): void {
		$types = $this->typesWithEdtf();
		$types->registerType( new DefinitionReportingPropertyType( TextType::NAME ) );

		$this->assertSame(
			[ 'definition of type text' ],
			$this->formatter( $types )->texts( TestProperty::buildText(), new StringValue( 'Berlin' ) )
		);
	}

	public function testShowsAValueOfATypeNoExtensionRegistersAsItIsStored(): void {
		$property = TestProperty::buildSelect( options: [ new SelectOption( 'o1', 'Active' ) ] );

		$this->assertSame( [ 'o1' ], $this->formatter( new PropertyTypeRegistry() )->texts( $property, new StringValue( 'o1' ) ) );
	}

	/**
	 * @return string[]
	 */
	private function texts( PropertyDefinition $property, NeoValue $value ): array {
		return $this->formatter( $this->typesWithEdtf() )->texts( $property, $value );
	}

	private function formatter( PropertyTypeRegistry $types ): ValueTextFormatter {
		return new ValueTextFormatter(
			$types,
			'en',
			'Yes',
			'No',
			static fn ( Relation $relation ): string => 'Label of ' . $relation->targetId->text
		);
	}

	private function typesWithEdtf(): PropertyTypeRegistry {
		$registry = TestSources::newPropertyTypeRegistry();
		$registry->registerType( new EdtfType() );

		return $registry;
	}

	private function edtfProperty( ?EdtfShowAs $showAs ): EdtfProperty {
		return new EdtfProperty( new PropertyCore( description: '', required: false, default: null ), $showAs );
	}

}
