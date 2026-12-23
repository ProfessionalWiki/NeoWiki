<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Presentation;

use MediaWiki\HookContainer\HookContainer;
use MediaWiki\Output\OutputPage;
use MediaWiki\Permissions\PermissionStatus;
use ProfessionalWiki\NeoWiki\Domain\Validation\Severity;
use ProfessionalWiki\NeoWiki\Infrastructure\AuthorityBasedRawQueryAuthorizer;
use Skin;

class FrontendModuleLoader {

	/**
	 * What RightsBasedSubjectPermissionHints requires for a Subject page, in the order a missing one is reported:
	 * every button needs edit, while only a button that creates a page needs createpage.
	 */
	private const array SUBJECT_PAGE_CREATION_RIGHTS = [ 'edit', 'createpage' ];

	/**
	 * @param string[] $dataLanguages
	 * @param string[] $enabledPropertyTypes
	 */
	public function __construct(
		private readonly HookContainer $hookContainer,
		private readonly int $validationDebounceMs,
		private readonly bool $validationEnforced,
		private readonly Severity $initialConstraintSeverity,
		private readonly bool $subjectFirst,
		private readonly array $dataLanguages,
		private readonly array $enabledPropertyTypes,
	) {
	}

	/**
	 * Loads NeoWiki's UI, whose editors load once the viewer reaches for one.
	 */
	public function load( OutputPage $out, Skin $skin ): void {
		$this->loadModule( 'ext.neowiki', $out, $skin );
		$this->loadNotifications( $out );
	}

	/**
	 * For NeoWiki's own pages, such as its special pages, with the Schema and Layout editors they open.
	 */
	public function loadForNeoWikiPage( OutputPage $out, Skin $skin ): void {
		$this->loadModule( 'ext.neowiki.pages', $out, $skin );
	}

	private function loadModule( string $module, OutputPage $out, Skin $skin ): void {
		$out->addModules( $module );
		$out->addModuleStyles( 'ext.neowiki.styles' );

		$out->addJsConfigVars( [
			'wgNeoWikiValidationDebounceMs' => $this->validationDebounceMs,
			'wgNeoWikiEnforceValidation' => $this->validationEnforced,
			'wgNeoWikiInitialConstraintSeverity' => $this->initialConstraintSeverity->value,
			'wgNeoWikiSubjectFirst' => $this->subjectFirst,
			'wgNeoWikiDataLanguages' => $this->dataLanguages,
			'wgNeoWikiEnabledPropertyTypes' => $this->enabledPropertyTypes,
			'wgNeoWikiDateFormats' => $this->dateFormats( $out ),
			// The counts include Subjects on pages the viewer may not read, so only a viewer who may run queries
			// gets them.
			'wgNeoWikiSubjectCountsAvailable' => $out->getAuthority()->isAllowed( AuthorityBasedRawQueryAuthorizer::RIGHT ),
		] );

		/** @var string[] $modules populated by hook handlers */
		$modules = [];
		$this->hookContainer->run( 'NeoWikiGetFrontendModules', [ &$modules, $out, $skin ] );

		$out->addModules( $modules );
		$out->addJsConfigVars( 'wgNeoWikiFrontendModules', array_values( $modules ) );
	}

	/**
	 * @return array<string, ?string> Null where the viewer's language has none
	 */
	private function dateFormats( OutputPage $out ): array {
		$preference = $out->getUser()->getDatePreference();

		return [
			'day' => $out->getLanguage()->getDateFormatString( 'date', $preference ),
			'month' => $out->getLanguage()->getDateFormatString( 'monthonly', $preference ),
			'dateTime' => $out->getLanguage()->getDateFormatString( 'both', $preference ),
		];
	}

	/**
	 * For a page whose editors' code loads after the page: NeoWiki tells the viewer through mw.notify when that code
	 * fails to load, and mw.notify loads its module on first use, which fails too when the connection is what failed.
	 */
	private function loadNotifications( OutputPage $out ): void {
		$out->addModules( 'mediawiki.notification' );
	}

	/**
	 * The button shows, behind its click, why this viewer may not create a Subject page: null when they may.
	 */
	public function loadCreateSubjectButton( OutputPage $out ): void {
		$this->loadNotifications( $out );
		$out->addJsConfigVars( [
			'wgNeoWikiCreateSubjectPageDeniedReason' => $this->subjectPageCreationDeniedReason( $out ),
		] );
	}

	private function subjectPageCreationDeniedReason( OutputPage $out ): ?string {
		$status = PermissionStatus::newEmpty();

		foreach ( self::SUBJECT_PAGE_CREATION_RIGHTS as $right ) {
			if ( !$out->getAuthority()->isAllowed( $right, $status ) ) {
				$messages = $status->getMessages();

				// An Authority need not say why; the button then states a reason of its own.
				return $messages === [] ? null : $this->withoutLinkMarkup( $out->msg( $messages[0] )->text() );
			}
		}

		return null;
	}

	/**
	 * The reason names the groups that hold the right as wiki links. It is shown as plain text, and
	 * parsing it into that would cost a parser run and a link lookup on every view of a page with a button.
	 */
	private function withoutLinkMarkup( string $text ): string {
		return preg_replace( '/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/', '$1', $text ) ?? $text;
	}

	public function loadWithSubjectPermissions( OutputPage $out, Skin $skin, bool $canEditPageSubjects ): void {
		$this->loadForNeoWikiPage( $out, $skin );
		$this->addSubjectPermissions( $out, $canEditPageSubjects );
	}

	/**
	 * Loads only what shows a content page's Subjects. The editors come with ext.neowiki.editing, which loads once the
	 * viewer reaches for one.
	 */
	public function loadForContentPage( OutputPage $out, Skin $skin, bool $canEditPageSubjects ): void {
		$this->loadModule( 'ext.neowiki', $out, $skin );
		$this->addSubjectPermissions( $out, $canEditPageSubjects );

		if ( $canEditPageSubjects ) {
			$this->loadNotifications( $out );
		}
	}

	/**
	 * Without this the frontend has only the wiki-global edit right to go on, so on a page the
	 * viewer cannot edit it would offer writes the server then rejects.
	 */
	private function addSubjectPermissions( OutputPage $out, bool $canEditPageSubjects ): void {
		$out->addJsConfigVars( [
			'wgNeoWikiCanEditPageSubjects' => $canEditPageSubjects,
		] );
	}

}
