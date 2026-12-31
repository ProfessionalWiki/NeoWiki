<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\SpecialPages;

use MediaWiki\Message\Message;
use MediaWiki\SpecialPage\SpecialPage;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Presentation\DocumentationUrl;

class SpecialSchemas extends SpecialPage {

	public function __construct() {
		parent::__construct( 'Schemas' );
	}

	/**
	 * @param ?string $subPage
	 */
	public function execute( $subPage ): void {
		parent::execute( $subPage );
		$this->addHelpLink( DocumentationUrl::CreatingSchemas->value, true );

		$extension = NeoWikiExtension::getInstance();
		$extension->newFrontendModuleLoader()->loadForNeoWikiPage( $this->getOutput(), $this->getSkin() );
		$this->getOutput()->addJsConfigVars( 'wgNeoWikiModelBundlesEnabled', $extension->isModelBundlesEnabled() );
		$this->getOutput()->addHTML( '<div data-mw-neowiki-app="schemas"></div>' );
	}

	public function getGroupName(): string {
		return 'neowiki';
	}

	public function getDescription(): Message {
		return $this->msg( 'neowiki-special-schemas' );
	}

}
