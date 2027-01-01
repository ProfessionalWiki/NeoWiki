<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\SpecialPages;

use MediaWiki\Html\Html;
use MediaWiki\MediaWikiServices;
use MediaWiki\Message\Message;
use MediaWiki\SpecialPage\SpecialPage;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Presentation\DocumentationUrl;

/**
 * The Schemas the server cannot read whole and the Subjects that do not match their Schemas, to filter by Schema and
 * severity and search. Special:Violations/<Schema> opens on one Schema's.
 */
class SpecialViolations extends SpecialPage {

	public function __construct() {
		parent::__construct( 'Violations' );
	}

	/**
	 * @param ?string $subPage
	 */
	public function execute( $subPage ): void {
		parent::execute( $subPage );
		$this->addHelpLink( DocumentationUrl::Violations->value, true );

		$out = $this->getOutput();
		NeoWikiExtension::getInstance()->newFrontendModuleLoader()->loadForNeoWikiPage( $out, $this->getSkin() );

		$attributes = [ 'data-mw-neowiki-app' => 'violations' ];

		// As Schema names are read everywhere: "Help:Person" names the Schema page Schema:Help:Person.
		$schemaTitle = MediaWikiServices::getInstance()->getTitleFactory()
			->makeTitleSafe( NeoWikiExtension::NS_SCHEMA, $subPage ?? '' );

		if ( $schemaTitle !== null ) {
			$attributes['data-mw-neowiki-schema'] = $schemaTitle->getText();
		}

		$out->addHTML( Html::element( 'div', $attributes ) );
	}

	public function getGroupName(): string {
		return 'neowiki';
	}

	public function getDescription(): Message {
		return $this->msg( 'neowiki-special-violations' );
	}

}
