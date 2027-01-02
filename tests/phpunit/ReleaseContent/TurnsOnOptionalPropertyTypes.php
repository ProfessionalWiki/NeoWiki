<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\ReleaseContent;

use ProfessionalWiki\NeoWiki\NeoWikiExtension;

/**
 * Turns on every optional Property Type: a wiki can read what was stored with one only while that type is on.
 */
trait TurnsOnOptionalPropertyTypes {

	private function turnOnOptionalPropertyTypes(): void {
		$this->overrideConfigValue( 'NeoWikiEnableExperimentalFeatures', true );
		NeoWikiExtension::resetInstance();
	}

	/**
	 * @after
	 */
	protected function optionalPropertyTypesTearDown(): void {
		NeoWikiExtension::resetInstance();
	}

}
