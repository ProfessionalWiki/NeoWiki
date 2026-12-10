<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Persistence;

use ProfessionalWiki\NeoWiki\Domain\Page\PageDateTime;
use ProfessionalWiki\NeoWiki\Domain\Page\PageProperties;
use ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyDeclaration;
use ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyProvider;
use ProfessionalWiki\NeoWiki\Domain\Page\PagePropertyProviderContext;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\DateTimeType;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\NumberType;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\TextType;

class CorePagePropertyProvider implements PagePropertyProvider {

	public function getProperties( PagePropertyProviderContext $context ): array {
		return [
			PageProperties::NAME => $context->pageTitle,
			'namespaceId' => $context->namespaceId,
			'dbKey' => $context->pageDbKey,
			'creationTime' => new PageDateTime( $context->creationTime ),
			'lastUpdated' => new PageDateTime( $context->modificationTime ),
			'categories' => $context->categories,
			'lastEditor' => $context->lastEditor,
		];
	}

	/**
	 * @return PagePropertyDeclaration[]
	 */
	public function getDeclarations(): array {
		return [
			new PagePropertyDeclaration(
				key: PageProperties::NAME,
				propertyType: TextType::NAME,
				multiple: false,
				labelMessageKey: 'neowiki-page-property-name'
			),
			new PagePropertyDeclaration(
				key: 'namespaceId',
				propertyType: NumberType::NAME,
				multiple: false,
				labelMessageKey: 'neowiki-page-property-namespaceid'
			),
			new PagePropertyDeclaration(
				key: 'dbKey',
				propertyType: TextType::NAME,
				multiple: false,
				labelMessageKey: 'neowiki-page-property-dbkey'
			),
			new PagePropertyDeclaration(
				key: 'creationTime',
				propertyType: DateTimeType::NAME,
				multiple: false,
				labelMessageKey: 'neowiki-page-property-creationtime'
			),
			new PagePropertyDeclaration(
				key: 'lastUpdated',
				propertyType: DateTimeType::NAME,
				multiple: false,
				labelMessageKey: 'neowiki-page-property-lastupdated'
			),
			new PagePropertyDeclaration(
				key: 'categories',
				propertyType: TextType::NAME,
				multiple: true,
				labelMessageKey: 'neowiki-page-property-categories'
			),
			new PagePropertyDeclaration(
				key: 'lastEditor',
				propertyType: TextType::NAME,
				multiple: false,
				labelMessageKey: 'neowiki-page-property-lasteditor'
			),
		];
	}

}
