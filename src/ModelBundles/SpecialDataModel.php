<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\ModelBundles;

use MediaWiki\Html\Html;
use MediaWiki\Language\RawMessage;
use MediaWiki\MediaWikiServices;
use MediaWiki\Message\Message;
use MediaWiki\SpecialPage\SpecialPage;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use ProfessionalWiki\NeoWiki\Presentation\DocumentationUrl;

class SpecialDataModel extends SpecialPage {

	private const string BUNDLE_SUBPAGE_PREFIX = 'bundle/';

	public function __construct() {
		parent::__construct( 'DataModel' );
	}

	/**
	 * @param ?string $subPage "setup" opens the setup of the data model, "export" the export, and "bundle/<name>" the
	 * page of an installed bundle.
	 */
	public function execute( $subPage ): void {
		parent::execute( $subPage );
		$this->addHelpLink( DocumentationUrl::ModelBundles->value, true );

		$extension = NeoWikiExtension::getInstance();
		$extension->newFrontendModuleLoader()->loadForNeoWikiPage( $this->getOutput(), $this->getSkin() );
		$this->getOutput()->addModules( 'ext.neowiki.modelBundles' );
		if ( $this->getAuthority()->isAllowedAll( ...ModelBundlesNoticeHook::INSTALL_RIGHTS ) ) {
			$this->getOutput()->addJsConfigVars( [
				'wgNeoWikiModelBundleCatalogs' => $this->getConfig()->get( 'NeoWikiModelBundleCatalogs' ),
				'wgNeoWikiModelBundlePreselection' => $this->getConfig()->get( 'NeoWikiModelBundlePreselection' ),
			] );
		}

		$this->getOutput()->addJsConfigVars( [
			'wgNeoWikiModelBundlesSetup' => [
				'wikiHasSchemas' => ModelBundlesNoticeHook::wikiHasSchemas(),
				'wikiHasSubjects' => $extension->getPageIdentifiersLookup()->wikiHasSubjects(),
				'canEditSettings' => $this->canEditSettings( $extension ),
				'settings' => $extension->newConfigEditorJsConfigBuilder( $this->getAuthority() )->build(
					revisionId: $this->settingsPage()->exists() ? $this->settingsPage()->getLatestRevID() : null
				),
			],
		] );

		$bundleName = $this->bundleNameOf( $subPage );

		if ( $subPage === 'setup' ) {
			$this->getOutput()->setPageTitleMsg( $this->msg( 'neowiki-bundle-setup-title' ) );
		} elseif ( $subPage === 'export' ) {
			$this->getOutput()->setPageTitleMsg( $this->msg( 'neowiki-bundle-export-title' ) );
			$this->addBackLink();
		} elseif ( $bundleName !== null ) {
			$this->getOutput()->setPageTitleMsg( ( new RawMessage( '$1' ) )->plaintextParams( $bundleName ) );
			$this->addBackLink();
		}

		$this->getOutput()->addHTML( Html::element( 'div', array_merge(
			[ 'id' => 'ext-neowiki-data-model' ],
			$this->viewAttributes( $subPage, $bundleName )
		) ) );
	}

	private function addBackLink(): void {
		$this->getOutput()->addSubtitle( $this->msg( 'backlinksubtitle' )->rawParams(
			$this->getLinkRenderer()->makeKnownLink( $this->getPageTitle(), $this->msg( 'neowiki-special-datamodel' )->text() )
		) );
	}

	/**
	 * @return array<string, string>
	 */
	private function viewAttributes( ?string $subPage, ?string $bundleName ): array {
		if ( $subPage === 'setup' || $subPage === 'export' ) {
			return [ 'data-mw-neowiki-view' => $subPage ];
		}

		return $bundleName === null ? [] : [ 'data-mw-neowiki-view' => 'bundle', 'data-mw-neowiki-bundle' => $bundleName ];
	}

	private function bundleNameOf( ?string $subPage ): ?string {
		if ( $subPage === null || !str_starts_with( $subPage, self::BUNDLE_SUBPAGE_PREFIX ) ) {
			return null;
		}

		$name = str_replace( '_', ' ', substr( $subPage, strlen( self::BUNDLE_SUBPAGE_PREFIX ) ) );
		return $name === '' ? null : $name;
	}

	/**
	 * As on MediaWiki:NeoWiki itself, where the settings the setup asks for are kept.
	 */
	private function canEditSettings( NeoWikiExtension $extension ): bool {
		return $extension->isInWikiConfigEnabled() && $this->getAuthority()->probablyCan( 'edit', $this->settingsPage() );
	}

	private function settingsPage(): Title {
		return MediaWikiServices::getInstance()->getTitleFactory()->makeTitle( NS_MEDIAWIKI, NeoWikiExtension::CONFIG_PAGE_TITLE );
	}

	public function getGroupName(): string {
		return 'neowiki';
	}

	public function getDescription(): Message {
		return $this->msg( 'neowiki-special-datamodel' );
	}

}
