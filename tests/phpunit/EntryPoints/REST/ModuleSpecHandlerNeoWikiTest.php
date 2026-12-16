<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints\REST;

use MediaWiki\Api\Vocab\VocabRendererFactory;
use MediaWiki\Config\ServiceOptions;
use MediaWiki\Registration\ExtensionRegistry;
use MediaWiki\Rest\BasicAccess\StaticBasicAuthorizer;
use MediaWiki\Rest\Handler\ModuleSpecHandler;
use MediaWiki\Rest\JsonLocalizer;
use MediaWiki\Rest\Module\ModuleManager;
use MediaWiki\Rest\Reporter\MWErrorReporter;
use MediaWiki\Rest\RequestData;
use MediaWiki\Rest\ResponseFactory;
use MediaWiki\Rest\Router;
use MediaWiki\Rest\Validator\Validator;
use MediaWiki\Session\SessionManager;
use MediaWiki\Tests\Rest\Handler\HandlerTestTrait;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;
use ReflectionMethod;
use ReflectionParameter;
use Wikimedia\Message\ITextFormatter;
use Wikimedia\Message\MessageSpecifier;

/**
 * Integration test: hits ModuleSpecHandler for all NeoWiki REST routes and asserts every
 * route in extension.json appears in the emitted OpenAPI 3.0 spec with declared params
 * and, for mutating routes, a requestBody.
 *
 * @coversNothing
 * @group Database
 */
class ModuleSpecHandlerNeoWikiTest extends NeoWikiIntegrationTestCase {
	use HandlerTestTrait;

	/**
	 * A route that changes something normally has to say what to send it, and MediaWiki emits no
	 * requestBody for a handler that declares no body parameters. The exceptions are the routes whose
	 * whole request is their path — an administrative action on one named thing — and they are listed
	 * here rather than exempted by rule, so that adding one is a decision rather than an oversight.
	 */
	private const BODYLESS_MUTATING_ROUTES = [
		'POST /neowiki/v0/graph-stores/{name}/rebuild',
		'DELETE /neowiki/v0/graph-stores/{name}/rebuild',
	];

	/**
	 * MediaWiki 1.47 rebuilt Router's constructor: route files became a ModuleManager, the
	 * ResponseFactory became a list of text formatters, and two arguments were added. ModuleManager
	 * exists from 1.46, a release before Router started taking one, so the Router's own signature
	 * is what decides which of the two shapes to build.
	 */
	private function routerTakesModuleManager(): bool {
		$firstParameter = ( new ReflectionMethod( Router::class, '__construct' ) )->getParameters()[0];

		return $firstParameter->getType()?->getName() !== 'array';
	}

	/**
	 * MediaWiki 1.48 appends arguments to Router's constructor: the JsonLocalizer it used to build from its
	 * first text formatter, and a VocabRendererFactory.
	 */
	private function routerTakes( string $type ): bool {
		$parameterTypes = array_map(
			static fn ( ReflectionParameter $parameter ): ?string => $parameter->getType()?->getName(),
			( new ReflectionMethod( Router::class, '__construct' ) )->getParameters()
		);

		return in_array( $type, $parameterTypes, true );
	}

	private function newModuleManager( ITextFormatter $formatter ): ModuleManager {
		$services = $this->getServiceContainer();

		return new ModuleManager(
			new ServiceOptions( ModuleManager::CONSTRUCTOR_OPTIONS, $services->getMainConfig() ),
			ExtensionRegistry::getInstance()->getAttribute( 'RestModuleFiles' ),
			$services->getLocalServerObjectCache(),
			$this->moduleManagerLocalizer( $formatter )
		);
	}

	/**
	 * MediaWiki 1.47 replaced ModuleManager's ResponseFactory argument with a JsonLocalizer, so which
	 * of the two to hand it is read off the constructor rather than assumed.
	 */
	private function moduleManagerLocalizer( ITextFormatter $formatter ): object {
		$argument = ( new ReflectionMethod( ModuleManager::class, '__construct' ) )->getParameters()[3];

		if ( $argument->getType()?->getName() === JsonLocalizer::class ) {
			return new JsonLocalizer( $formatter );
		}

		return new ResponseFactory( [ $formatter ] );
	}

