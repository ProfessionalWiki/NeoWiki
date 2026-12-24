<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\SpecialPages;

use MediaWiki\Message\Message;
use MediaWiki\SpecialPage\SpecialPage;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Presentation\DocumentationUrl;

class SpecialMappings extends SpecialPage {

	public function __construct() {
		parent::__construct( 'Mappings' );
	}

	/**
	 * @param ?string $subPage
	 */
	public function execute( $subPage ): void {
		parent::execute( $subPage );
		$this->addHelpLink( DocumentationUrl::AuthoringMappings->value, true );

		NeoWikiExtension::getInstance()->newFrontendModuleLoader()->loadForNeoWikiPage( $this->getOutput(), $this->getSkin() );
		$this->getOutput()->addHTML( '<div data-mw-neowiki-app="mappings"></div>' );
	}

	public function getGroupName(): string {
		return 'neowiki';
	}

	public function getDescription(): Message {
		return $this->msg( 'neowiki-special-mappings' );
	}

}
