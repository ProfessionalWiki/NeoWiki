export interface SparqlTerm {
	type: string;
	value: string;
}

/**
 * The W3C SPARQL results JSON a SELECT query gives: the selected variables, and one binding per row,
 * which leaves out a variable the row leaves unbound.
 */
export interface SparqlResults {
	head: { vars: string[] };
	results: { bindings: Record<string, SparqlTerm>[] };
}

export interface SparqlQueryRunner {

	/**
	 * Rejects when the query cannot run, with the reason the wiki or the store gives as the message.
	 */
	run( query: string ): Promise<SparqlResults>;

}
