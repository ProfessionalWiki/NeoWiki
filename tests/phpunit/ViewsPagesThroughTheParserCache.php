<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests;

use MediaWiki\Deferred\DeferredUpdates;
use MediaWiki\Page\PageRecord;
use MediaWiki\Parser\ParserOptions;
use Wikimedia\Rdbms\IDBAccessObject;

/**
 * Views pages as an anonymous reader does, through the parser cache, for tests of when a cached page is
 * purged. For a MediaWikiIntegrationTestCase.
 */
trait ViewsPagesThroughTheParserCache {

	private function runPendingUpdates(): void {
		DeferredUpdates::doUpdates();
		$this->runJobs( [ 'minJobs' => 0 ] );
	}

	private function cache( string ...$pageNames ): void {
		foreach ( $pageNames as $pageName ) {
			$this->asViewed( $pageName );

			$this->assertTrue( $this->isServedFromCache( $pageName ), "$pageName is served from cache before the change" );
		}
	}

	/**
	 * Loaded afresh each time: a purge shows as a newer touched time, which a page loaded before it
	 * does not know about.
	 */
	private function page( string $pageName ): PageRecord {
		$page = $this->getServiceContainer()->getPageStore()
			->getPageByName( NS_MAIN, $pageName, IDBAccessObject::READ_LATEST );

		$this->assertNotNull( $page );

		return $page;
	}

	private function viewOptions(): ParserOptions {
		return ParserOptions::newFromAnon();
	}

	private function isServedFromCache( string $pageName ): bool {
		return $this->getServiceContainer()->getParserCache()->get( $this->page( $pageName ), $this->viewOptions() ) !== false;
	}

	/**
	 * What an anonymous reader of the page gets, through the parser cache as on a page view. Parser
	 * output access also holds the current request's outputs in memory per revision, and a purge makes
	 * no revision, so a new instance stands in for the next request's.
	 */
	private function asViewed( string $pageName ): string {
		$this->getServiceContainer()->resetServiceForTesting( 'ParserOutputAccess' );

		return $this->getServiceContainer()->getParserOutputAccess()
			->getParserOutput( $this->page( $pageName ), $this->viewOptions() )
			->getValue()->getContentHolderText();
	}

	/**
	 * The parser cache compares an entry with its page's touched time to the second, and caching a page
	 * and purging it both stamp PHP's own clock, which ConvertibleTimestamp cannot fake: a purge within
	 * the second the entry was cached in would look like no purge at all.
	 */
	private function waitForTheNextSecond(): void {
		time_sleep_until( time() + 1 );
	}

}
