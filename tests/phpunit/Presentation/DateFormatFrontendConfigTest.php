<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Presentation;

use MediaWiki\Context\RequestContext;
use MediaWiki\MainConfigNames;
use MediaWiki\Title\Title;
use MediaWiki\User\User;
use MediaWikiIntegrationTestCase;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;

/**
 * The date formats the frontend gets wherever it loads, as every page loading it goes through the extension's frontend
 * module loader. Needs MediaWiki's languages and the database for the reader's preferences.
 *
 * @covers \ProfessionalWiki\NeoWiki\Presentation\FrontendModuleLoader
 * @group Database
 */
class DateFormatFrontendConfigTest extends MediaWikiIntegrationTestCase {

	private const array ISO_8601 = [
		'day' => 'xnY-xnm-xnd',
		'month' => 'xnY-xnm',
		'dateTime' => 'xnY-xnm-xnd"T"xnH:xni:xns',
	];

	public function testTheDateFormatTheReaderChoseReachesTheFrontend(): void {
		$reader = $this->getMutableTestUser()->getUser();
		$this->getServiceContainer()->getUserOptionsManager()->setOption( $reader, 'date', 'ISO 8601' );

		$this->assertSame( self::ISO_8601, $this->frontendDateFormats( $reader, 'en' ) );
	}

	public function testTheWikisDefaultDateFormatReachesTheFrontendOfALoggedOutReader(): void {
		$this->overrideConfigValue( MainConfigNames::DefaultUserOptions, [ 'date' => 'ISO 8601' ] );

		$this->assertSame( self::ISO_8601, $this->frontendDateFormats( new User(), 'de' ) );
	}

	public function testTheFormatsAreThoseOfTheInterfaceLanguageWhereNobodyChoseOne(): void {
		$this->assertNotSame(
			$this->frontendDateFormats( new User(), 'en' ),
			$this->frontendDateFormats( new User(), 'de' )
		);
	}

	private function frontendDateFormats( User $reader, string $language ): mixed {
		$context = new RequestContext();
		$context->setTitle( Title::makeTitle( NS_MAIN, 'Date formats' ) );
		$context->setUser( $reader );
		$context->setLanguage( $language );

		$out = $context->getOutput();
		NeoWikiExtension::getInstance()->newFrontendModuleLoader()->load( $out, $context->getSkin() );

		return $out->getJsConfigVars()['wgNeoWikiDateFormats'] ?? null;
	}

}
