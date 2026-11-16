import type { MenuItemData, TableColumn } from '@wikimedia/codex';
import type { ListedSchemaViolation, ListedViolation } from '@/application/ViolationLookup.ts';
import { isSeverity, type Severity } from '@/domain/Severity.ts';
import { labelForReader } from '@/presentation/languages.ts';
import { SubjectSummarySearchTimeoutError } from '@/application/SubjectSummarySearchTimeoutError.ts';
import { ViolationListDeniedError } from '@/application/ViolationListDeniedError.ts';

type ViolationColumnId = 'subject' | 'schema' | 'property' | 'problem';

const COLUMN_LABELS: Record<ViolationColumnId, string> = {
	subject: 'neowiki-subjects-column-subject',
	schema: 'neowiki-subjects-column-schema',
	property: 'neowiki-violations-column-property',
	problem: 'neowiki-violations-column-problem',
};

function columns( ids: ViolationColumnId[] ): TableColumn[] {
	return ids.map( ( id ) => ( { id, label: mw.msg( COLUMN_LABELS[ id ] ) } ) );
}

/** The Schema column says nothing once one Schema is chosen. */
export function violationColumns( options: { showSchema: boolean } ): TableColumn[] {
	return columns( [ 'subject', ...( options.showSchema ? [ 'schema' as const ] : [] ), 'property', 'problem' ] );
}

export function schemaViolationColumns(): TableColumn[] {
	return columns( [ 'schema', 'property', 'problem' ] );
}

/** With the Subject editor's message for the same Violation, its arguments as the wiki stored them. */
export function violationProblem( violation: ListedViolation ): string {
	return mw.message( `neowiki-field-${ violation.code }`, ...violation.args ).text();
}

export function schemaViolationProblem( violation: ListedSchemaViolation ): string {
	return mw.message( `neowiki-schema-violation-${ violation.code }`, ...violation.args ).text();
}

/** What the UI calls the property, or nothing for a Violation of the Subject as a whole. */
export function violationPropertyName( violation: ListedViolation ): string {
	return violation.propertyName === null ? '' : labelForReader( violation.propertyLabels ) ?? violation.propertyName;
}

/** CdxSelect needs a value for both severities; no severity is empty. */
export const BOTH_SEVERITIES = '';

export function severityMenuItems(): MenuItemData[] {
	return [
		{ value: BOTH_SEVERITIES, label: mw.msg( 'neowiki-violations-severity-all' ) },
		{ value: 'error', label: mw.msg( 'neowiki-violations-severity-error' ) },
		{ value: 'warning', label: mw.msg( 'neowiki-violations-severity-warning' ) },
	];
}

export function severityOfChoice( choice: string ): Severity | null {
	return isSeverity( choice ) ? choice : null;
}

export function violationsEmptyMessage( search: string ): string {
	return search === '' ? mw.msg( 'neowiki-violations-empty' ) : mw.msg( 'neowiki-violations-no-match', search );
}

/** Suggesting a Schema helps a search that took too long only while none is chosen. */
export function violationsFailureMessage( error: unknown, schema: string | null ): string {
	if ( error instanceof ViolationListDeniedError ) {
		return mw.msg( 'neowiki-violations-denied' );
	}

	if ( !( error instanceof SubjectSummarySearchTimeoutError ) ) {
		return mw.msg( 'neowiki-violations-load-error' );
	}

	return schema === null ? mw.msg( 'neowiki-subjects-search-timeout' ) : mw.msg( 'neowiki-subjects-search-timeout-schema' );
}
