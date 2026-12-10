<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\Scribunto;

use Exception;
use InvalidArgumentException;
use MediaWiki\Extension\Scribunto\Engines\LuaCommon\LibraryBase;
use MediaWiki\Extension\Scribunto\Engines\LuaCommon\LuaError;
use ProfessionalWiki\NeoWiki\Application\SubjectResolver;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaReference;
use ProfessionalWiki\NeoWiki\EntryPoints\ParserAuthority;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\Application\Exception\QueryException;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\EntryPoints\CypherErrorMessage;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Neo4j\EntryPoints\Lua\CypherQueryRunner;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\Application\Exception\SparqlQueryException;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\EntryPoints\Lua\SparqlQueryRunner;
use ProfessionalWiki\NeoWiki\GraphDatabasePlugins\Sparql\EntryPoints\SparqlErrorMessage;
use ProfessionalWiki\NeoWiki\Infrastructure\ParserPageDependencyRecorder;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;

class ScribuntoLuaLibrary extends LibraryBase {

	private ?SubjectDataLookup $subjectDataLookup = null;
	private ?SchemaLuaSerializer $schemaLuaSerializer = null;
	private ?SubjectResolver $subjectResolver = null;

	private ?ViewStatementsLookup $viewStatementsLookup = null;
	private ?CypherQueryRunner $cypherQueryRunner = null;
	private ?SparqlQueryRunner $sparqlQueryRunner = null;

	private function getSubjectDataLookup(): SubjectDataLookup {
		if ( $this->subjectDataLookup === null ) {
			$this->subjectDataLookup = new SubjectDataLookup( $this->getSubjectResolver() );
		}

		return $this->subjectDataLookup;
	}

	private function getSchemaLuaSerializer(): SchemaLuaSerializer {
		if ( $this->schemaLuaSerializer === null ) {
			$this->schemaLuaSerializer = new SchemaLuaSerializer();
		}
		return $this->schemaLuaSerializer;
	}

	/**
	 * One per parse, shared by the functions reading Subjects, as it holds each page's Subjects once read.
	 */
	private function getSubjectResolver(): SubjectResolver {
		$this->subjectResolver ??= NeoWikiExtension::getInstance()->newSubjectResolver( $this->getParser() );

		return $this->subjectResolver;
	}

	private function getViewStatementsLookup(): ViewStatementsLookup {
		$this->viewStatementsLookup ??= NeoWikiExtension::getInstance()->newViewStatementsLookup(
			$this->getParser(),
			$this->getSubjectResolver()
		);

		return $this->viewStatementsLookup;
	}

	private function getCypherQueryRunner(): CypherQueryRunner {
		if ( $this->cypherQueryRunner === null ) {
			$this->cypherQueryRunner = NeoWikiExtension::getInstance()->newCypherQueryRunner( $this->getParser() );
		}

		return $this->cypherQueryRunner;
	}

	private function getSparqlQueryRunner(): SparqlQueryRunner {
		if ( $this->sparqlQueryRunner === null ) {
			$this->sparqlQueryRunner = NeoWikiExtension::getInstance()->newSparqlQueryRunner( $this->getParser() );
		}

		return $this->sparqlQueryRunner;
	}

	public function register(): array {
		$lib = [
			'getValue' => [ $this, 'getValue' ],
			'getAll' => [ $this, 'getAll' ],
			'getMainSubject' => [ $this, 'getMainSubject' ],
			'getSubject' => [ $this, 'getSubject' ],
			'getSubjects' => [ $this, 'getSubjects' ],
			'getSchema' => [ $this, 'getSchema' ],
			'getViewStatements' => [ $this, 'getViewStatements' ],
		];

		$neo4jFunctions = NeoWikiExtension::getInstance()->getNeo4jPlugin()?->getLuaLibraryFunctionNames() ?? [];
		foreach ( $neo4jFunctions as $name ) {
			$lib[$name] = [ $this, $name ];
		}

		$sparqlFunctions = NeoWikiExtension::getInstance()->getFirstSparqlPlugin()?->getLuaLibraryFunctionNames() ?? [];
		foreach ( $sparqlFunctions as $name ) {
			$lib[$name] = [ $this, $name ];
		}

		return $this->getEngine()->registerInterface(
			__DIR__ . '/mw.neowiki.lua', $lib, []
		);
	}

	public function getValue( ?string $propertyName = null, ?array $options = null ): array {
		$this->checkType( 'mw.neowiki.getValue', 1, $propertyName, 'string' );

		if ( $options !== null && ( isset( $options['page'] ) || isset( $options['subject'] ) ) ) {
			$this->incrementExpensiveFunctionCount();
		}

		return $this->getSubjectDataLookup()->getValue( $this->getTitle(), $propertyName, $options );
	}

