<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\Scribunto;

use Exception;
use MediaWiki\Extension\Scribunto\EngineFactory;
use MediaWiki\Extension\Scribunto\Engines\LuaCommon\LuaEngine;
use MediaWiki\Extension\Scribunto\Engines\LuaCommon\LuaModule;
use MediaWiki\Extension\Scribunto\Scribunto;
use MediaWiki\MediaWikiServices;
use MediaWiki\Parser\Parser;
use MediaWiki\Parser\ParserFactory;
use MediaWiki\Parser\ParserOptions;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\EntryPoints\ViewParserFunction;
use Wikimedia\ObjectCache\WANObjectCache;

/**
 * Whether a Lua module exports a `view` function, found the way {{#invoke}} finds one: by running the module's own code,
 * without calling the function. Each module runs in an engine of its own, so one module using up its limits leaves the
 * others their own. The answer is remembered per revision of the module, though what a module exports can also change
 * with a module it requires; a module that fails as it loads exports none, remembered only briefly, as the failure may
 * pass.
 */
class ScribuntoViewFunctionCheck {

	/**
	 * @param EngineFactory|null $engineFactory Scribunto's, which keeps the engine of each parser from MediaWiki 1.45;
	 *   null before, where Scribunto's static methods keep it.
	 */
	public function __construct(
		private readonly ParserFactory $parserFactory,
		private readonly WANObjectCache $cache,
		private readonly ?EngineFactory $engineFactory,
	) {
	}

	/**
	 * Null before MediaWiki 1.45, where Scribunto offers none.
	 */
	public static function scribuntoEngineFactory(): ?EngineFactory {
		$services = MediaWikiServices::getInstance();

		return $services->hasService( 'Scribunto.EngineFactory' ) ? $services->get( 'Scribunto.EngineFactory' ) : null;
	}

	public function exportsView( Title $module, int $revisionId ): bool {
		return (bool)$this->cache->getWithSetCallback(
			$this->cache->makeKey( 'neowiki-lua-module-exports-view', $revisionId ),
			WANObjectCache::TTL_WEEK,
			function ( $oldValue, ?int &$ttl ) use ( $module ): int {
				try {
					return $this->runsToAView( $module ) ? 1 : 0;
				} catch ( Exception ) {
					$ttl = WANObjectCache::TTL_MINUTE;
					return 0;
				}
			}
		);
	}

	private function runsToAView( Title $module ): bool {
		$parser = $this->parserFactory->create();
		$parser->startExternalParse( $module, ParserOptions::newFromAnon(), Parser::OT_HTML );

		try {
			$engine = $this->engineFactory === null
				? Scribunto::getParserEngine( $parser )
				: $this->engineFactory->getEngineForParser( $parser );

			return $engine instanceof LuaEngine && $this->viewIsAFunction( $engine, $module );
		} finally {
			// Breaks the engine's reference cycles, which would keep it, and its Lua, until the request ends.
			$this->destroyEngineOf( $parser );
		}
	}

	private function destroyEngineOf( Parser $parser ): void {
		if ( $this->engineFactory === null ) {
			Scribunto::resetParserEngine( $parser );
		} else {
			$this->engineFactory->destroyEngineForParser( $parser );
		}
	}

	private function viewIsAFunction( LuaEngine $engine, Title $module ): bool {
		$luaModule = $engine->fetchModuleFromParser( $module );

		if ( !$luaModule instanceof LuaModule ) {
			return false;
		}

		return $engine->getInterpreter()->isLuaFunction( $this->viewOf( $engine, $luaModule->getInitChunk() ) );
	}

	/**
	 * Scribunto runs a module for what it exports through getModuleExportTable() from MediaWiki 1.47, through
	 * executeModule() before.
	 */
	private function viewOf( LuaEngine $engine, mixed $chunk ): mixed {
		if ( method_exists( $engine, 'getModuleExportTable' ) ) {
			$exports = $engine->getModuleExportTable( $chunk );

			return is_array( $exports ) ? $exports[ViewParserFunction::LUA_VIEW_FUNCTION] ?? null : null;
		}

		return $engine->executeModule( $chunk, ViewParserFunction::LUA_VIEW_FUNCTION, null );
	}

}
