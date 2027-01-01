<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Persistence\MediaWiki;

use Wikimedia\Rdbms\IExpression;
use Wikimedia\Rdbms\IReadableDatabase;
use Wikimedia\Rdbms\LikeValue;

/**
 * What a search of a Subject listing matches: a Subject whose name or page title contains the search, in any case,
 * or whose id starts with it.
 */
final class SubjectSearchCondition {

	/**
	 * @param string $alias Of the Subject table in the query
	 */
	public static function of( IReadableDatabase $db, string $alias, string $search ): IExpression {
		$containingKey = new LikeValue( $db->anyString(), CaseInsensitiveKey::of( $search ), $db->anyString() );

		return $db->expr( $alias . '.nws_display_name_key', IExpression::LIKE, $containingKey )
			->or( $alias . '.nws_page_key', IExpression::LIKE, $containingKey )
			->or( $alias . '.nws_subject_id', IExpression::LIKE, new LikeValue( $search, $db->anyString() ) );
	}

}
