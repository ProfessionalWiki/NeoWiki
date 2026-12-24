<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\Actions;

use FormlessAction;
use MediaWiki\Html\Html;
use MediaWiki\MediaWikiServices;
use MediaWiki\Message\Message;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\Domain\Page\PageId;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;

class SubjectsAction extends FormlessAction {

	public const string ACTION_NAME = 'subjects';

	public function getName(): string {
		return self::ACTION_NAME;
	}

	public function getRestriction(): string {
		return 'read';
	}

	public function requiresWrite(): bool {
		return false;
	}

	public function getPageTitle(): Message {
		return $this->msg( 'neowiki-managesubjects-title', $this->getTitle()->getPrefixedText() );
	}

	protected function getDescription(): string {
		return '';
	}

	public function onView(): string {
		$out = $this->getOutput();
		$title = $out->getTitle();

		if ( !self::isEligibleTitle( $title ) ) {
			return Html::errorBox(
				$this->msg( 'neowiki-managesubjects-not-applicable' )->escaped()
			);
		}

		$extension = NeoWikiExtension::getInstance();
		$extension->newFrontendModuleLoader()->loadWithSubjectPermissions(
			$out,
			$this->getSkin(),
			$extension->newSubjectPermissionHints( $this->getAuthority() )
				->canEditSubject( new PageId( $title->getArticleID() ) )
		);

		$out->addJsConfigVars( [
			...$extension->getSubjectUiJsConfigVars( $this->getAuthority() ),
			'wgNeoWikiManageSubjectsPageId' => $title->getArticleID(),
		] );

		return Html::element( 'div', [ 'data-mw-neowiki-app' => 'manage-subjects' ] );
	}

	public static function isEligibleTitle( ?Title $title ): bool {
		if ( $title === null || !$title->canExist() || $title->getArticleID() === 0 ) {
			return false;
		}

		return MediaWikiServices::getInstance()
			->getNamespaceInfo()
			->isContent( $title->getNamespace() );
	}

}
