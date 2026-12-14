import type { SubjectId } from '@/domain/SubjectId';
import type { SchemaName } from '@/domain/Schema';
import type { StatementList } from '@/domain/StatementList';
import type { Subject } from '@/domain/Subject';

/**
 * What a save of a Subject the wiki holds sends.
 */
export interface SubjectEdit {
	readonly id: SubjectId;
	/**
	 * The revision the edit starts from, as read; null for a Subject only this session has written.
	 */
	readonly baseRevisionId: number | null;
	readonly label: string | null;
	readonly statements: StatementList;
}

/**
 * What a save of a Subject the wiki does not hold yet sends. An id minted beforehand lets relations point at it
 * before it exists.
 */
export interface NewSubject {
	readonly id?: SubjectId;
	readonly schemaName: SchemaName;
	readonly label: string | null;
	readonly statements: StatementList;
}

/**
 * The Dependent Subjects a write creates or replaces with the Subject it names; the wiki keeps the others that
 * Subject still reaches.
 */
export type DependentSubjects = readonly {
	readonly id: SubjectId;
	readonly schemaName: SchemaName;
	readonly statements: StatementList;
}[];

export function newSubjectOf( subject: Subject ): Required<NewSubject> {
	return {
		id: subject.getId(),
		schemaName: subject.getSchemaName(),
		label: subject.getLabel(),
		statements: subject.getStatements(),
	};
}

export function dependentSubjectsOf( subjects: readonly Subject[] ): DependentSubjects {
	return subjects.map( ( subject ) => ( {
		id: subject.getId(),
		schemaName: subject.getSchemaName(),
		statements: subject.getStatements(),
	} ) );
}
