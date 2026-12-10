<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Application\Rdf;

use DateTimeImmutable;
use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Application\Rdf\SchemaRdfsDescriber;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\EdtfType;
use ProfessionalWiki\NeoWiki\Domain\Rdf\QuadList;
use ProfessionalWiki\NeoWiki\Domain\Rdf\RdfFormat;
use ProfessionalWiki\NeoWiki\Domain\Rdf\RdfNamespaces;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\EdtfProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\MonolingualTextProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\TextProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\UnregisteredTypeProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyCore;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinition;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinitions;
use ProfessionalWiki\NeoWiki\Domain\Schema\Schema;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaName;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaReference;
use ProfessionalWiki\NeoWiki\Infrastructure\Rdf\HardfRdfSerializer;
use ProfessionalWiki\NeoWiki\Tests\Data\TestProperty;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSchema;
use ProfessionalWiki\NeoWiki\Tests\Domain\Rdf\ParsedRdf;
use Psr\Log\NullLogger;

/**
 * @covers \ProfessionalWiki\NeoWiki\Application\Rdf\SchemaRdfsDescriber
 */
class SchemaRdfsDescriberTest extends TestCase {

	private const string PREFIXES = <<<TURTLE
		@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
		@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
		@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
		@prefix owl: <http://www.w3.org/2002/07/owl#> .
		@prefix dcterms: <http://purl.org/dc/terms/> .
		@prefix neo-schema: <https://wiki.example/schema/> .
		@prefix Person: <https://wiki.example/prop/Person/> .

		TURTLE;

	public function testSchemaBecomesALabelledClassWithItsDescription(): void {
		$this->assertSame(
			ParsedRdf::canonicalQuads( self::PREFIXES . <<<TURTLE
				neo-schema:Person a rdfs:Class ;
					rdfs:label "Person"@en ;
					rdfs:comment "A human being"@en .
				TURTLE ),
			$this->triplesOf( $this->personSchema( 'A human being', [] ) )
		);
	}

	public function testClassIsLabelledWithTheSchemaNameAsWritten(): void {
		$this->assertContains(
			"https://wiki.example/schema/Annual_attendance\t" . RdfNamespaces::RDFS . "label\t\"Annual attendance\"@en\t",
			$this->triplesOf( TestSchema::build( 'Annual attendance', '' ) )
		);
	}

	public function testSchemaLabelsTakeTheirLanguageInPlaceOfTheName(): void {
		$this->assertSame(
			ParsedRdf::canonicalQuads( self::PREFIXES . <<<TURTLE
				neo-schema:Person a rdfs:Class ;
					rdfs:label "Human"@en, "Mensch"@de .
				TURTLE ),
			$this->triplesOf( TestSchema::build( 'Person', '', labels: [ 'en' => 'Human', 'de' => 'Mensch' ] ) )
		);
	}

	public function testSchemaAndPropertyWithoutADescriptionHaveNoComment(): void {
		$this->assertSame(
			ParsedRdf::canonicalQuads( self::PREFIXES . <<<TURTLE
				neo-schema:Person a rdfs:Class ; rdfs:label "Person"@en .
				Person:Name a rdf:Property ; rdfs:label "Name"@en ; rdfs:domain neo-schema:Person ; rdfs:range xsd:string .
				TURTLE ),
			$this->triplesOf( $this->personSchema( '', [ 'Name' => TestProperty::buildText() ] ) )
		);
	}

	public function testPropertyDefinitionBecomesAPropertyWithItsSchemaAsDomain(): void {
		$this->assertSame(
			ParsedRdf::canonicalQuads( self::PREFIXES . <<<TURTLE
				neo-schema:Person a rdfs:Class ;
					rdfs:label "Person"@en .

				Person:Birth_date a rdf:Property ;
					rdfs:label "Birth date"@en ;
					rdfs:comment "Date of birth"@en ;
					rdfs:domain neo-schema:Person .
				TURTLE ),
			$this->triplesOf( $this->personSchema( '', [ 'Birth date' => TestProperty::buildDate( description: 'Date of birth' ) ] ) )
		);
	}

	public function testDescriptionIsUntaggedWhenTheContentLanguageIsNoLanguageTag(): void {
		$this->assertContains(
			"https://wiki.example/schema/Person\t" . RdfNamespaces::RDFS . "comment\t\"A human being\"\t",
			$this->turtleTriplesOf( $this->describeIn( 'not a tag', $this->personSchema( 'A human being', [] ) ) )
		);
	}

