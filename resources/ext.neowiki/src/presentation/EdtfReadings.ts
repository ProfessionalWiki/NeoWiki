import { shallowReactive } from 'vue';
import type { EdtfHumanizer } from '@/domain/EdtfHumanizer';

/**
 * The readings in words of the EDTF values the page shows, in the user's language. The values read in one tick are
 * humanized together, so a page's Views ask for theirs at once.
 */
export class EdtfReadings {

	private readonly readings = shallowReactive( new Map<string, string | null>() );

	private readonly requested = new Set<string>();

	private pending: string[] = [];

	public constructor(
		private readonly humanizer: EdtfHumanizer,
		private readonly language: string,
	) {
	}

	/**
	 * Null until the value's reading arrives, and for a value without one. Reactive: what reads it updates when the
	 * reading arrives.
	 */
	public readingOf( value: string ): string | null {
		this.request( value );

		return this.readings.get( value ) ?? null;
	}

	private request( value: string ): void {
		if ( this.requested.has( value ) ) {
			return;
		}

		this.requested.add( value );
		this.pending.push( value );

		if ( this.pending.length === 1 ) {
			queueMicrotask( () => this.humanizePending() );
		}
	}

	private async humanizePending(): Promise<void> {
		const values = this.pending;
		this.pending = [];

		try {
			for ( const [ value, reading ] of await this.humanizer.humanize( values, this.language ) ) {
				this.readings.set( value, reading );
			}
		} catch {
			// The values are shown without their readings.
		}
	}

}
