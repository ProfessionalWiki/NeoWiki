/**
 * MediaWiki's date formats for a reader, in the syntax of its Language::sprintfDate(), and the names and digits they
 * use. `Intl` writes in the language what they do not cover.
 */
export interface DateFormat {
	readonly language: string;
	readonly day: string | null;
	readonly month: string | null;
	readonly dateTime: string | null;
	readonly monthNames: { readonly names: string[]; readonly genitive: string[]; readonly abbrev: string[] };
	readonly convertNumber: ( number: number ) => string;
}

// Quoted text or a code, after the `xn` that keeps its digits plain. The rest stands for itself.
const FORMAT_PARTS = /"([^"]*)"|(xn)?(x?[A-Za-z]|\\)/g;

/**
 * As MediaWiki's Language::sprintfDate(), but a year before 1000 has leading zeros only beside a two-digit month.
 * `date` holds the year and as many parts after it as the format needs. Null without a format, or for one with a code
 * this does not know, such as a weekday or another calendar's year.
 */
export function sprintfDate( formatString: string | null, date: number[], { monthNames, convertNumber }: DateFormat ): string | null {
	const [ year, month, day, hour, minute, second ] = date;
	const codes = Array.from( ( formatString ?? '' ).matchAll( FORMAT_PARTS ), ( part ) => part[ 3 ] );
	const texts: Record<string, string> = {
		Y: codes.includes( 'm' ) ? String( year ).padStart( 4, '0' ) : String( year ),
		F: monthNames.names[ month - 1 ],
		xg: monthNames.genitive[ month - 1 ],
		M: monthNames.abbrev[ month - 1 ],
		m: twoDigits( month ),
		n: String( month ),
		d: twoDigits( day ),
		j: String( day ),
		H: twoDigits( hour ),
		G: String( hour ),
		i: twoDigits( minute ),
		s: twoDigits( second ),
	};

	if ( !formatString || codes.some( ( code ) => code && !texts[ code ] ) ) {
		return null;
	}

	return formatString.replace( FORMAT_PARTS, ( _part, quoted, plain, code ) =>
		quoted ?? texts[ code ].replace( /\d/g, ( digit ) => plain ? digit : convertNumber( Number( digit ) ) ) );
}

function twoDigits( number: number ): string {
	return String( number ).padStart( 2, '0' );
}