	public function testSchemaNameIsUntaggedWhenTheContentLanguageIsNoLanguageTag(): void {
		$this->assertContains(
			"https://wiki.example/schema/Person\t" . RdfNamespaces::RDFS . "label\t\"Person\"\t",
			$this->turtleTriplesOf( $this->describeIn( 'not a tag', $this->personSchema( '', [] ) ) )
		);
	}

	public function testDescriptionTagIsLowercaseAsTheLabelTagsAre(): void {
		$this->assertStringContainsString(
			'"A human being"@sr-cyrl',
			$this->turtleOf( $this->describeIn( 'sr-Cyrl', $this->personSchema( 'A human being', [] ) ) )
		);
	}

	public function testEverySchemaGivenIsProjected(): void {
		$this->assertSame(
			ParsedRdf::canonicalQuads( self::PREFIXES . <<<TURTLE
				neo-schema:Person a rdfs:Class ; rdfs:label "Person"@en .
				neo-schema:City a rdfs:Class ; rdfs:label "City"@en .
				TURTLE ),
			$this->triplesOf( $this->personSchema( '', [] ), TestSchema::build( 'City', '' ) )
		);
	}

	public function testPropertyLabelsTakeTheirLanguageInPlaceOfTheName(): void {
		$this->assertSame(
			[ '"Date of birth"@en', '"Geburtsdatum"@de' ],
			$this->objectsOf( $this->textPropertyWithLabels( [ 'en' => 'Date of birth', 'de' => 'Geburtsdatum' ] ), 'label' )
		);
	}

	public function testPropertyLabelUnderAnInvalidLanguageTagIsLeftOut(): void {
		$this->assertSame(
			[ '"Geburtsdatum"@de' ],
			$this->objectsOf( $this->textPropertyWithLabels( [ 'not a tag' => 'Date of birth', 'de' => 'Geburtsdatum' ] ), 'label' )
		);
	}

	public function testPropertyWhoseLabelsAllHaveInvalidLanguageTagsIsLabelledWithItsName(): void {
		$this->assertSame(
			[ '"Birth date"@en' ],
			$this->objectsOf( $this->textPropertyWithLabels( [ 'not a tag' => 'Date of birth' ] ), 'label' )
		);
	}

	/**
	 * @dataProvider literalPropertyProvider
	 */
	public function testPropertyOfALiteralTypeHasTheDatatypeTheProjectionEmitsAsRange(
		PropertyDefinition $property,
		string $range
	): void {
		$this->assertSame( [ $range ], $this->objectsOf( $property, 'range' ) );
	}

	public static function literalPropertyProvider(): iterable {
		yield 'text' => [ TestProperty::buildText(), 'http://www.w3.org/2001/XMLSchema#string' ];
		yield 'select' => [ TestProperty::buildSelect(), 'http://www.w3.org/2001/XMLSchema#string' ];
		yield 'number' => [ TestProperty::buildNumber(), 'http://www.w3.org/2001/XMLSchema#decimal' ];
		yield 'boolean' => [ TestProperty::buildBoolean(), 'http://www.w3.org/2001/XMLSchema#boolean' ];
		yield 'dateTime' => [ TestProperty::buildDateTime(), 'http://www.w3.org/2001/XMLSchema#dateTime' ];
		yield 'monolingualText' => [
			new MonolingualTextProperty( self::core(), multiple: false, uniqueLanguages: false, minLength: null, maxLength: null ),
			'http://www.w3.org/1999/02/22-rdf-syntax-ns#langString',
		];
		yield 'edtf' => [ new EdtfProperty( self::core(), showAs: null ), 'http://id.loc.gov/datatypes/edtf/EDTF' ];
	}

	public function testUrlPropertyRangesOverEveryResource(): void {
		$this->assertSame( [ RdfNamespaces::RDFS . 'Resource' ], $this->objectsOf( TestProperty::buildUrl(), 'range' ) );
	}

	public function testDatePropertyHasNoRange(): void {
		$this->assertSame( [], $this->objectsOf( TestProperty::buildDate(), 'range' ) );
	}

	public function testPropertyOfAnUnregisteredTypeHasNoRange(): void {
		$this->assertSame( [], $this->objectsOf( new UnregisteredTypeProperty( self::core(), EdtfType::NAME, [] ), 'range' ) );
	}

	public function testRelationToOneSchemaHasThatSchemasClassAsRange(): void {
		$this->assertSame(
			[ 'https://wiki.example/schema/City' ],
			$this->objectsOf( TestProperty::buildRelation( targetSchemas: [ 'City' ] ), 'range' )
		);
	}

	public function testRelationToSeveralSchemasHasNoRange(): void {
		$this->assertSame( [], $this->objectsOf( TestProperty::buildRelation( targetSchemas: [ 'City', 'Place' ] ), 'range' ) );
	}

