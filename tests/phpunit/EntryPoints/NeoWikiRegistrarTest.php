<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints;

use PHPUnit\Framework\TestCase;
use ProfessionalWiki\NeoWiki\Domain\GraphDatabase\GraphDatabasePluginRegistry;
use ProfessionalWiki\NeoWiki\Domain\EditNotice\SubjectEditNoticeProviderRegistry;
use ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyDeclaration;
use ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyDeclarationRegistry;
use ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyProviderRegistry;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\PropertyTypeRegistry;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\TextType;
use ProfessionalWiki\NeoWiki\Domain\Rdf\RdfValueMapperRegistry;
use ProfessionalWiki\NeoWiki\Application\RevisionPolicyRegistry;
use ProfessionalWiki\NeoWiki\Domain\Source\SourceRegistry;
use ProfessionalWiki\NeoWiki\Domain\Value\StringValue;
use ProfessionalWiki\NeoWiki\Tests\Data\TestSubjectIds;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\FixedRevisionPolicy;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\InMemorySource;
use ProfessionalWiki\NeoWiki\EntryPoints\NeoWikiRegistrar;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Persistence\Neo4jValueBuilderRegistry;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\SpyGraphDatabasePlugin;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\StubSubjectEditNoticeProvider;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\StubPagePropertyProvider;

/**
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\NeoWikiRegistrar
 */
class NeoWikiRegistrarTest extends TestCase {

	public function testAddPropertyTypeRegistersInRegistry(): void {
		$propertyTypeRegistry = new PropertyTypeRegistry();
		$registrar = $this->newRegistrar( propertyTypeRegistry: $propertyTypeRegistry );

		$registrar->addPropertyType( new TextType() );

		$this->assertNotNull( $propertyTypeRegistry->getType( 'text' ) );
	}

	public function testAddNeo4jValueBuilderRegistersInRegistry(): void {
		$valueBuilderRegistry = new Neo4jValueBuilderRegistry();
		$registrar = $this->newRegistrar( valueBuilderRegistry: $valueBuilderRegistry );

		$registrar->addNeo4jValueBuilder( 'custom', static fn() => 'value' );

		$this->assertTrue( $valueBuilderRegistry->hasBuilder( 'custom' ) );
	}

	public function testAddNeo4jSuffixedValueBuilderRegistersInRegistry(): void {
		$valueBuilderRegistry = new Neo4jValueBuilderRegistry();
		$registrar = $this->newRegistrar( valueBuilderRegistry: $valueBuilderRegistry );

		$registrar->addNeo4jSuffixedValueBuilder( 'custom', '_extra', static fn() => 'value' );

		$this->assertSame(
			[ '_extra' => 'value' ],
			$valueBuilderRegistry->buildSuffixedValues( 'custom', new StringValue( 'x' ) )
		);
	}

	public function testAddPagePropertyProviderRegistersInRegistry(): void {
		$providerRegistry = new PagePropertyProviderRegistry();
		$registrar = $this->newRegistrar( pagePropertyProviderRegistry: $providerRegistry );

		$provider = new StubPagePropertyProvider( [ 'foo' => 'bar' ] );
		$registrar->addPagePropertyProvider( $provider );

		$this->assertSame( [ $provider ], $providerRegistry->getProviders() );
	}

	public function testAddPagePropertyDeclarationRegistersInRegistry(): void {
		$declarationRegistry = new PagePropertyDeclarationRegistry();
		$registrar = $this->newRegistrar( pagePropertyDeclarationRegistry: $declarationRegistry );

		$declaration = new PagePropertyDeclaration(
			key: 'myext_reviewState',
			propertyType: 'text',
			multiple: true,
			labelMessageKey: 'myext-page-property-reviewstate'
		);

		$registrar->addPagePropertyDeclaration( $declaration );

		$this->assertSame( [ 'myext_reviewState' => $declaration ], $declarationRegistry->getDeclarations() );
	}

