<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Data;

/**
 * The View Statement vectors in tests/vectors/view-statements.json, which the TypeScript suite reads too, so that the
 * browser's Views and nw.getViewStatements are asserted to show the same properties rather than assumed to.
 */
class ViewStatementVectors {

	public const string PATH = __DIR__ . '/../../vectors/view-statements.json';

	/**
	 * @return array<int, array{name: string, type: string}>
	 */
	public static function properties(): array {
		return self::read()['properties'];
	}

	/**
	 * @return string[]
	 */
	public static function namedAfterHostSubject(): array {
		return self::read()['namedAfterHostSubject'];
	}

	/**
	 * @return array<int, array{
	 *     case: string,
	 *     statements: array<int, array{property: string, type: string, value: mixed}>,
	 *     layout: array{forTheSubjectsSchema: bool, displayRules: string[]}|null,
	 *     shown: string[]
	 * }>
	 */
	public static function cases(): array {
		return self::read()['cases'];
	}

	private static function read(): array {
		return json_decode( (string)file_get_contents( self::PATH ), true );
	}

}
