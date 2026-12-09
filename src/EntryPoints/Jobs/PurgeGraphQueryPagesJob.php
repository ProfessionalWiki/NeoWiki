<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\Jobs;

use GenericParameterJob;
use Job;
use JobSpecification;
use ProfessionalWiki\NeoWiki\NeoWikiExtension;

class PurgeGraphQueryPagesJob extends Job implements GenericParameterJob {

	public const string TYPE = 'neowikiPurgeGraphQueryPages';

	public function __construct( array $params ) {
		parent::__construct( self::TYPE, $params );
	}

	/**
	 * Filed as deduplicable: the job carries no state and finds the pages when it runs, so the writes of
	 * an import queue one purge while it waits, and a write after it starts queues the next.
	 */
	public static function newSpecification(): JobSpecification {
		return new JobSpecification( self::TYPE, [], [ 'removeDuplicates' => true ] );
	}

	public function run(): bool {
		NeoWikiExtension::getInstance()->newGraphQueryPagesPurger()->purgeGraphQueryPages();

		return true;
	}

}
