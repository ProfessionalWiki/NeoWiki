<?php

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints\SpecialPages;

use MediaWiki\Context\RequestContext;
use MediaWiki\MainConfigNames;
use MediaWiki\Page\PageIdentity;
use MediaWiki\Permissions\Authority;
use MediaWiki\Request\FauxRequest;
use MediaWiki\Tests\Unit\Permissions\MockAuthorityTrait;
use MediaWiki\Title\Title;
use MediaWiki\User\User;
use PermissionsError;
use ProfessionalWiki\NeoWiki\EntryPoints\SpecialPages\SpecialNeoJson;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;
use SpecialPageTestBase;
use WikiPage;

/**
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\SpecialPages\SpecialNeoJson
 * @group Database
 */
class SpecialNeoJsonTest extends SpecialPageTestBase {

	use HelpLinkAssertions;
	use MockAuthorityTrait;

	protected function newSpecialPage(): SpecialNeoJson {
		return new SpecialNeoJson();
	}

	public function testPageExists(): void {
		/** @var string $output */
		[ $output ] = $this->executeSpecialPage();

		$this->assertStringContainsString(
			'(neojson-summary)',
			$output
		);
	}

	public function testTheHelpLinkLeadsToTheDocs(): void {
		$this->assertHelpLinkLeadsToTheDocs( $this->outputOf( $this->newSpecialPage() ) );
	}

	public function testAccessDeniedWhenUserCannotEditTargetPage(): void {
		$title = $this->getExistingTestPage( 'NeoJsonTarget' )->getTitle();

		$this->expectException( PermissionsError::class );

		$this->executeSpecialPage(
			$title->getPrefixedText(),
			null,
			null,
			$this->authorityWithGlobalEditButNoPageEdit()
		);
	}

	public function testAccessDeniedWhenAPermissionHookDeniesALoggedOutVisitorTheEdit(): void {
		$this->setGroupPermissions( '*', 'edit', true );
		$title = $this->getExistingTestPage( 'NeoJsonAclTarget' )->getTitle();
		$this->setTemporaryHook(
			'getUserPermissionsErrorsExpensive',
			static function ( Title $title, User $user, string $action, mixed &$result ): bool {
				$result = [ 'badaccess-group0' ];
				return $action !== 'edit';
			}
		);
		$visitor = $this->getServiceContainer()->getUserFactory()->newAnonymous();

		$this->expectException( PermissionsError::class );

		$this->executeSpecialPage( $title->getPrefixedText(), null, null, $visitor );
	}

	public function testAnswersForAnUnreadablePageAsForAnAbsentOne(): void {
		$title = $this->getExistingTestPage( 'NeoJsonUnreadableTarget' )->getTitle();

		/** @var string $output */
		[ $output ] = $this->executeSpecialPage(
			$title->getPrefixedText(),
			null,
			null,
			$this->authorityWithNoPageRights()
		);

		$this->assertStringContainsString( '(neowiki-todo-page-does-not-exist)', $output );
		$this->assertStringNotContainsString( 'wpjson', $output );
	}

	public function testPostToAnUnreadablePageWritesNothing(): void {
		$title = $this->getExistingTestPage( 'NeoJsonUnreadablePostTarget' )->getTitle();
		$authority = $this->authorityThatCanEditButNotReadPages();

		$this->executeSpecialPage( $title->getPrefixedText(), $this->newJsonPost(), null, $authority );

		$this->assertNull(
			NeoWikiExtension::getInstance()->newSubjectContentRepository( $authority )->getSubjectContentByPageTitle( $title )
		);
	}

	public function testAccessAllowedWhenUserCanEditTargetPage(): void {
		$title = $this->getExistingTestPage( 'NeoJsonTarget' )->getTitle();

		/** @var string $output */
		[ $output ] = $this->executeSpecialPage(
			$title->getPrefixedText(),
			null,
			null,
			$this->authorityThatCanEdit()
		);

		$this->assertStringContainsString( 'wpjson', $output );
	}

	public function testPostByUserWhoCannotEditTargetPageWritesNothing(): void {
		$page = $this->getExistingTestPage( 'NeoJsonProtectedTarget' );
		$title = $page->getTitle();
		$this->protectAgainstNonSysopEdits( $page );

		$user = $this->getTestUser()->getUser();

		try {
			$this->executeSpecialPage( $title->getPrefixedText(), $this->newJsonPost(), null, $user );
			$this->fail( 'Expected a PermissionsError for a user who cannot edit the protected page' );
		} catch ( PermissionsError ) {
		}

		$this->assertNull(
			NeoWikiExtension::getInstance()->newSubjectContentRepository( $user )->getSubjectContentByPageTitle( $title ),
			'The rejected POST must not have written any Subject content'
		);
	}

	public function testPostConsumesTheEditRateLimit(): void {
		$this->allowOneEditPerMinute();

		$title = $this->getExistingTestPage( 'NeoJsonRateLimitedTarget' )->getTitle();
		$user = $this->getTestUser()->getUser();

		// The Subject write takes its performer from the main request context.
		RequestContext::getMain()->setUser( $user );

		$this->assertTrue( $user->definitelyCan( 'edit', $title ), 'Precondition: the user has edit allowance left' );

		$this->executeSpecialPage( $title->getPrefixedText(), $this->newJsonPost(), null, $user );

		$this->assertNotNull(
			NeoWikiExtension::getInstance()->newSubjectContentRepository( $user )->getSubjectContentByPageTitle( $title ),
			'Precondition: the POST wrote Subject content'
		);

		$this->assertFalse(
			$user->definitelyCan( 'edit', $title ),
			'The Subject write must consume the edit rate limit allowance'
		);
	}

	private function allowOneEditPerMinute(): void {
		$oneEditPerMinute = [ 1, 60 ];

		$this->overrideConfigValue(
			MainConfigNames::RateLimits,
			[
				'edit' => [
					'user' => $oneEditPerMinute,
					'newbie' => $oneEditPerMinute,
					'ip' => $oneEditPerMinute,
				],
			]
		);
	}

	/**
	 * No wpEditToken: SpecialPageExecutor fills one in from the session the form's CSRF check reads.
	 */
	private function newJsonPost(): FauxRequest {
		return new FauxRequest( [ 'wpjson' => '[]' ], wasPosted: true );
	}

	private function protectAgainstNonSysopEdits( WikiPage $page ): void {
		$cascade = false;
		$page->doUpdateRestrictions(
			[ 'edit' => 'sysop' ],
			[],
			$cascade,
			'Protect for permission test',
			$this->getTestSysop()->getUser()
		);
	}

	private function authorityWithGlobalEditButNoPageEdit(): Authority {
		// Holds the wiki-global 'edit' right, but cannot edit this specific (e.g. protected) page.
		// This fails the test if the page ever gated on the global right instead of per-title edit.
		$callback = static function ( string $permission, ?PageIdentity $page = null ): bool {
			return !( $permission === 'edit' && $page !== null );
		};
		return $this->mockRegisteredAuthority( $callback );
	}

	private function authorityWithNoPageRights(): Authority {
		return $this->mockRegisteredAuthority(
			static fn ( string $permission, ?PageIdentity $page = null ): bool => $page === null
		);
	}

	private function authorityThatCanEditButNotReadPages(): Authority {
		return $this->mockRegisteredAuthority(
			static fn ( string $permission, ?PageIdentity $page = null ): bool => $permission !== 'read' || $page === null
		);
	}

	private function authorityThatCanEdit(): Authority {
		$allowAll = static fn ( string $permission, ?PageIdentity $page = null ): bool => true;
		return $this->mockRegisteredAuthority( $allowAll );
	}

}
