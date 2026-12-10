<?php

declare( strict_types = 1 );

namespace ProfessionalWiki\NeoWiki\EntryPoints\Scribunto;

use Exception;
use InvalidArgumentException;
use ProfessionalWiki\NeoWiki\Application\LayoutLookup;
use ProfessionalWiki\NeoWiki\Application\PageDependencyRecorder;
use ProfessionalWiki\NeoWiki\Application\ViewStatement;
use ProfessionalWiki\NeoWiki\Application\ViewStatementsResolver;
use ProfessionalWiki\NeoWiki\Application\SubjectResolver;
use ProfessionalWiki\NeoWiki\Domain\Layout\Layout;
use ProfessionalWiki\NeoWiki\Domain\Layout\LayoutName;
use ProfessionalWiki\NeoWiki\Domain\Schema\Schema;
use ProfessionalWiki\NeoWiki\Domain\Schema\SchemaReferenceResolver;
use ProfessionalWiki\NeoWiki\Domain\Subject\Subject;
use ProfessionalWiki\NeoWiki\Presentation\ValueTextFormatter;

/**
 * The Statements a View of a Subject shows with a Layout, as Lua tables of plain text.
 */
class ViewStatementsLookup {

	public function __construct(
		private readonly SubjectResolver $subjectResolver,
		private readonly SchemaReferenceResolver $schemaResolver,
		private readonly LayoutLookup $layoutLookup,
		private readonly PageDependencyRecorder $pageDependencyRecorder,
		private readonly ViewStatementsResolver $viewStatementsResolver,
		private readonly ValueTextFormatter $valueTextFormatter,
	) {
	}

	/**
	 * Null where the Subject, or its Schema, does not exist or may not be read. A Layout that does not exist or may
	 * not be read counts as none.
	 *
	 * @return array<int, array{property: string, propertyType: string, values: array<int, string>}>|null
	 */
	public function getViewStatements( string $subjectId, ?string $layoutName ): ?array {
		$subject = $this->subjectResolver->resolveById( $subjectId );
		$schema = $subject === null ? null : $this->schemaOf( $subject );

		if ( $subject === null || $schema === null ) {
			return null;
		}

		$shown = $this->viewStatementsResolver->resolve( $schema, $subject, $this->layout( $layoutName ) );

		return LuaList::fromList( array_map( fn ( ViewStatement $statement ): array => [
			'property' => $statement->statement->getPropertyName()->text,
			'propertyType' => $statement->statement->getPropertyType(),
			'values' => LuaList::fromList( $this->valueTextFormatter->texts( $statement->property, $statement->statement->getValue() ) ),
		], $shown ) );
	}

	private function schemaOf( Subject $subject ): ?Schema {
		$this->pageDependencyRecorder->recordDependencyOnSchema( $subject->getSchemaReference() );

		try {
			return $this->schemaResolver->getSchema( $subject->getSchemaReference() );
		} catch ( Exception ) {
			return null;
		}
	}

	private function layout( ?string $layoutName ): ?Layout {
		try {
			return $layoutName === null ? null : $this->layoutLookup->getLayout( new LayoutName( $layoutName ) );
		} catch ( InvalidArgumentException ) {
			return null;
		}
	}

}
