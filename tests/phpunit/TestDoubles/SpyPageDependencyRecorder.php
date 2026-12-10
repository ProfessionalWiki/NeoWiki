<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Tests\TestDoubles;

use MediaWiki\Title\Title;
use MediaWiki\Title\TitleValue;
use ProfessionalWiki\NeoWiki\Application\PageDependencyRecorder;
use ProfessionalWiki\NeoWiki\Domain\Layout\LayoutName;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaReference;

class SpyPageDependencyRecorder implements PageDependencyRecorder {

	/**
	 * @var TitleValue[]
	 */
	public array $recordedPages = [];

	/**
	 * @var SchemaReference[]
	 */
	public array $recordedSchemas = [];

	/**
	 * @var LayoutName[]
	 */
	public array $recordedLayouts = [];

	public function recordDependencyOn( Title $page ): void {
		$this->recordedPages[] = $page->getTitleValue();
	}

	public function recordDependencyOnSchema( SchemaReference $schema ): void {
		$this->recordedSchemas[] = $schema;
	}

	public function recordDependencyOnLayout( LayoutName $layout ): void {
		$this->recordedLayouts[] = $layout;
	}

}