	private function buildRouter(): Router {
		$services = $this->getServiceContainer();
		$authority = $this->mockRegisteredUltimateAuthority();
		$objectFactory = $services->getObjectFactory();
		$restValidator = new Validator( $objectFactory, new RequestData(), $authority );

		$formatter = new class implements ITextFormatter {
			public function getLangCode(): string {
				return 'qqx';
			}

			public function format( MessageSpecifier $message ): string {
				return $message->getKey();
			}
		};

		if ( $this->routerTakesModuleManager() ) {
			return new Router(
				$this->newModuleManager( $formatter ),
				ExtensionRegistry::getInstance()->getAttribute( 'RestRoutes' ),
				new ServiceOptions( Router::CONSTRUCTOR_OPTIONS, $services->getMainConfig() ),
				$services->getLocalServerObjectCache(),
				[ $formatter ],
				// showExceptionDetails, so that a throw in here says what it was.
				true,
				new StaticBasicAuthorizer(),
				$authority,
				$objectFactory,
				$restValidator,
				new MWErrorReporter(),
				$services->getHookContainer(),
				$this->getSession( true ),
				$services->getUrlUtils(),
				...( $this->routerTakes( JsonLocalizer::class ) ? [ new JsonLocalizer( $formatter ) ] : [] ),
				...( $this->routerTakes( VocabRendererFactory::class ) ? [ $services->getVocabRendererFactory() ] : [] )
			);
		}

		return new Router(
			[],
			ExtensionRegistry::getInstance()->getAttribute( 'RestRoutes' ),
			new ServiceOptions( Router::CONSTRUCTOR_OPTIONS, $services->getMainConfig() ),
			$services->getLocalServerObjectCache(),
			new ResponseFactory( [ $formatter ] ),
			new StaticBasicAuthorizer(),
			$authority,
			$objectFactory,
			$restValidator,
			new MWErrorReporter(),
			$services->getHookContainer(),
			$this->getSession( true )
		);
	}

	private function newModuleSpecHandler(): ModuleSpecHandler {
		$config = $this->getServiceContainer()->getMainConfig();

		if ( ( new ReflectionMethod( ModuleSpecHandler::class, '__construct' ) )->getNumberOfParameters() > 1 ) {
			return new ModuleSpecHandler( $config, SessionManager::singleton() );
		}

		return new ModuleSpecHandler( $config );
	}

	/**
	 * @return array<string, mixed>
	 */
	private function fetchSpec(): array {
		$response = $this->executeHandler(
			$this->newModuleSpecHandler(),
			new RequestData( [
				'method' => 'GET',
				// '-' is the ExtraRoutesModule hack: ModuleSpecHandler maps '-' to the empty module prefix,
				// which is the catch-all module that holds all extension.json RestRoutes.
				'pathParams' => [ 'module' => '-' ],
			] ),
			[],
			[],
			[],
			[],
			null,
			null,
			$this->buildRouter()
		);

		$body = $response->getBody();
		$body->rewind();
		$decoded = json_decode( $body->getContents(), true );

		self::assertIsArray( $decoded, 'ModuleSpecHandler response must be a JSON object' );
		self::assertNotEmpty( $decoded['paths'] ?? [], 'Emitted OpenAPI spec must contain paths' );
		return $decoded;
	}

	/**
	 * @return list<array{path: string, method: string[], factory: string}>
	 */
	private function readRestRoutesFromExtensionJson(): array {
		$path = __DIR__ . '/../../../../extension.json';
		$contents = file_get_contents( $path );
		self::assertNotFalse( $contents, "Could not read extension.json at $path" );

		$extensionJson = json_decode( $contents, true );
		self::assertIsArray( $extensionJson );
		self::assertArrayHasKey( 'RestRoutes', $extensionJson );

		return array_map(
			static fn( array $r ) => [
				'path' => $r['path'],
				'method' => is_array( $r['method'] ) ? $r['method'] : [ $r['method'] ],
				'factory' => $r['factory'],
			],
			$extensionJson['RestRoutes']
		);
	}

	/**
	 * The spec also holds the routes of MediaWiki and of other extensions, which are not NeoWiki's to
	 * judge.
	 *
	 * @return array<string, mixed>
	 */
	private function neoWikiPaths( array $spec ): array {
		self::assertIsArray( $spec['paths'] );

		$paths = array_filter(
			$spec['paths'],
			static fn ( string $path ): bool => str_starts_with( $path, '/neowiki/' ),
			ARRAY_FILTER_USE_KEY
		);

		self::assertNotEmpty( $paths, 'Emitted OpenAPI spec must contain NeoWiki paths' );
		return $paths;
	}

	/**
	 * @return list<string>
	 */
	private function emittedParameterNames( array $operation ): array {
		$names = [];
		foreach ( $operation['parameters'] ?? [] as $param ) {
			self::assertIsArray( $param );
			$names[] = $param['name'];
		}
		return $names;
	}

	private function assertDeclaredBodyParamsPresent( array $route, array $spec ): void {
		$mutating = [ 'post', 'put', 'patch', 'delete' ];
		$methods = array_map( 'strtolower', $route['method'] );
		$mutatingMethods = array_intersect( $methods, $mutating );

		if ( $mutatingMethods === [] ) {
			return;
		}

		$handler = call_user_func( $route['factory'] );
		$declared = $handler->getBodyParamSettings();

		// Handlers with no declared params are not checked here; presence of the operation itself
		// is covered by testAllRegisteredRoutesArePresent.
		if ( $declared === [] ) {
			return;
		}

		$routePath = $route['path'];
		self::assertArrayHasKey( $routePath, $spec['paths'], "Route $routePath missing from spec" );
		$operations = $spec['paths'][$routePath];
		self::assertIsArray( $operations );

		foreach ( $mutatingMethods as $method ) {
			self::assertArrayHasKey( $method, $operations, "Method $method missing at $routePath" );
			$op = $operations[$method];
			self::assertIsArray( $op );

			self::assertArrayHasKey(
				'requestBody',
				$op,
				"$method $routePath has body params declared but no requestBody in spec"
			);

			$content = $op['requestBody']['content'] ?? [];
			self::assertIsArray( $content );
			self::assertArrayHasKey(
				'application/json',
				$content,
				"$method $routePath requestBody has no application/json content"
			);

			$properties = $content['application/json']['schema']['properties'] ?? [];
			self::assertIsArray( $properties );

			foreach ( array_keys( $declared ) as $paramName ) {
				$this->assertArrayHasKey(
					$paramName,
					$properties,
					"Body param '$paramName' declared in getBodyParamSettings() for $method $routePath is missing from emitted spec requestBody properties"
				);
			}
		}
	}

