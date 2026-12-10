<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application\Rdf;

use DateTimeImmutable;
use ProfessionalWiki\NeoWiki\Domain\LanguageTag;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\BooleanType;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\DateTimeType;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\EdtfType;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\MonolingualTextType;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\NumberType;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\SelectType;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\TextType;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\UrlType;
use ProfessionalWiki\NeoWiki\Domain\Rdf\Iri;
use ProfessionalWiki\NeoWiki\Domain\Rdf\Literal;
use ProfessionalWiki\NeoWiki\Domain\Rdf\Quad;
use ProfessionalWiki\NeoWiki\Domain\Rdf\QuadList;
use ProfessionalWiki\NeoWiki\Domain\Rdf\RdfLiteralFactory;
use ProfessionalWiki\NeoWiki\Domain\Rdf\RdfNamespaces;
use ProfessionalWiki\NeoWiki\Domain\Rdf\RdfTerm;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\RelationProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\UnregisteredTypeProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinition;
use ProfessionalWiki\NeoWiki\Domain\Schema\Schema;

/**
 * Describes Schemas in RDF Schema, in the vocabulary the native projection uses: each Schema as a class, and
 * each of its Property Definitions as a property with the Schema as domain. Descriptions, and the names of Schemas and
 * properties without labels, are taken to be in the wiki's content language.
 *
 * The vocabulary IRIs are built once and shared by every quad, which keeps a whole wiki's description small.
 */
class SchemaRdfsDescriber {

	private readonly Iri $graph;
	private readonly Iri $type;
	private readonly Iri $label;
	private readonly Iri $comment;
	private readonly Iri $domain;
	private readonly Iri $range;
	private readonly Iri $class;
	private readonly Iri $property;
	private readonly Iri $string;
	private readonly Iri $langString;
	private readonly ?string $contentLanguageTag;

	/**
	 * @var array<string, Iri> Keyed by Property Type name, for the types whose values project to one datatype or class.
	 */
	private readonly array $ranges;

	public function __construct(
		private readonly RdfNamespaces $namespaces,
		private readonly string $wikiName,
		private readonly ?string $licenceUrl,
		string $contentLanguage,
	) {
		$this->graph = $namespaces->schemaGraph();
		$this->type = $namespaces->rdfType();
		$this->label = $namespaces->rdfsLabel();
		$this->comment = $namespaces->rdfs( 'comment' );
		$this->domain = $namespaces->rdfs( 'domain' );
		$this->range = $namespaces->rdfs( 'range' );
		$this->class = $namespaces->rdfs( 'Class' );
		$this->property = $namespaces->rdf( 'Property' );
		$this->string = $namespaces->xsd( 'string' );
		$this->langString = $namespaces->rdf( 'langString' );
		$this->ranges = $this->newRanges();
		// Lowercase, as the Schemas' label tags are.
		$this->contentLanguageTag = LanguageTag::isValid( $contentLanguage ) ? strtolower( $contentLanguage ) : null;
	}

	/**
	 * @param ?DateTimeImmutable $modified When the newest revision of the described Schemas was saved, null when it
	 *   describes none.
	 */
	public function describeOntology( ?DateTimeImmutable $modified ): QuadList {
		$ontology = $this->namespaces->schemaOntology();

		$quads = [
			$this->quad( $ontology, $this->type, $this->namespaces->owl( 'Ontology' ) ),
			$this->quad( $ontology, $this->label, new Literal( $this->wikiName, $this->string ) ),
		];

		if ( $this->licenceUrl !== null ) {
			$quads[] = $this->quad( $ontology, $this->namespaces->dctermsLicense(), new Iri( $this->licenceUrl ) );
		}

		if ( $modified !== null ) {
			$modifiedLiteral = RdfLiteralFactory::dateTime( $modified );
			$quads[] = $this->quad( $ontology, $this->namespaces->owl( 'versionInfo' ), new Literal( $modifiedLiteral->lexicalForm, $this->string ) );
			$quads[] = $this->quad( $ontology, $this->namespaces->dctermsModified(), $modifiedLiteral );
		}

		return new QuadList( ...$quads );
	}

	public function describe( Schema ...$schemas ): QuadList {
		return new QuadList( ...array_merge( ...array_map( $this->schemaQuads( ... ), $schemas ) ) );
	}

