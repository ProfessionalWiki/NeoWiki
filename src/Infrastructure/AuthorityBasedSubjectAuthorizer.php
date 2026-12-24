<?php

declare( strict_types=1 );

namespace ProfessionalWiki\NeoWiki\Infrastructure;

use MediaWiki\Permissions\Authority;
use MediaWiki\Title\Title;
use MediaWiki\Title\TitleFactory;
use ProfessionalWiki\NeoWiki\Application\SubjectPermissionHints;
use ProfessionalWiki\NeoWiki\Application\SubjectWriteAuthorizer;
use ProfessionalWiki\NeoWiki\Domain\Page\PageId;

class AuthorityBasedSubjectAuthorizer implements SubjectPermissionHints, SubjectWriteAuthorizer {

	/** @var array<int, bool> */
	private array $canEditPageById = [];

	public function __construct(
		private Authority $authority,
		private TitleFactory $titleFactory
	) {
	}

	public function canCreateMainSubject( PageId $pageId ): bool {
		return $this->canEditPage( $pageId );
	}

	public function canCreateOtherSubject( PageId $pageId ): bool {
		return $this->canEditPage( $pageId );
	}

	public function canEditSubject( PageId $pageId ): bool {
		return $this->canEditPage( $pageId );
	}

	/**
	 * One page view asks this several times over — the page tools, the Subject creator and the
	 * frontend's permission hints all want the same answer — and each ask costs a page row plus the
	 * permission hooks. The answer cannot change within a request, so it is kept. Writes never come
	 * through here: authorize() asks afresh, against the primary database.
	 */
	private function canEditPage( PageId $pageId ): bool {
		if ( !array_key_exists( $pageId->id, $this->canEditPageById ) ) {
			$title = $this->newTitle( $pageId );

			$this->canEditPageById[$pageId->id] = $title !== null && $this->hintsAtEditOf( $title );
		}

		return $this->canEditPageById[$pageId->id];
	}

	/**
	 * A CDN or the file cache can serve the HTML made for one logged-out visitor to all of them, so what
	 * it offers must not depend on that visitor's block or rate limit.
	 */
	private function hintsAtEditOf( Title $title ): bool {
		if ( $this->authority->isRegistered() ) {
			// Reads permissions from a replica and only peeks at the edit rate limit.
			return $this->authority->definitelyCan( 'edit', $title );
		}

		// Where MediaWiki creates temporary accounts, probablyCan answers for one, while the write is authorized
		// for the visitor.
		return $this->authority->isAllowed( 'edit' ) && $this->authority->probablyCan( 'edit', $title );
	}

	public function authorize( PageId $pageId ): bool {
		return $this->authorizeEditOf( $this->newTitle( $pageId ) );
	}

	/**
	 * MediaWiki folds the createpage right into an edit of a page that does not exist, so the same
	 * check covers making the page and putting Subjects on it.
	 */
	public function authorizeCreatePage( string $pageTitle ): bool {
		return $this->authorizeEditOf( $this->titleFactory->newFromText( $pageTitle ) );
	}

	/**
	 * authorizeWrite enforces page protection and blocks against the primary database, and counts
	 * the write against the edit rate limit.
	 */
	private function authorizeEditOf( ?Title $title ): bool {
		return $title !== null && $this->authority->authorizeWrite( 'edit', $title );
	}

	/**
	 * Null when the Subject is on no page this wiki has. Every right a Subject write needs is a right on
	 * the page holding it, so with no page there is nothing to check and nothing to allow — the write is
	 * refused rather than measured against the wiki-global edit right (ADR 32). Creating a Subject is
	 * authorized against the page the request names, so it is unaffected.
	 */
	private function newTitle( PageId $pageId ): ?Title {
		return $this->titleFactory->newFromID( $pageId->id );
	}

}
