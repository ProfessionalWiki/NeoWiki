import type { DateFormat } from '@/domain/propertyTypes/DateFormat';
import { userLanguageTag } from '@/presentation/languages';

export function userDateFormat(): DateFormat {
	return {
		...( mw.config.get( 'wgNeoWikiDateFormats' ) as Pick<DateFormat, 'day' | 'month' | 'dateTime'> ),
		language: userLanguageTag(),
		monthNames: mw.language.months,
		convertNumber: mw.language.convertNumber,
	};
}