	/**
	 * @return Quad[]
	 */
	private function schemaQuads( Schema $schema ): array {
		$class = $this->namespaces->schemaClass( $schema->getName() );

		$quads = [
			$this->quad( $class, $this->type, $this->class ),
			...$this->labelQuads( $class, $schema->getName()->getText(), $schema->getLabels() ),
			...$this->commentQuads( $class, $schema->getDescription() ),
		];

		foreach ( $schema->getAllProperties()->asMap() as $name => $property ) {
			array_push( $quads, ...$this->propertyQuads( $schema, $class, (string)$name, $property ) );
		}

		return $quads;
	}

	/**
	 * @return Quad[]
	 */
	private function propertyQuads( Schema $schema, Iri $class, string $name, PropertyDefinition $property ): array {
		$iri = $this->namespaces->property( $schema->getName(), $name );

		$quads = [
			$this->quad( $iri, $this->type, $this->property ),
			...$this->labelQuads( $iri, $name, $property->getLabels() ),
			...$this->commentQuads( $iri, $property->getDescription() ),
			$this->quad( $iri, $this->domain, $class ),
		];

		$range = $this->rangeOf( $property );

		if ( $range !== null ) {
			$quads[] = $this->quad( $iri, $this->range, $range );
		}

		return $quads;
	}

	/**
	 * @param array<string, string> $labels
	 * @return Quad[]
	 */
	private function labelQuads( Iri $resource, string $name, array $labels ): array {
		$literals = [];

		foreach ( $labels as $language => $text ) {
			// Save-time validation can be bypassed by an import, and a Literal refuses an invalid tag.
			if ( LanguageTag::isValid( (string)$language ) ) {
				$literals[] = RdfLiteralFactory::languageTagged( $text, (string)$language );
			}
		}

		return array_map(
			fn ( Literal $label ): Quad => $this->quad( $resource, $this->label, $label ),
			$literals === [] ? [ $this->contentLanguageLiteral( $name ) ] : $literals
		);
	}

	/**
	 * @return Quad[]
	 */
	private function commentQuads( Iri $resource, string $description ): array {
		if ( $description === '' ) {
			return [];
		}

		return [ $this->quad( $resource, $this->comment, $this->contentLanguageLiteral( $description ) ) ];
	}

	private function contentLanguageLiteral( string $text ): Literal {
		return $this->contentLanguageTag === null
			? new Literal( $text, $this->string )
			: new Literal( $text, $this->langString, $this->contentLanguageTag );
	}

	/**
	 * What the native projection emits for the property's values. An extension's Property Type gets no range,
	 * since its RDF value mapper does not declare a datatype, and neither does a type the wiki has not enabled,
	 * whose values are not projected.
	 */
	private function rangeOf( PropertyDefinition $property ): ?Iri {
		if ( $property instanceof RelationProperty ) {
			return $this->relationRange( $property );
		}

		if ( $property instanceof UnregisteredTypeProperty ) {
			return null;
		}

		return $this->ranges[$property->getPropertyType()] ?? null;
	}

	/**
	 * @return array<string, Iri>
	 */
	private function newRanges(): array {
		return [
			TextType::NAME => $this->string,
			SelectType::NAME => $this->string,
			// Whole numbers project as xsd:integer, which XSD derives from xsd:decimal.
			NumberType::NAME => $this->namespaces->xsd( 'decimal' ),
			BooleanType::NAME => $this->namespaces->xsd( 'boolean' ),
			DateTimeType::NAME => $this->namespaces->xsd( 'dateTime' ),
			MonolingualTextType::NAME => $this->langString,
			EdtfType::NAME => new Iri( RdfNamespaces::EDTF_DATATYPE ),
			// A url value projects as an IRI or, when it is not an absolute IRI, as an xsd:anyURI literal.
			UrlType::NAME => $this->namespaces->rdfs( 'Resource' ),
			// None for date: a date value projects as xsd:date, xsd:gYearMonth or xsd:gYear by its precision, three
			// disjoint datatypes.
		];
	}

	/**
	 * Several ranges on one property intersect, so a relation to several Schemas gets none. A Schema of
	 * another Source has no class IRI of its own yet.
	 */
	private function relationRange( RelationProperty $property ): ?Iri {
		$targets = $property->getTargetSchemas();

		if ( count( $targets ) !== 1 || !$targets[0]->isLocal() ) {
			return null;
		}

		return $this->namespaces->schemaClass( $targets[0]->name );
	}

	private function quad( Iri $subject, Iri $predicate, RdfTerm $object ): Quad {
		return new Quad( $subject, $predicate, $object, $this->graph );
	}

}
