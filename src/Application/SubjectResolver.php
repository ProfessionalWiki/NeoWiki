<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\Application;

use Exception;
use MediaWiki\Title\Title;
use ProfessionalWiki\NeoWiki\Application\Source\SchemaResolver;
use ProfessionalWiki\NeoWiki\Domain\Page\PageIdentifiers;
use ProfessionalWiki\NeoWiki\Domain\Page\PageSubjects;
use ProfessionalWiki\NeoWiki\Domain\PropertyType\Types\SelectType;
use ProfessionalWiki\NeoWiki\Domain\Relation\Relation;
use ProfessionalWiki\NeoWiki\Domain\Schema\Property\SelectProperty;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyDefinition;
use ProfessionalWiki\NeoWiki\Domain\Schema\PropertyName;
use ProfessionalWiki\NeoWiki\Domain\Statement;
use ProfessionalWiki\NeoWiki\Domain\Subject\Subject;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectDisplayName;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectId;
use ProfessionalWiki\NeoWiki\Domain\Subject\SubjectIdParser;
use ProfessionalWiki\NeoWiki\Domain\Value\NeoValue;
use ProfessionalWiki\NeoWiki\Domain\Value\StringValue;

class SubjectResolver {

	/**
	 * @var array<int, ?PageSubjects>
	 */
	private array $pageSubjectsByPageId = [];

	/**
	 * Every read of a local Subject goes through the page hosting it, and a page the reader may not
	 * read answers like a page without Subjects (ADR 27): the parse-time surfaces built on this
	 * resolver cannot tell a restricted page from an empty one. A local Subject no page hosts resolves
	 * to nothing for the same reason: there is no page to read it off.
	 *
	 * A sourced Subject has no page of this wiki at all, so it is read through its Source and served on
	 * that Source's vouch (ADR 23).
	 */
	public function __construct(
		private readonly SubjectContentRepository $subjectContentRepository,
		private readonly SubjectLookup $subjectLookup,
		private readonly PageIdentifiersLookup $pageIdentifiersLookup,
		private readonly PageReadAuthorizer $readAuthorizer,
		private readonly SubjectIdParser $subjectIdParser,
		private readonly PageDependencyRecorder $pageDependencyRecorder,
		private readonly SchemaResolver $schemaResolver,
	) {
	}

	public function resolveById( string $subjectIdText ): ?Subject {
		$subjectId = $this->subjectIdParser->parse( $subjectIdText );

		if ( $subjectId === null ) {
			return null;
		}

		try {
			if ( !$subjectId->isLocal() ) {
				return $this->subjectLookup->getSubject( $subjectId );
			}

			$page = $this->pageIdentifiersLookup->getPageIdOfSubject( $subjectId );

			return $page === null ? null : $this->getPageSubjects( $page )?->getAllSubjects()->getSubject( $subjectId );
		} catch ( Exception ) {
			return null;
		}
	}

	/**
	 * A Subject of this wiki is named as on the page hosting it, as a relation target is.
	 */
	public function resolveDisplayNameById( string $subjectIdText ): ?string {
		$subjectId = $this->subjectIdParser->parse( $subjectIdText );

		if ( $subjectId === null ) {
			return null;
		}

		try {
			if ( $subjectId->isLocal() ) {
				return $this->resolveDisplayNameOnHostingPage( $subjectId );
			}

			$subject = $this->subjectLookup->getSubject( $subjectId );

			return $subject === null ? null : SubjectDisplayName::forSubjectWithoutPage( $subject );
		} catch ( Exception ) {
			return null;
		}
	}

	/**
	 * Whether reads name the Subject after its Host Subject, as a Dependent Subject without a name of its own that a
	 * Subject on its page points at. False for one no page the reader may read hosts.
	 */
	public function isNamedAfterHostSubject( SubjectId $subjectId, HostSubjectBuilder $hostSubjectBuilder ): bool {
		try {
			$page = $subjectId->isLocal() ? $this->pageIdentifiersLookup->getPageIdOfSubject( $subjectId ) : null;
			$pageSubjects = $page === null ? null : $this->getPageSubjects( $page );
			$subject = $pageSubjects?->getAllSubjects()->getSubject( $subjectId );

			if ( $page === null || $pageSubjects === null || $subject === null ) {
				return false;
			}

			$this->pageDependencyRecorder->recordDependencyOnSchema( $subject->getSchemaReference() );

			return SubjectDisplayName::labelOrPageName( $subject, $pageSubjects, $page->getTitle() ) === null
				&& $hostSubjectBuilder->build( $subject, $pageSubjects, $page->getTitle() ) !== null;
		} catch ( Exception ) {
			return false;
		}
	}

	public function resolveMainByPageName( string $pageName ): ?Subject {
		$title = Title::newFromText( $pageName );

		if ( $title === null ) {
			return null;
		}

		return $this->resolveMainByTitle( $title );
	}

	public function resolveMainByTitle( Title $title ): ?Subject {
		return $this->getPageSubjectsByTitle( $title )?->getMainSubject();
	}

