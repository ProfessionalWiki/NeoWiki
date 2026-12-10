<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Persistence\MediaWiki;

use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\Application\PageReadAuthorizer;
use ProfessionalWiki\NeoWiki\EntryPoints\Scribunto\ScribuntoViewFunctionCheck;
use stdClass;
use Wikimedia\Rdbms\IConnectionProvider;
use Wikimedia\Rdbms\IExpression;
use Wikimedia\Rdbms\IResultWrapper;
use Wikimedia\Rdbms\LikeValue;

/**
 * The Lua modules a Layout of the `lua` View Type can name: the pages of the Module namespace holding Lua that export
 * a `view` function, by name.
 */
class DatabaseLuaViewModuleLookup {

	// Scribunto's, which its extension.json fixes.
	private const int MODULE_NAMESPACE = 828;
	private const string LUA_CONTENT_MODEL = 'Scribunto';

	// Bounds the modules run to find out what they export, as most of a wiki's modules may export no view.
	private const int MAX_MODULES_LOOKED_AT = 200;

	public function __construct(
		private readonly IConnectionProvider $connectionProvider,
		private readonly PageReadAuthorizer $readAuthorizer,
		private readonly ScribuntoViewFunctionCheck $viewFunctionCheck,
	) {
	}

	/**
	 * @return string[] Module names, without the namespace, in title order.
	 */
	public function getLuaViewModules( string $search, int $limit ): array {
		$prefix = $this->titlePrefix( $search );

		if ( $prefix === null ) {
			return [];
		}

		$modules = [];

		/** @var stdClass $row */
		foreach ( $this->modulePages( $prefix ) as $row ) {
			$title = Title::makeTitle( self::MODULE_NAMESPACE, (string)$row->page_title );

			if ( !$this->readAuthorizer->authorizeReadByPageTitle( $title )
				|| !$this->viewFunctionCheck->exportsView( $title, (int)$row->page_latest ) ) {
				continue;
			}

			$modules[] = $title->getText();

			if ( count( $modules ) === $limit ) {
				break;
			}
		}

		return $modules;
	}

	/**
	 * The search as the start of a title in the Module namespace, which it may name: spaces as underscores, and the
	 * first letter as the wiki capitalizes it. Null for a search no module title can start with.
	 */
	private function titlePrefix( string $search ): ?string {
		if ( trim( $search ) === '' ) {
			return '';
		}

		$title = Title::newFromText( $search, self::MODULE_NAMESPACE );

		return $title !== null && $title->inNamespace( self::MODULE_NAMESPACE ) ? $title->getDBkey() : null;
	}

	private function modulePages( string $prefix ): IResultWrapper {
		$db = $this->connectionProvider->getReplicaDatabase();
		$query = $db->newSelectQueryBuilder()
			->select( [ 'page_title', 'page_latest' ] )
			->from( 'page' )
			->where( [
				'page_namespace' => self::MODULE_NAMESPACE,
				'page_content_model' => self::LUA_CONTENT_MODEL,
				'page_is_redirect' => 0,
			] )
			->orderBy( 'page_title' )
			->limit( self::MAX_MODULES_LOOKED_AT )
			->caller( __METHOD__ );

		if ( $prefix !== '' ) {
			$query->andWhere( $db->expr( 'page_title', IExpression::LIKE, new LikeValue( $prefix, $db->anyString() ) ) );
		}

		return $query->fetchResultSet();
	}

}
