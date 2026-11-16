import type {
	ListedSchemaViolation, ListedViolation, ViolationList, ViolationLookup, ViolationQuery,
} from '@/application/ViolationLookup';
import type { HttpClient } from '@/infrastructure/HttpClient/HttpClient';
import { isSearchTimeout, summaryFromJson, type SubjectSummaryJson } from '@/persistence/RestSubjectSummaryLookup';
import { labelsFromJson } from '@/domain/labels';
import { SubjectSummarySearchTimeoutError } from '@/application/SubjectSummarySearchTimeoutError';
import { ViolationListDeniedError } from '@/application/ViolationListDeniedError';

type ListedViolationJson = Omit<ListedViolation, 'subject'> & { subject: SubjectSummaryJson };

export class RestViolationLookup implements ViolationLookup {

	public constructor(
		private readonly mediaWikiRestApiUrl: string,
		private readonly httpClient: HttpClient,
	) {
	}

	public async getViolations( query: ViolationQuery ): Promise<ViolationList> {
		const params = new URLSearchParams( { search: query.search, limit: String( query.limit ) } );

		// Absent means every Schema, both severities and the first page; an empty value would name nothing.
		if ( query.schema !== null ) {
			params.set( 'schema', query.schema );
		}

		if ( query.severity !== null ) {
			params.set( 'severity', query.severity );
		}

		if ( query.cursor !== null ) {
			params.set( 'cursor', query.cursor );
		}

		const response = await this.httpClient.get(
			`${ this.mediaWikiRestApiUrl }/neowiki/v0/violations?${ params.toString() }`,
		);

		if ( !response.ok ) {
			if ( response.status === 403 ) {
				throw new ViolationListDeniedError();
			}

			if ( await isSearchTimeout( response ) ) {
				throw new SubjectSummarySearchTimeoutError();
			}

			throw new Error( 'Error fetching violations' );
		}

		const json = await response.json() as { violations: ListedViolationJson[]; nextCursor: string | null };

		return {
			violations: json.violations.map( ( violation ) => ( {
				...violation,
				subject: summaryFromJson( violation.subject ),
				propertyLabels: labelsFromJson( violation.propertyLabels ),
			} ) ),
			nextCursor: json.nextCursor,
		};
	}

	public async getSchemaViolations(): Promise<ListedSchemaViolation[]> {
		const response = await this.httpClient.get( `${ this.mediaWikiRestApiUrl }/neowiki/v0/schema-violations` );

		if ( !response.ok ) {
			throw new Error( 'Error fetching schema violations' );
		}

		return ( ( await response.json() ).violations as ListedSchemaViolation[] ).map( ( violation ) => ( {
			...violation,
			schemaLabels: labelsFromJson( violation.schemaLabels ),
		} ) );
	}

}
