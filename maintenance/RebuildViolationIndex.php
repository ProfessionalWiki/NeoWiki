<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Maintenance;

use MediaWiki\Maintenance\LoggedUpdateMaintenance;
use MediaWiki\Registration\ExtensionRegistry;
use ProfessionalWiki\NeoWiki\EntryPoints\Jobs\RebuildViolationIndexJob;
use ProfessionalWiki\NeoWiki\Persistence\MediaWiki\DatabaseViolationIndex;

$basePath = getenv( 'MW_INSTALL_PATH' ) !== false ? getenv( 'MW_INSTALL_PATH' ) : __DIR__ . '/../../..';

require_once $basePath . '/maintenance/Maintenance.php';

/**
 * update.php runs it once per NeoWiki version; running it again for the same version needs --force.
 */
class RebuildViolationIndex extends LoggedUpdateMaintenance {

	public function __construct() {
		parent::__construct();

		$this->requireExtension( 'NeoWiki' );
		$this->addDescription(
			'Queues jobs that check the Subjects every page publishes against their Schemas and record their ' .
			'Violations. Run this after enabling or disabling an extension that adds Property Types, since that ' .
			'can change which values are valid without changing a page.'
		);
	}

	protected function getUpdateKey(): string {
		return 'neowiki-rebuild-violation-index-' . ExtensionRegistry::getInstance()->getAllThings()['NeoWiki']['version'];
	}

	protected function doDBUpdates(): bool {
		// update.php runs its post-update scripts even when told to apply no schema changes, so the table can
		// be missing. Not done, so the run that creates it still fills it.
		if ( !$this->getDB( DB_PRIMARY )->tableExists( DatabaseViolationIndex::TABLE, __METHOD__ ) ) {
			$this->output( "The NeoWiki Violation index table does not exist yet; nothing to rebuild.\n" );
			return false;
		}

		$this->getServiceContainer()->getJobQueueGroup()->push( RebuildViolationIndexJob::newSpecification() );
		$this->output( "Queued jobs that check the Subjects of every page for Violations.\n" );

		return true;
	}

}

$maintClass = RebuildViolationIndex::class;
require_once RUN_MAINTENANCE_IF_MAIN;
