import { beforeEach, describe, expect, it } from 'vitest';
import { setupMwMock } from '../VueTestHelpers.ts';
import {
	schemaViolationProblem,
	severityOfChoice,
	violationProblem,
	violationPropertyName,
	violationsEmptyMessage,
	violationsFailureMessage,
} from '@/presentation/violationTable.ts';
import type { ListedViolation } from '@/application/ViolationLookup.ts';
import { SubjectSummarySearchTimeoutError } from '@/application/SubjectSummarySearchTimeoutError.ts';
import { ViolationListDeniedError } from '@/application/ViolationListDeniedError.ts';

function violation( overrides: Partial<ListedViolation> = {} ): ListedViolation {
	return {
		subject: {
			id: 's1aada111111111', displayName: 'Ada Lovelace', displayNameIsGenerated: false, hostSubject: null,
			schema: 'Person', pageId: 7, pageTitle: 'Ada Lovelace', lastEdited: '2026-10-01T14:02:00Z',
		},
		propertyName: 'Employer',
		code: 'relation-target-not-found',
		args: [ 's1acme111111111' ],
		severity: 'warning',
		...overrides,
	};
}

describe( 'violationTable', () => {

	beforeEach( () => {
		setupMwMock( {
			functions: [ 'config', 'msg', 'message', 'language' ],
			config: { wgUserLanguage: 'en', wgContentLanguage: 'en' },
		} );
	} );

	it( 'says what is wrong in the Subject editor\'s words, with the Violation\'s arguments', () => {
		expect( violationProblem( violation() ) ).toBe( 'neowiki-field-relation-target-not-founds1acme111111111' );
	} );

	it( 'says what the server left out of a Schema and why', () => {
		expect( schemaViolationProblem( {
			schema: 'Company', propertyName: 'Founded', code: 'unreadable-property-field',
			args: [ 'minimum', 'must be a number, not "early"' ],
		} ) ).toBe( 'neowiki-schema-violation-unreadable-property-fieldminimummust be a number, not "early"' );
	} );

	it( 'calls the property by its label in the reader\'s language', () => {
		expect( violationPropertyName( violation( { propertyLabels: { en: 'Employed by' } } ) ) ).toBe( 'Employed by' );
	} );

	it( 'calls a property without a label by its name', () => {
		expect( violationPropertyName( violation() ) ).toBe( 'Employer' );
	} );

	it( 'names no property for a Violation of the Subject as a whole', () => {
		expect( violationPropertyName( violation( { propertyName: null } ) ) ).toBe( '' );
	} );

	it( 'reads a severity off its menu item, and both off the other', () => {
		expect( [ severityOfChoice( 'error' ), severityOfChoice( 'warning' ), severityOfChoice( '' ) ] )
			.toEqual( [ 'error', 'warning', null ] );
	} );

	it( 'says no Violations were found for a search', () => {
		expect( violationsEmptyMessage( 'ada' ) ).toBe( 'neowiki-violations-no-matchada' );
	} );

	it( 'says no Violations were found', () => {
		expect( violationsEmptyMessage( '' ) ).toBe( 'neowiki-violations-empty' );
	} );

	it( 'suggests choosing a Schema when a search over every Schema took too long', () => {
		expect( violationsFailureMessage( new SubjectSummarySearchTimeoutError(), null ) ).toBe( 'neowiki-subjects-search-timeout' );
	} );

	it( 'suggests nothing when a search of one Schema took too long', () => {
		expect( violationsFailureMessage( new SubjectSummarySearchTimeoutError(), 'Person' ) )
			.toBe( 'neowiki-subjects-search-timeout-schema' );
	} );

	it( 'says when the reader may not list the Violations', () => {
		expect( violationsFailureMessage( new ViolationListDeniedError(), null ) ).toBe( 'neowiki-violations-denied' );
	} );

	it( 'says the Violations could not be loaded on any other failure', () => {
		expect( violationsFailureMessage( new Error( 'down' ), null ) ).toBe( 'neowiki-violations-load-error' );
	} );

} );
