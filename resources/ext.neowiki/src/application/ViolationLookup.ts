import type { Severity } from '@/domain/Severity';
import type { SubjectSummary } from '@/application/SubjectSummaryLookup';

export interface ViolationQuery {
	/** Only the Violations of this Schema's Subjects; null for every Schema. */
	schema: string | null;
	/** Only the Violations of this severity; null for both. */
	severity: Severity | null;
	search: string;
	/** The previous page's nextCursor; null for the first page. */
	cursor: string | null;
	limit: number;
}

/**
 * A Violation of a Subject as the reader may see it. Its code and args read through the same `neowiki-field-`
 * messages as in the Subject editor.
 */
export interface ListedViolation {
	subject: SubjectSummary;
	/** Null for a Violation of the Subject as a whole. */
	propertyName: string | null;
	propertyLabels?: Readonly<Record<string, string>>;
	code: string;
	args: string[];
	severity: Severity;
}

export interface ViolationList {
	violations: ListedViolation[];
	/** Null once the listing is exhausted. */
	nextCursor: string | null;
}

/**
 * A Property Definition the server leaves out of a Schema, and why.
 */
export interface ListedSchemaViolation {
	schema: string;
	schemaLabels?: Readonly<Record<string, string>>;
	propertyName: string;
	code: string;
	args: string[];
}

export interface ViolationLookup {
	/**
	 * Throws SubjectSummarySearchTimeoutError when the wiki stops a search that runs too long, and
	 * ViolationListDeniedError when the reader may not list them.
	 */
	getViolations( query: ViolationQuery ): Promise<ViolationList>;

	/** Schema by Schema. */
	getSchemaViolations(): Promise<ListedSchemaViolation[]>;
}
