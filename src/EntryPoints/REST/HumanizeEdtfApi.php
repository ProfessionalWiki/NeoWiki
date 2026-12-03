<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\REST;

use MediaWiki\Rest\Response;
use MediaWiki\Rest\SimpleHandler;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\EdtfHumanizer;
use Wikimedia\ParamValidator\ParamValidator;

class HumanizeEdtfApi extends SimpleHandler {

	use ReadOnlyEndpoint;

	public function run(): Response {
		$params = $this->getValidatedParams();
		$humanizer = new EdtfHumanizer( $params['language'] );

		$values = array_map(
			static fn( string $value ): array => [
				'value' => $value,
				'humanized' => $humanizer->humanize( $value ),
			],
			$params['value']
		);

		return $this->getResponseFactory()->createJson( [ 'values' => $values ] );
	}

	public function getParamSettings(): array {
		return [
			'value' => [
				self::PARAM_SOURCE => 'query',
				ParamValidator::PARAM_TYPE => 'string',
				ParamValidator::PARAM_ISMULTI => true,
				ParamValidator::PARAM_REQUIRED => true,
				self::PARAM_DESCRIPTION => 'EDTF values to humanize, separated by "|", e.g. "1985?|{2010,2015..2020}".',
			],
			'language' => [
				self::PARAM_SOURCE => 'query',
				ParamValidator::PARAM_TYPE => 'string',
				ParamValidator::PARAM_REQUIRED => false,
				ParamValidator::PARAM_DEFAULT => 'en',
				self::PARAM_DESCRIPTION => 'Language of the humanized reading. Falls back to English.',
			],
		];
	}

}
