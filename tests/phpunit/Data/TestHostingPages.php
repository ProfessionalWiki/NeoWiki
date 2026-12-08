<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\Data;

use ProfessionalWiki\NeoWiki\Application\PageReadAuthorizer;
use ProfessionalWiki\NeoWiki\Application\SubjectHostingPageResolver;
use ProfessionalWiki\NeoWiki\Domain\Page\PageId;
use ProfessionalWiki\NeoWiki\Domain\Page\PageIdentifiers;
use ProfessionalWiki\NeoWiki\Domain\Page\PageSubjects;
use ProfessionalWiki\NeoWiki\Domain\Subject\Subject;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectId;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectMap;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\InMemoryPageIdentifiersLookup;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\InMemorySubjectContentRepository;
use ProfessionalWiki\NeoWiki\Tests\TestDoubles\StubPageReadAuthorizer;

class TestHostingPages {

	public const string SUBJECT_ID = 's11111111111127';

	/**
	 * The Subject under test sits on a namespaced page between two others, so neither a hardcoded
	 * main-namespace id nor an implementation answering with some other seeded page passes.
	 */
	public static function newResolverForSubjectOnNamespacedPage( ?PageReadAuthorizer $readAuthorizer = null ): SubjectHostingPageResolver {
		return new SubjectHostingPageResolver(
			new InMemoryPageIdentifiersLookup( [
				[ new SubjectId( 's11111111111126' ), new PageIdentifiers( new PageId( 6 ), 'Earlier page', 0 ) ],
				[ new SubjectId( self::SUBJECT_ID ), new PageIdentifiers( new PageId( 7 ), 'Help:Test page', 12 ) ],
				[ new SubjectId( 's11111111111128' ), new PageIdentifiers( new PageId( 8 ), 'Talk:Later page', 1 ) ],
			] ),
			$readAuthorizer ?? new StubPageReadAuthorizer( allowed: true )
		);
	}

	/**
	 * A Subject read by ID is resolved through the page hosting it, so a Subject that exists is one
	 * placed on a page of its own, as its Main Subject. The pages are named Page 1001, Page 1002 and so on.
	 */
	public static function placeOnOwnPages(
		InMemorySubjectContentRepository $repo,
		Subject ...$subjects
	): InMemoryPageIdentifiersLookup {
		$pageIdentifiersLookup = new InMemoryPageIdentifiersLookup();
		$pageId = 1000;

		foreach ( $subjects as $subject ) {
			$pageId++;

			$repo->setContentForPageId( $pageId, new PageSubjects( $subject, new SubjectMap() ) );
			$pageIdentifiersLookup->addIdentifiers(
				$subject->getId(),
				new PageIdentifiers( new PageId( $pageId ), 'Page ' . $pageId, 0 )
			);
		}

		return $pageIdentifiersLookup;
	}

}
