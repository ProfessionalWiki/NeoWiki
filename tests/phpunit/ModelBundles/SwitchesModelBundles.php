<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\ModelBundles;

use ProfessionalWiki\NeoWiki\NeoWikiExtension;

/**
 * Turns Model Bundles on or off for a test, whatever the wiki's LocalSettings.php says.
 */
trait SwitchesModelBundles {

	private function setModelBundlesEnabled( bool $enabled ): void {
		$this->overrideConfigValues( [
			'NeoWikiEnableModelBundles' => false,
			'NeoWikiEnableExperimentalFeatures' => $enabled,
		] );
		NeoWikiExtension::resetInstance();
	}

	/**
	 * @after
	 */
	protected function modelBundlesTearDown(): void {
		NeoWikiExtension::resetInstance();
	}

}