	public function testEmitsOpenApi3Document(): void {
		$spec = $this->fetchSpec();

		$this->assertArrayHasKey( 'openapi', $spec );
		$this->assertIsString( $spec['openapi'] );
		$this->assertStringStartsWith( '3.', $spec['openapi'] );
		$this->assertArrayHasKey( 'info', $spec );
		$this->assertArrayHasKey( 'paths', $spec );
	}

	public function testAllRegisteredRoutesArePresent(): void {
		$spec = $this->fetchSpec();
		$paths = $spec['paths'];
		self::assertIsArray( $paths );

		foreach ( $this->readRestRoutesFromExtensionJson() as $route ) {
			$routePath = $route['path'];
			$this->assertArrayHasKey( $routePath, $paths, "Route $routePath missing from OpenAPI spec" );

			$operations = $paths[$routePath];
			self::assertIsArray( $operations );

			foreach ( $route['method'] as $method ) {
				$this->assertArrayHasKey(
					strtolower( $method ),
					$operations,
					"Method $method not declared at $routePath"
				);
			}
		}
	}

	public function testAllPathAndQueryParamsHaveDescriptions(): void {
		// Body param descriptions are not checked here: Validator::getParameterSchema() (used to
		// render requestBody.content.application/json.schema.properties) does not emit the
		// PARAM_DESCRIPTION value. This is an MW framework limitation, not a gap in our handlers.
		foreach ( $this->neoWikiPaths( $this->fetchSpec() ) as $specPath => $operations ) {
			self::assertIsString( $specPath );
			self::assertIsArray( $operations );

			foreach ( $operations as $method => $op ) {
				self::assertIsString( $method );
				self::assertIsArray( $op );

				foreach ( $op['parameters'] ?? [] as $param ) {
					self::assertIsArray( $param );
					$this->assertNotEmpty(
						$param['description'] ?? '',
						"Param '{$param['name']}' at $method $specPath has empty description"
					);
				}
			}
		}
	}

	public function testMutatingRoutesHaveRequestBody(): void {
		$mutating = [ 'post', 'put', 'patch', 'delete' ];

		foreach ( $this->neoWikiPaths( $this->fetchSpec() ) as $specPath => $operations ) {
			self::assertIsString( $specPath );
			self::assertIsArray( $operations );

			foreach ( $operations as $method => $op ) {
				self::assertIsString( $method );
				self::assertIsArray( $op );

				if ( in_array( $method, $mutating, true )
					&& !in_array( strtoupper( $method ) . ' ' . $specPath, self::BODYLESS_MUTATING_ROUTES, true )
				) {
					$this->assertArrayHasKey(
						'requestBody',
						$op,
						"$method $specPath is a mutating route but has no requestBody"
					);
				}
			}
		}
	}

	public function testEmittedSpecContainsAllDeclaredParamSettings(): void {
		$spec = $this->fetchSpec();
		$paths = $spec['paths'];
		self::assertIsArray( $paths );

		foreach ( $this->readRestRoutesFromExtensionJson() as $route ) {
			$handler = call_user_func( $route['factory'] );
			$declared = $handler->getParamSettings();

			// Handlers with no declared params are not checked here; presence of the operation itself
			// is covered by testAllRegisteredRoutesArePresent.
			if ( $declared === [] ) {
				continue;
			}

			$routePath = $route['path'];
			self::assertArrayHasKey( $routePath, $paths, "Route $routePath missing from spec" );
			$operations = $paths[$routePath];
			self::assertIsArray( $operations );

			foreach ( $route['method'] as $method ) {
				$methodKey = strtolower( $method );
				self::assertArrayHasKey( $methodKey, $operations, "Method $method missing at $routePath" );
				$op = $operations[$methodKey];
				self::assertIsArray( $op );

				$emittedNames = $this->emittedParameterNames( $op );

				foreach ( array_keys( $declared ) as $paramName ) {
					$this->assertContains(
						$paramName,
						$emittedNames,
						"Param '$paramName' declared in getParamSettings() for $method $routePath is missing from emitted spec parameters"
					);
				}
			}
		}
	}

	public function testEmittedSpecContainsAllDeclaredBodyParamSettings(): void {
		$spec = $this->fetchSpec();

		foreach ( $this->readRestRoutesFromExtensionJson() as $route ) {
			$this->assertDeclaredBodyParamsPresent( $route, $spec );
		}
	}

}
