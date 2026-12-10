<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\REST;

use MediaWiki\Rest\Response;
use MediaWiki\Rest\SimpleHandler;
use ProfessionalWiki\NeoWiki\Persistence\MediaWiki\DatabaseLuaViewModuleLookup;
use Wikimedia\ParamValidator\ParamValidator;
use Wikimedia\ParamValidator\TypeDef\IntegerDef;

class GetLuaViewModulesApi extends SimpleHandler {

	use ReadOnlyEndpoint;

	private const int MAX_LIMIT = 50;

	public function __construct(
		private readonly ?DatabaseLuaViewModuleLookup $luaViewModuleLookup,
	) {
	}

	public function run(): Response {
		$params = $this->getValidatedParams();

		return $this->getResponseFactory()->createJson( [
			'modules' => $this->luaViewModuleLookup?->getLuaViewModules( $params['search'], $params['limit'] ) ?? [],
		] );
	}

	public function getParamSettings(): array {
		return [
			'search' => [
				self::PARAM_SOURCE => 'query',
				ParamValidator::PARAM_TYPE => 'string',
				ParamValidator::PARAM_REQUIRED => false,
				ParamValidator::PARAM_DEFAULT => '',
				self::PARAM_DESCRIPTION => 'Start of the module name.',
			],
			'limit' => [
				self::PARAM_SOURCE => 'query',
				ParamValidator::PARAM_TYPE => 'integer',
				ParamValidator::PARAM_REQUIRED => false,
				ParamValidator::PARAM_DEFAULT => 10,
				IntegerDef::PARAM_MIN => 1,
				IntegerDef::PARAM_MAX => self::MAX_LIMIT,
				self::PARAM_DESCRIPTION => 'The most modules to return.',
			],
		];
	}

}
