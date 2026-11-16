/**
 * The reader may not list the Violations of Subjects: that takes the right to run queries, as the rows come from checks
 * that read every page.
 */
export class ViolationListDeniedError extends Error {

	public constructor() {
		super( 'Listing Violations was denied' );
		// Restores the prototype chain, so instanceof holds however this is compiled down.
		Object.setPrototypeOf( this, ViolationListDeniedError.prototype );
		this.name = 'ViolationListDeniedError';
	}

}
