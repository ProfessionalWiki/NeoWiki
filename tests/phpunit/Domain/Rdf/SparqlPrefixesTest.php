<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Domain\Rdf;

use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Domain\Rdf\RdfNamespaces;
use ProfessionalWiki\NeoWiki\Domain\Rdf\SparqlPrefixes;

/**
 * @covers \ProfessionalWiki\NeoWiki\Domain\Rdf\SparqlPrefixes
 */
class SparqlPrefixesTest extends TestCase {

	private function prefixed( string $query ): string {
		return ( new SparqlPrefixes( new RdfNamespaces( 'https://wiki.example' ) ) )->prependTo( $query );
	}

	public function testDeclaresTheNativeVocabularyPrefixes(): void {
		$query = $this->prefixed( 'SELECT ?s WHERE { ?s rdfs:label ?l }' );

		$this->assertStringContainsString( 'PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>', $query );
		$this->assertStringContainsString( 'PREFIX neo: <https://wiki.example/ontology/>', $query );
		$this->assertStringContainsString( 'PREFIX neo-subj: <https://wiki.example/entity/>', $query );
		$this->assertStringContainsString( 'PREFIX neo-schema: <https://wiki.example/schema/>', $query );
	}

	public function testEndsWithTheQueryUnchanged(): void {
		$this->assertStringEndsWith(
			'SELECT ?s WHERE { ?s rdfs:label ?l }',
			$this->prefixed( 'SELECT ?s WHERE { ?s rdfs:label ?l }' )
		);
	}

	public function testDeclaresACapitalizedPrefixAsTheSchemaOfItsProperties(): void {
		$this->assertStringContainsString(
			'PREFIX Artwork: <https://wiki.example/prop/Artwork/>',
			$this->prefixed( 'SELECT ?a WHERE { ?a Artwork:Located_at ?m }' )
		);
	}

	public function testDeclaresEachSchemaPrefixOnce(): void {
		$query = $this->prefixed( 'SELECT ?a WHERE { ?a Artwork:Image ?i ; Artwork:Year ?y }' );

		$this->assertSame( 1, substr_count( $query, 'PREFIX Artwork:' ) );
	}

	public function testDeclaresASchemaWhoseNameHoldsAnUnderscore(): void {
		$this->assertStringContainsString(
			'PREFIX Annual_attendance: <https://wiki.example/prop/Annual_attendance/>',
			$this->prefixed( 'SELECT ?v WHERE { ?a Annual_attendance:Visitors ?v }' )
		);
	}

	public function testLeavesOutAPrefixTheQueryDeclaresItself(): void {
		$query = $this->prefixed( 'PREFIX rdfs: <http://example.org/other#> PREFIX Artwork: <http://example.org/a/> ' .
			'SELECT ?a WHERE { ?a Artwork:Image ?i ; rdfs:label ?l }' );

		$this->assertSame( 1, substr_count( $query, 'PREFIX rdfs:' ) );
		$this->assertSame( 1, substr_count( $query, 'PREFIX Artwork:' ) );
	}

	public function testDoesNotTakeAnIriSchemeForASchema(): void {
		$query = $this->prefixed( 'SELECT ?a WHERE { ?a <https://example.org/Image> ?i }' );

		$this->assertStringNotContainsString( 'PREFIX https:', $query );
	}

}
