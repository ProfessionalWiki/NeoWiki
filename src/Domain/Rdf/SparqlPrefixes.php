<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Domain\Rdf;

/**
 * Lets a SPARQL query written in a wiki page use NeoWiki's native vocabulary without declaring it: the rdfs:, neo:,
 * neo-subj: and neo-schema: prefixes, and a Schema's name as the prefix of its properties, as in Artwork:Image.
 * A prefix the query declares itself is left to that declaration.
 */
readonly class SparqlPrefixes {

	// A capitalized name followed by a colon and a local name, not inside another name: Artwork:Image, not https://.
	private const string SCHEMA_PREFIX_PATTERN = '/(?<![\w\-:])(\p{Lu}[\w\-]*):[\w]/u';

	public function __construct(
		private RdfNamespaces $namespaces
	) {
	}

	public function prependTo( string $query ): string {
		$declarations = '';

		foreach ( $this->prefixesFor( $query ) as $label => $namespace ) {
			if ( !$this->declares( $query, $label ) ) {
				$declarations .= 'PREFIX ' . $label . ': <' . $namespace . "> \n";
			}
		}

		return $declarations . $query;
	}

	/**
	 * @return array<string, string>
	 */
	private function prefixesFor( string $query ): array {
		$map = $this->namespaces->prefixMap();

		$prefixes = [
			'rdfs' => $map['rdfs'],
			'neo' => $map['neo'],
			'neo-subj' => $map['neo-subj'],
			'neo-schema' => $map['neo-schema'],
		];

		preg_match_all( self::SCHEMA_PREFIX_PATTERN, $query, $matches );

		foreach ( $matches[1] as $schemaLabel ) {
			$prefixes[$schemaLabel] ??= $this->namespaces->propertyNamespace( $schemaLabel );
		}

		return $prefixes;
	}

	private function declares( string $query, string $label ): bool {
		return preg_match( '/\bPREFIX\s+' . preg_quote( $label, '/' ) . ':/i', $query ) === 1;
	}

}
