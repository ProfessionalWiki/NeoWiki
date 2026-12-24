<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\EntryPoints;

use MediaWiki\Context\RequestContext;
use MediaWiki\MainConfigNames;
use MediaWiki\Output\OutputPage;
use MediaWiki\Permissions\Authority;
use MediaWiki\Title\Title;
use MediaWiki\User\User;
use ProfessionalWiki\NeoWiki\EntryPoints\NeoWikiHooks;
use ProfessionalWiki\NeoWiki\Presentation\ViewHtmlBuilder;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiIntegrationTestCase;
use ProfessionalWiki\NeoWiki\Tests\NeoWikiMockAuthorityTrait;

/**
 * @covers \ProfessionalWiki\NeoWiki\EntryPoints\NeoWikiHooks::onBeforePageDisplay
 * @group Database
 */
class SubjectEditPermissionHintTest extends NeoWikiIntegrationTestCase {

	use NeoWikiMockAuthorityTrait;

	private const string VISITOR_IP = '192.0.2.7';

	protected function setUp(): void {
		parent::setUp();
		$this->setUpNeo4j();
	}

	public function testTellsTheFrontendTheViewerMayEditThePagesSubjects(): void {
		$title = $this->getExistingTestPage( 'SubjectEditPermissionHintTest editable' )->getTitle();

		$out = $this->renderContentPage( $title, $this->getTestSysop()->getAuthority() );

		$this->assertTrue( $out->getJsConfigVars()['wgNeoWikiCanEditPageSubjects'] );
	}

	public function testTellsTheFrontendAViewerWhoMayNotEditThePageMayNotEditItsSubjects(): void {
		$title = $this->getExistingTestPage( 'SubjectEditPermissionHintTest protected' )->getTitle();

		$out = $this->renderContentPage(
			$title,
			$this->authorityThatCannotEditPageId( $title->getArticleID() )
		);

		$this->assertFalse(
			$out->getJsConfigVars()['wgNeoWikiCanEditPageSubjects'],
			'The decision must be the one made for the page being viewed.'
		);
	}

	public function testOffersTheSubjectCreatorOnlyToAViewerWhoMayEditThePage(): void {
		$title = $this->getExistingTestPage( 'SubjectEditPermissionHintTest creator' )->getTitle();

		$editable = $this->renderContentPage( $title, $this->getTestSysop()->getAuthority() );
		$protected = $this->renderContentPage(
			$title,
			$this->authorityThatCannotEditPageId( $title->getArticleID() )
		);

		$this->assertStringContainsString( 'data-mw-neowiki-create-subject', $editable->getHTML() );
		$this->assertStringNotContainsString( 'data-mw-neowiki-create-subject', $protected->getHTML() );
	}

	public function testABlockedLoggedOutVisitorGetsTheHintsOfEveryLoggedOutVisitor(): void {
		$this->setGroupPermissions( '*', 'edit', true );
		$title = $this->getExistingTestPage( 'SubjectEditPermissionHintTest blocked IP' )->getTitle();
		$visitor = $this->newLoggedOutVisitor();
		$this->block( self::VISITOR_IP );
		$this->assertFalse( $visitor->definitelyCan( 'edit', $title ), 'Precondition: the block applies' );

		$out = $this->renderContentPage( $title, $visitor );

		$this->assertOffersSubjectEditing( $out );
	}

	public function testARateLimitedLoggedOutVisitorGetsTheHintsOfEveryLoggedOutVisitor(): void {
		$this->setGroupPermissions( '*', 'edit', true );
		$title = $this->getExistingTestPage( 'SubjectEditPermissionHintTest rate-limited IP' )->getTitle();
		$this->overrideConfigValue( MainConfigNames::RateLimits, [ 'edit' => [ 'ip' => [ 1, 60 ] ] ] );
		$visitor = $this->newLoggedOutVisitor();
		$this->assertTrue( $visitor->authorizeWrite( 'edit', $title ), 'Precondition: visitors may edit' );
		$this->assertFalse( $visitor->definitelyCan( 'edit', $title ), 'Precondition: the rate limit is used up' );

		$out = $this->renderContentPage( $title, $visitor );

		$this->assertOffersSubjectEditing( $out );
	}

	public function testOffersNoEditingToALoggedOutVisitorOfAProtectedPage(): void {
		$this->setGroupPermissions( '*', 'edit', true );
		$page = $this->getExistingTestPage( 'SubjectEditPermissionHintTest protected from visitors' );
		$cascade = false;
		$page->doUpdateRestrictions( [ 'edit' => 'sysop' ], [], $cascade, 'Test', $this->getTestSysop()->getUser() );

		$out = $this->renderContentPage( $page->getTitle(), $this->newLoggedOutVisitor() );

		$this->assertFalse( $out->getJsConfigVars()['wgNeoWikiCanEditPageSubjects'] );
		$this->assertStringNotContainsString( 'data-mw-neowiki-create-subject', $out->getHTML() );
	}

	public function testOffersNoEditingToALoggedOutVisitorWhereOnlyTemporaryAccountsMayEdit(): void {
		$this->enableAutoCreateTempUser();
		$this->setGroupPermissions( [ '*' => [ 'edit' => false ], 'temp' => [ 'edit' => true ] ] );
		$title = $this->getExistingTestPage( 'SubjectEditPermissionHintTest temporary accounts' )->getTitle();

		$out = $this->renderContentPage( $title, $this->newLoggedOutVisitor() );

		$this->assertFalse( $out->getJsConfigVars()['wgNeoWikiCanEditPageSubjects'] );
	}

	public function testOffersNoEditingToABlockedUser(): void {
		$title = $this->getExistingTestPage( 'SubjectEditPermissionHintTest blocked user' )->getTitle();
		$user = $this->getMutableTestUser()->getUser();
		$this->block( $user->getName() );

		$out = $this->renderContentPage( $title, $user );

		$this->assertFalse( $out->getJsConfigVars()['wgNeoWikiCanEditPageSubjects'] );
	}

	private function newLoggedOutVisitor(): User {
		RequestContext::getMain()->getRequest()->setIP( self::VISITOR_IP );

		return $this->getServiceContainer()->getUserFactory()->newAnonymous( self::VISITOR_IP );
	}

	private function block( string $target ): void {
		$status = $this->getServiceContainer()->getBlockUserFactory()
			->newBlockUser( $target, $this->getTestSysop()->getAuthority(), 'infinity', 'Blocked in a test' )
			->placeBlock();

		$this->assertStatusGood( $status );
	}

	private function assertOffersSubjectEditing( OutputPage $out ): void {
		$this->assertTrue( $out->getJsConfigVars()['wgNeoWikiCanEditPageSubjects'] );
		$this->assertStringContainsString( 'data-mw-neowiki-create-subject', $out->getHTML() );
	}

	/**
	 * The page shows a View, so the frontend loads whether or not the viewer may edit.
	 */
	private function renderContentPage( Title $title, Authority $authority ): OutputPage {
		$context = new RequestContext();
		$context->setTitle( $title );
		$context->setAuthority( $authority );

		$out = $context->getOutput();
		$out->setArticleFlag( true );
		$out->setRevisionId( $title->getLatestRevID() );
		$out->addHTML( ViewHtmlBuilder::viewPlaceholderHtml( 's1demo1aaaaaaa1' ) );

		NeoWikiHooks::onBeforePageDisplay( $out, $context->getSkin() );

		return $out;
	}

}