	public function resolveMainDisplayNameByTitle( Title $title ): ?string {
		$pageSubjects = $this->getPageSubjectsByTitle( $title );
		$mainSubject = $pageSubjects?->getMainSubject();

		if ( $pageSubjects === null || $mainSubject === null ) {
			return null;
		}

		return SubjectDisplayName::forSubject( $mainSubject, $pageSubjects, $title->getPrefixedText() );
	}

	/**
	 * The page is a dependency even when it does not exist or may not be read. The reader named it, so
	 * recording it tells them nothing. Dependencies are kept from the parse on save, which reads as an
	 * anonymous user: skipping a page that user may not read would leave the pages reading it stale.
	 */
	public function getPageSubjectsByTitle( Title $title ): ?PageSubjects {
		$this->pageDependencyRecorder->recordDependencyOn( $title );

		if ( !$this->readAuthorizer->authorizeReadByPageTitle( $title ) ) {
			return null;
		}

		return $this->subjectContentRepository
			->getSubjectContentByPageTitle( $title )
			?->getPageSubjects();
	}

	/**
	 * A relation target need not carry a label, so the display name stands in for one. The target is
	 * read off the page hosting it, which supplies both inputs the fallback needs: a label-less target
	 * that is its page's Main Subject reads as the page name, and any other reads as its Schema name.
	 * The target ID remains the last resort, for a target that does not resolve at all.
	 */
	public function resolveRelationLabel( Relation $relation ): string {
		try {
			$displayName = $this->resolveDisplayNameOnHostingPage( $relation->targetId );

			if ( $displayName !== null ) {
				return $displayName;
			}
		} catch ( Exception ) {
			// Fall through to ID
		}

		return $relation->targetId->text;
	}

	/**
	 * The option ids of a select Statement become their labels in the Subject's Schema; an id the Schema
	 * does not have stays as it is. Every other value is returned as stored.
	 */
	public function resolveDisplayValue( Subject $subject, Statement $statement ): NeoValue {
		$value = $statement->getValue();

		if ( !$value instanceof StringValue || $statement->getPropertyType() !== SelectType::NAME ) {
			return $value;
		}

		$property = $this->getPropertyDefinition( $subject, $statement->getPropertyName() );

		if ( !$property instanceof SelectProperty ) {
			return $value;
		}

		return new StringValue( ...array_map(
			static fn ( string $id ): string => $property->getOption( $id )?->getLabel() ?? $id,
			$value->strings
		) );
	}

	private function getPropertyDefinition( Subject $subject, PropertyName $propertyName ): ?PropertyDefinition {
		$reference = $subject->getSchemaReference();
		$this->pageDependencyRecorder->recordDependencyOnSchema( $reference );

		try {
			$schema = $this->schemaResolver->getSchema( $reference );
		} catch ( Exception ) {
			return null;
		}

		return $schema !== null && $schema->hasProperty( $propertyName ) ? $schema->getProperty( $propertyName ) : null;
	}

	private function resolveDisplayNameOnHostingPage( SubjectId $subjectId ): ?string {
		$page = $this->pageIdentifiersLookup->getPageIdOfSubject( $subjectId );

		if ( $page === null ) {
			return null;
		}

		$pageSubjects = $this->getPageSubjects( $page );
		$subject = $pageSubjects?->getAllSubjects()->getSubject( $subjectId );

		if ( $pageSubjects === null || $subject === null ) {
			return null;
		}

		return SubjectDisplayName::forSubject( $subject, $pageSubjects, $page->getTitle() );
	}

	/**
	 * One read, and one read check, per page for the resolver's lifetime: the relations a page
	 * renders mostly point at Subjects of that same page, and each would otherwise load the whole
	 * slot again. The Lua library keeps one resolver per parse; {{#neowiki_value}} builds one per
	 * call, so there the memo only spans that call's relation labels.
	 */
	private function getPageSubjects( PageIdentifiers $page ): ?PageSubjects {
		$pageId = $page->getId();

		if ( !array_key_exists( $pageId->id, $this->pageSubjectsByPageId ) ) {
			$this->pageSubjectsByPageId[$pageId->id] = $this->readAuthorizer->authorizeReadByPageId( $pageId )
				? $this->readPageSubjects( $page )
				: null;
		}

		return $this->pageSubjectsByPageId[$pageId->id];
	}

	/**
	 * Only a page that may be read is a dependency here. The reader did not name it: the index led from
	 * a Subject ID to it, so recording a page they may not read would tell them where that Subject lives
	 * (ADR 27).
	 */
	private function readPageSubjects( PageIdentifiers $page ): ?PageSubjects {
		$title = Title::newFromText( $page->getTitle() );

		if ( $title !== null ) {
			$this->pageDependencyRecorder->recordDependencyOn( $title );
		}

		return $this->subjectContentRepository->getSubjectContentByPageId( $page->getId() )?->getPageSubjects();
	}

}
