export interface EdtfHumanizer {

	/**
	 * The reading in words of each value, by value: null for one the library has no reading for.
	 */
	humanize( values: string[], language: string ): Promise<Map<string, string | null>>;

}
