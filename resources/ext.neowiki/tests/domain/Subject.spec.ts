import { describe, expect, it } from 'vitest';
import { newSubject } from '@/TestHelpers';
import type { Subject } from '@/domain/Subject';
import { SubjectId } from '@/domain/SubjectId';
import { StatementList } from '@/domain/StatementList';
import { Statement } from '@/domain/Statement';
import { PropertyName } from '@/domain/PropertyDefinition';
import { newStringValue } from '@/domain/Value';
import { TextType } from '@/domain/propertyTypes/Text';

describe( 'Subject.edit', () => {

	const stored = new StatementList( [
		new Statement( new PropertyName( 'Motto' ), TextType.typeName, newStringValue( 'Make things' ) ),
	] );
	const edited = new StatementList( [
		new Statement( new PropertyName( 'Motto' ), TextType.typeName, newStringValue( 'Make more things' ) ),
	] );

	function readSubject(): Subject {
		return newSubject( { id: 's11111111111111', label: 'Acme', statements: stored, revisionId: 42 } );
	}

	it( 'bases the edit on the Subject as read', () => {
		expect( readSubject().edit() ).toEqual( {
			id: new SubjectId( 's11111111111111' ),
			baseRevisionId: 42,
			label: 'Acme',
			statements: stored,
		} );
	} );

	it( 'takes the label and statements given', () => {
		const edit = readSubject().edit( { label: 'Acme Corporation', statements: edited } );

		expect( [ edit.label, edit.statements ] ).toEqual( [ 'Acme Corporation', edited ] );
	} );

	it( 'keeps the statements when only the label is given', () => {
		expect( readSubject().edit( { label: 'Acme Corporation' } ).statements ).toBe( stored );
	} );

	it( 'keeps the label when only the statements are given', () => {
		expect( readSubject().edit( { statements: edited } ).label ).toBe( 'Acme' );
	} );

	it( 'removes the label given as null', () => {
		expect( readSubject().edit( { label: null } ).label ).toBeNull();
	} );

} );
