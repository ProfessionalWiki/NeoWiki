import type { DateFormat } from '@/domain/propertyTypes/DateFormat';
import { DateTextReading, readDateText } from '@/domain/propertyTypes/dateText';

/**
 * Reads what someone typed into an EDTF date field: a date written the way the date field reads one, as the EDTF it
 * is stored as, and any other text as EDTF itself, for the wiki to check.
 */
export function readEdtfText( text: string, format: DateFormat ): DateTextReading {
	const reading = readDateText( text, format );

	return reading.kind === 'unreadable' ? { kind: 'date', iso: text.trim() } : reading;
}
