<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints;

use Closure;
use InvalidArgumentException;
use ProfessionalWiki\NeoWiki\Application\RevisionPolicy;
use ProfessionalWiki\NeoWiki\Application\RevisionPolicyRegistry;
use ProfessionalWiki\NeoWiki\Domain\EditNotice\SubjectEditNoticeProvider;
use ProfessionalWiki\NeoWiki\Domain\EditNotice\SubjectEditNoticeProviderRegistry;
use ProfessionalWiki\NeoWiki\Domain\GraphDatabase\GraphDatabasePlugin;
use ProfessionalWiki\NeoWiki\Domain\GraphDatabase\GraphDatabasePluginRegistry;
use ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyDeclaration;
use ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyDeclarationRegistry;
use ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyProvider;
use ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyProviderRegistry;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\PropertyType;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\PropertyTypeRegistry;
use ProfessionalWiki\NeoWiki\Domain\Rdf\RdfTerm;
use ProfessionalWiki\NeoWiki\Domain\Rdf\RdfValueMapperRegistry;
use ProfessionalWiki\NeoWiki\Domain\Source\Source;
use ProfessionalWiki\NeoWiki\Domain\Source\SourceRegistry;
use ProfessionalWiki\NeoWiki\Domain\Value\NeoValue;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Persistence\Neo4jValueBuilderRegistry;

readonly class NeoWikiRegistrar {

	public function __construct(
		private PropertyTypeRegistry $propertyTypeRegistry,
		private Neo4jValueBuilderRegistry $valueBuilderRegistry,
		private PagePropertyProviderRegistry $pagePropertyProviderRegistry,
		private PagePropertyDeclarationRegistry $pagePropertyDeclarationRegistry,
		private GraphDatabasePluginRegistry $graphDatabasePluginRegistry,
		private RdfValueMapperRegistry $rdfValueMapperRegistry,
		private SubjectEditNoticeProviderRegistry $subjectEditNoticeProviderRegistry,
		private RevisionPolicyRegistry $revisionPolicyRegistry,
		private SourceRegistry $sourceRegistry,
	) {
	}

	public function addPropertyType( PropertyType $type ): void {
		$this->propertyTypeRegistry->registerType( $type );
	}

	/**
	 * @param callable(NeoValue): mixed $builder
	 */
	public function addNeo4jValueBuilder( string $propertyTypeName, callable $builder ): void {
		$this->valueBuilderRegistry->registerBuilder( $propertyTypeName, $builder );
	}

	/**
	 * Registers a Neo4j node property that a Statement of the Property Type writes beside its own, under its
	 * Property's name followed by the suffix. Where the Schema or the Subject has a Property of that name, the node
	 * property holds that Property instead.
	 *
	 * @param callable(NeoValue): mixed $builder
	 */
	public function addNeo4jSuffixedValueBuilder( string $propertyTypeName, string $suffix, callable $builder ): void {
		$this->valueBuilderRegistry->registerSuffixedBuilder( $propertyTypeName, $suffix, $builder );
	}

	/**
	 * Registers how a Property Type's value projects to RDF terms for the native RDF export: a list of
	 * literals, or IRIs for values that denote a resource.
	 *
	 * @param callable(NeoValue): RdfTerm[] $mapper
	 */
	public function addRdfValueMapper( string $propertyTypeName, callable $mapper ): void {
		$this->rdfValueMapperRegistry->registerMapper( $propertyTypeName, $mapper );
	}

	/**
	 * Registers a source of messages shown to users before they edit a Subject. Providers are
	 * consulted in registration order, after the notices wiki admins write as interface messages.
	 */
	public function addSubjectEditNoticeProvider( SubjectEditNoticeProvider $provider ): void {
		$this->subjectEditNoticeProviderRegistry->addProvider( $provider );
	}

	/**
	 * A single slot, unlike the add* registrations: a second policy is refused with a warning and the
	 * first one keeps deciding.
	 */
	public function setRevisionPolicy( RevisionPolicy $policy ): void {
		$this->revisionPolicyRegistry->setPolicy( $policy );
	}

	public function addPagePropertyProvider( PagePropertyProvider $provider ): void {
		$this->pagePropertyProviderRegistry->addProvider( $provider );
	}

	/**
	 * Replaces an earlier declaration of the same key, a built-in Page Property's included.
	 */
	public function addPagePropertyDeclaration( PagePropertyDeclaration $declaration ): void {
		$this->pagePropertyDeclarationRegistry->addDeclaration( $declaration );
	}

	/**
	 * Registers a graph database backend to project page changes into.
	 *
	 * The name identifies the backend across runs and installs: a graph rebuild is scoped to one store
	 * by it, and its run records are filed under it. Pick a stable one, and namespace it to your
	 * extension so it cannot collide with another's — a name already taken is ignored.
	 */
	public function addGraphDatabasePlugin( string $name, GraphDatabasePlugin $plugin ): void {
		$this->graphDatabasePluginRegistry->addPlugin( $name, $plugin );
	}

	/**
	 * Registers a Source to resolve Subjects and Schemas from (ADR 23).
	 *
	 * The key is what a Subject id names before its colon, so it identifies the Source across runs and
	 * installs: pick a stable one and namespace it to your extension. It must be a letter followed by
	 * up to 63 letters, digits, underscores or hyphens; anything else throws. Registering a key already
	 * taken replaces that Source, except the wiki's own key (the MediaWiki Wiki ID), which is refused.
	 *
	 * Pass a closure returning the Source rather than the Source itself when building it is not free:
	 * it is called at most once, the first time something resolves that Source.
	 *
	 * @param Source|Closure(): Source $source
	 *
	 * @throws InvalidArgumentException
	 */
	public function addSource( string $key, Source|Closure $source ): void {
		$this->sourceRegistry->registerSource( $key, $source );
	}

}
