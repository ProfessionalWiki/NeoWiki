import type { HttpClient } from '@/infrastructure/HttpClient/HttpClient';
import type { SubjectViolation } from '@/domain/SubjectViolation';
import { parseViolations } from '@/persistence/violationParsing';

/**
 * The violations a dry-run endpoint answers. None when the dry-run fails: it gives no live feedback then, and the
 * editor goes on without it.
 */
export async function requestViolations(
	httpClient: HttpClient,
	url: string,
	payload: Record<string, unknown>,
): Promise<SubjectViolation[]> {
	let response: Response;
	try {
		response = await httpClient.post( url, payload );
	} catch {
		return [];
	}

	if ( !response.ok ) {
		return [];
	}

	return parseViolations( await response.json() ) ?? [];
}