	public function getAll( ?string $propertyName = null, ?array $options = null ): array {
		$this->checkType( 'mw.neowiki.getAll', 1, $propertyName, 'string' );

		if ( $options !== null && ( isset( $options['page'] ) || isset( $options['subject'] ) ) ) {
			$this->incrementExpensiveFunctionCount();
		}

		return $this->getSubjectDataLookup()->getAll( $this->getTitle(), $propertyName, $options );
	}

	public function getMainSubject( ?string $pageName = null ): array {
		$this->checkTypeOptional( 'mw.neowiki.getMainSubject', 1, $pageName, 'string', null );

		if ( $pageName !== null ) {
			$this->incrementExpensiveFunctionCount();
		}

		return $this->getSubjectDataLookup()->getMainSubjectData( $this->getTitle(), $pageName );
	}

	public function getSubject( ?string $subjectId = null ): array {
		$this->checkType( 'mw.neowiki.getSubject', 1, $subjectId, 'string' );
		$this->incrementExpensiveFunctionCount();

		return $this->getSubjectDataLookup()->getSubjectData( $subjectId );
	}

	public function getSubjects( ?string $pageName = null ): array {
		$this->checkTypeOptional( 'mw.neowiki.getSubjects', 1, $pageName, 'string', null );

		if ( $pageName !== null ) {
			$this->incrementExpensiveFunctionCount();
		}

		return $this->getSubjectDataLookup()->getSubjectsData( $this->getTitle(), $pageName );
	}

	public function query( ?string $cypher = null, ?array $params = null ): array {
		$this->checkType( 'mw.neowiki.query', 1, $cypher, 'string' );
		$this->checkTypeOptional( 'mw.neowiki.query', 2, $params, 'table', null );
		$this->incrementExpensiveFunctionCount();

		try {
			$rows = $this->getCypherQueryRunner()->run( $cypher, $params ?? [] );
		} catch ( QueryException $e ) {
			$message = CypherErrorMessage::for( $e );
			throw new LuaError( $this->getParser()->msg( $message->key, ...$message->params )->text() );
		} catch ( Exception $e ) {
			throw new LuaError( $e->getMessage() );
		}

		return [ $rows ];
	}

	public function sparqlQuery( ?string $sparql = null ): array {
		$this->checkType( 'mw.neowiki.sparqlQuery', 1, $sparql, 'string' );
		$this->incrementExpensiveFunctionCount();

		try {
			$document = $this->getSparqlQueryRunner()->run( $sparql ?? '' );
		} catch ( SparqlQueryException $e ) {
			$message = SparqlErrorMessage::for( $e );
			throw new LuaError( $this->getParser()->msg( $message->key, ...$message->params )->text() );
		} catch ( Exception $e ) {
			throw new LuaError( $e->getMessage() );
		}

		return [ $document ];
	}

	/**
	 * @param string|mixed[]|null $schemaReference A Schema name, or the `{source, name}` table a
	 *  sourced Subject's `schema` field holds, so that `nw.getSchema( subject.schema )` works for
	 *  either (ADR 23).
	 */
	public function getSchema( string|array|null $schemaReference = null ): array {
		if ( !is_array( $schemaReference ) ) {
			$this->checkType( 'mw.neowiki.getSchema', 1, $schemaReference, 'string' );
		}

		$this->incrementExpensiveFunctionCount();

		$extension = NeoWikiExtension::getInstance();

		try {
			$reference = $extension->getSchemaReferenceParser()->fromJson( $schemaReference );
		} catch ( InvalidArgumentException ) {
			return [ null ];
		}

		ParserPageDependencyRecorder::forParser( $this->getParser() )->recordDependencyOnSchema( $reference );

		$schema = $extension->getSchemaResolverFor( ParserAuthority::of( $this->getParser() ) )->getSchema( $reference );

		if ( $schema === null ) {
			return [ null ];
		}

		return [ $this->getSchemaLuaSerializer()->toLuaTable( $schema ) ];
	}

	public function getViewStatements( ?string $subjectId = null, ?string $layoutName = null ): array {
		$this->checkType( 'mw.neowiki.getViewStatements', 1, $subjectId, 'string' );
		$this->checkTypeOptional( 'mw.neowiki.getViewStatements', 2, $layoutName, 'string', null );

		$this->incrementExpensiveFunctionCount();

		return [ $this->getViewStatementsLookup()->getViewStatements( $subjectId, $layoutName ) ];
	}

}