	public function testRelationToASchemaOfAnotherSourceHasNoRange(): void {
		$this->assertSame(
			[],
			$this->objectsOf(
				TestProperty::buildRelation( targetSchemas: [ SchemaReference::sourced( 'otherwiki', new SchemaName( 'City' ) ) ] ),
				'range'
			)
		);
	}

	public function testOntologyIsTheSchemaNamespaceNamedAfterTheWiki(): void {
		$this->assertSame(
			ParsedRdf::canonicalQuads( self::PREFIXES . <<<TURTLE
				neo-schema: a owl:Ontology ;
					rdfs:label "Example Wiki" .
				TURTLE ),
			$this->ontologyTriplesOf( licenceUrl: null, modified: null )
		);
	}

	public function testOntologyIsVersionedByWhenItsSchemasWereLastModified(): void {
		$this->assertSame(
			ParsedRdf::canonicalQuads( self::PREFIXES . <<<TURTLE
				neo-schema: a owl:Ontology ;
					rdfs:label "Example Wiki" ;
					owl:versionInfo "2026-12-01T10:30:00Z" ;
					dcterms:modified "2026-12-01T10:30:00Z"^^xsd:dateTime .
				TURTLE ),
			$this->ontologyTriplesOf( licenceUrl: null, modified: new DateTimeImmutable( '2026-12-01T10:30:00Z' ) )
		);
	}

	public function testOntologyIsLicensedUnderTheLicenceUrl(): void {
		$this->assertContains(
			"https://wiki.example/schema/\thttp://purl.org/dc/terms/license\thttps://creativecommons.org/licenses/by/4.0/\t",
			$this->ontologyTriplesOf( licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', modified: null )
		);
	}

	/**
	 * @param array<string, string> $labels
	 */
	private static function core( array $labels = [] ): PropertyCore {
		return new PropertyCore( description: '', required: false, default: null, labels: $labels );
	}

	/**
	 * @param array<string, PropertyDefinition> $properties
	 */
	private function personSchema( string $description, array $properties ): Schema {
		return TestSchema::build( 'Person', $description, new PropertyDefinitions( $properties ) );
	}

	/**
	 * @param array<string, string> $labels
	 */
	private function textPropertyWithLabels( array $labels ): TextProperty {
		return new TextProperty( self::core( $labels ), multiple: false, uniqueItems: false, minLength: null, maxLength: null );
	}

	private function describeIn( string $contentLanguage, Schema ...$schemas ): QuadList {
		return $this->newDescriber( licenceUrl: null, contentLanguage: $contentLanguage )->describe( ...$schemas );
	}

	private function newDescriber( ?string $licenceUrl, string $contentLanguage ): SchemaRdfsDescriber {
		return new SchemaRdfsDescriber(
			new RdfNamespaces( 'https://wiki.example' ),
			wikiName: 'Example Wiki',
			licenceUrl: $licenceUrl,
			contentLanguage: $contentLanguage
		);
	}

	/**
	 * @return list<string>
	 */
	private function triplesOf( Schema ...$schemas ): array {
		return $this->turtleTriplesOf( $this->describeIn( 'en', ...$schemas ) );
	}

	/**
	 * @return list<string>
	 */
	private function ontologyTriplesOf( ?string $licenceUrl, ?DateTimeImmutable $modified ): array {
		return $this->turtleTriplesOf(
			$this->newDescriber( licenceUrl: $licenceUrl, contentLanguage: 'en' )->describeOntology( $modified )
		);
	}

	/**
	 * @return list<string>
	 */
	private function turtleTriplesOf( QuadList $quads ): array {
		return ParsedRdf::canonicalQuads( $this->turtleOf( $quads ) );
	}

	/**
	 * The parser behind turtleTriplesOf() lowercases every language tag, so a test of tag case reads this instead.
	 */
	private function turtleOf( QuadList $quads ): string {
		return HardfRdfSerializer::withPrefixes( [], new NullLogger() )->serialize( $quads, RdfFormat::Turtle );
	}

	/**
	 * @return list<string> The objects of the property's triples with the given RDFS predicate, in Turtle notation.
	 */
	private function objectsOf( PropertyDefinition $property, string $rdfsPredicate ): array {
		$subjectAndPredicate = "https://wiki.example/prop/Person/Birth_date\t" . RdfNamespaces::RDFS . $rdfsPredicate . "\t";
		$objects = [];

		foreach ( $this->triplesOf( $this->personSchema( '', [ 'Birth date' => $property ] ) ) as $triple ) {
			if ( str_starts_with( $triple, $subjectAndPredicate ) ) {
				$objects[] = explode( "\t", $triple )[2];
			}
		}

		return $objects;
	}

}
