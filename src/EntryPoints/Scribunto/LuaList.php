<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\Scribunto;

class LuaList {

	/**
	 * Numbered from 1, as Lua's ipairs() reads a list.
	 *
	 * @template T
	 * @param list<T> $list
	 * @return array<int, T>
	 */
	public static function fromList( array $list ): array {
		return $list === [] ? [] : array_combine( range( 1, count( $list ) ), $list );
	}

}