	public function testAddGraphDatabasePluginRegistersInRegistryUnderItsName(): void {
		$pluginRegistry = new GraphDatabasePluginRegistry();
		$registrar = $this->newRegistrar( graphDatabasePluginRegistry: $pluginRegistry );

		$plugin = new SpyGraphDatabasePlugin();
		$registrar->addGraphDatabasePlugin( 'my-store', $plugin );

		$this->assertSame( [ 'my-store' => $plugin ], $pluginRegistry->getPlugins() );
	}

	public function testAddRdfValueMapperRegistersInRegistry(): void {
		$rdfValueMapperRegistry = new RdfValueMapperRegistry();
		$registrar = $this->newRegistrar( rdfValueMapperRegistry: $rdfValueMapperRegistry );

		$registrar->addRdfValueMapper( 'custom', static fn() => [] );

		$this->assertTrue( $rdfValueMapperRegistry->hasMapper( 'custom' ) );
	}

	public function testAddSubjectEditNoticeProviderRegistersInRegistry(): void {
		$noticeRegistry = new SubjectEditNoticeProviderRegistry();
		$registrar = $this->newRegistrar( subjectEditNoticeProviderRegistry: $noticeRegistry );
		$provider = new StubSubjectEditNoticeProvider( [] );

		$registrar->addSubjectEditNoticeProvider( $provider );

		$this->assertSame( [ $provider ], $noticeRegistry->getProviders() );
	}

	public function testRegistersTheRevisionPolicy(): void {
		$policyRegistry = new RevisionPolicyRegistry();
		$registrar = $this->newRegistrar( revisionPolicyRegistry: $policyRegistry );
		$policy = FixedRevisionPolicy::publishingNothing();

		$registrar->setRevisionPolicy( $policy );

		$this->assertSame( $policy, $policyRegistry->getPolicy() );
	}

	public function testAddSourceRegistersItUnderItsKey(): void {
		$sourceRegistry = new SourceRegistry( TestSubjectIds::LOCAL_SOURCE_KEY );
		$source = new InMemorySource();

		$this->newRegistrar( sourceRegistry: $sourceRegistry )->addSource( 'custom', $source );

		$this->assertSame( $source, $sourceRegistry->getSource( 'custom' ) );
	}

	private function newRegistrar(
		?PropertyTypeRegistry $propertyTypeRegistry = null,
		?Neo4jValueBuilderRegistry $valueBuilderRegistry = null,
		?PagePropertyProviderRegistry $pagePropertyProviderRegistry = null,
		?PagePropertyDeclarationRegistry $pagePropertyDeclarationRegistry = null,
		?GraphDatabasePluginRegistry $graphDatabasePluginRegistry = null,
		?RdfValueMapperRegistry $rdfValueMapperRegistry = null,
		?SubjectEditNoticeProviderRegistry $subjectEditNoticeProviderRegistry = null,
		?RevisionPolicyRegistry $revisionPolicyRegistry = null,
		?SourceRegistry $sourceRegistry = null,
	): NeoWikiRegistrar {
		return new NeoWikiRegistrar(
			propertyTypeRegistry: $propertyTypeRegistry ?? new PropertyTypeRegistry(),
			valueBuilderRegistry: $valueBuilderRegistry ?? new Neo4jValueBuilderRegistry(),
			pagePropertyProviderRegistry: $pagePropertyProviderRegistry ?? new PagePropertyProviderRegistry(),
			pagePropertyDeclarationRegistry: $pagePropertyDeclarationRegistry ?? new PagePropertyDeclarationRegistry(),
			graphDatabasePluginRegistry: $graphDatabasePluginRegistry ?? new GraphDatabasePluginRegistry(),
			rdfValueMapperRegistry: $rdfValueMapperRegistry ?? new RdfValueMapperRegistry(),
			subjectEditNoticeProviderRegistry: $subjectEditNoticeProviderRegistry ?? new SubjectEditNoticeProviderRegistry(),
			revisionPolicyRegistry: $revisionPolicyRegistry ?? new RevisionPolicyRegistry(),
			sourceRegistry: $sourceRegistry ?? new SourceRegistry( TestSubjectIds::LOCAL_SOURCE_KEY ),
		);
	}

}
