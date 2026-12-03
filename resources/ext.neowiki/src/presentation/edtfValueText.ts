import { type Value, ValueType } from '@/domain/Value';
import type { EdtfReadings } from '@/presentation/EdtfReadings';
import { isText, joined } from '@/presentation/valueText';

/**
 * An EDTF date value as one line of plain text: each part as its reading in words, or as written until its reading
 * arrives and where it has none. Null for a value without a part that holds text.
 */
export function edtfValueText( readings: EdtfReadings, value: Value ): string | null {
	if ( value.type !== ValueType.String ) {
		return null;
	}

	return joined( value.parts.filter( isText ).map( ( part ) => readings.readingOf( part ) ?? part ) );
}
