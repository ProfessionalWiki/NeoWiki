<?php

declare( strict_types=1 );

namespace ProfessionalWiki\NeoWiki\Application;

use ProfessionalWiki\NeoWiki\Domain\Page\PageId;

/**
 * Side-effect-free permission queries, for showing or hiding UI affordances. They are advisory: a
 * positive answer is not authorization to write. Authorize an actual write with SubjectWriteAuthorizer.
 *
 * Logged-out visitors can share cached HTML, so their answers come from a lighter check, without blocks,
 * rate limits, cascading protection and expensive permission hooks. Do not guard access with them.
 */
interface SubjectPermissionHints {

	public function canCreateMainSubject( PageId $pageId ): bool;

	public function canCreateOtherSubject( PageId $pageId ): bool;

	public function canEditSubject( PageId $pageId ): bool;

}
