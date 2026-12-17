import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSubjectEditor } from '@/composables/useSubjectEditor';
import { newSchema, newSubject } from '@/TestHelpers.ts';
import { SubjectId } from '@/domain/SubjectId.ts';
import type { Subject } from '@/domain/Subject.ts';
import { Schema } from '@/domain/Schema.ts';
import { deferred, holdAnotherEditorOpening, setupMwMock } from '../VueTestHelpers.ts';
import { editorOpening } from '@/presentation/EditorOpening.ts';

const SUBJECT_ID = new SubjectId( 's1aaaaaaaaaaaa1' );
const OTHER_SUBJECT_ID = new SubjectId( 's1bbbbbbbbbbbb1' );

const SCHEMAS: Record<string, Schema> = {
	Company: newSchema( { title: 'Company' } ),
	Person: newSchema( { title: 'Person' } ),
};

const storedSubject = newSubject( { id: SUBJECT_ID, schemaName: 'Company' } );

const getSubjectForEditing = vi.fn();
const getSchema = vi.fn();

function newOpener(): ReturnType<typeof useSubjectEditor> {
	return useSubjectEditor( { getSubjectForEditing }, { getSchema } );
}

describe( 'useSubjectEditor', () => {

	beforeEach( () => {
		setupMwMock();
		getSubjectForEditing.mockReset().mockResolvedValue( storedSubject );
		getSchema.mockReset().mockImplementation( ( name: string ) =>
			SCHEMAS[ name ] === undefined ?
				Promise.reject( new Error( `Unknown schema: ${ name }` ) ) :
				Promise.resolve( SCHEMAS[ name ] ) );
	} );

	it( 'starts closed with nothing to edit', () => {
		const { editingSubject, editingSchema, editorOpen } = newOpener();

		expect( editingSubject.value ).toBeNull();
		expect( editingSchema.value ).toBeNull();
		expect( editorOpen.value ).toBe( false );
	} );

	it( 'opens on the Subject the repository answers with for the id it was given', async () => {
		const { editingSubject, editorOpen, openEditor } = newOpener();

		await openEditor( SUBJECT_ID );

		expect( getSubjectForEditing ).toHaveBeenCalledWith( SUBJECT_ID );
		expect( editingSubject.value ).toBe( storedSubject );
		expect( editorOpen.value ).toBe( true );
	} );

	// The fetched Subject names a different Schema from every other fixture here, so an
	// implementation reading the name off anything but this Subject asks for the wrong one.
	it( 'opens on the Schema the freshly fetched Subject names', async () => {
		getSubjectForEditing.mockResolvedValue( newSubject( { id: SUBJECT_ID, schemaName: 'Person' } ) );
		const { editingSchema, openEditor } = newOpener();

		await openEditor( SUBJECT_ID );

		expect( getSchema ).toHaveBeenCalledWith( 'Person' );
		expect( editingSchema.value ).toBe( SCHEMAS.Person );
	} );

	it( 'asks for no Schema when the Subject could not be read', async () => {
		getSubjectForEditing.mockRejectedValue( new Error( 'network down' ) );
		const { openEditor } = newOpener();

		await openEditor( SUBJECT_ID );

		expect( getSchema ).not.toHaveBeenCalled();
	} );

	it( 'stays closed and reports the failure when the Subject could not be read', async () => {
		getSubjectForEditing.mockRejectedValue( new Error( 'network down' ) );
		const { editingSubject, editorOpen, openEditor } = newOpener();

		await expect( openEditor( SUBJECT_ID ) ).resolves.toBeUndefined();

		expect( editorOpen.value ).toBe( false );
		expect( editingSubject.value ).toBeNull();
		expect( mw.notify ).toHaveBeenCalledWith( 'network down', { type: 'error' } );
	} );

	// Both or neither: a Subject held back until its Schema lands cannot be rendered by the
	// Schema of whatever the editor last opened.
	it( 'holds back the Subject too when its Schema could not be read', async () => {
		getSubjectForEditing.mockResolvedValue( newSubject( { id: SUBJECT_ID, schemaName: 'Deleted' } ) );
		const { editingSubject, editingSchema, editorOpen, openEditor } = newOpener();

		await expect( openEditor( SUBJECT_ID ) ).resolves.toBeUndefined();

		expect( editorOpen.value ).toBe( false );
		expect( editingSubject.value ).toBeNull();
		expect( editingSchema.value ).toBeNull();
		expect( mw.notify ).toHaveBeenCalledWith( 'Unknown schema: Deleted', { type: 'error' } );
	} );

	it( 'leaves what it last opened alone when a later open fails', async () => {
		const opener = newOpener();
		await opener.openEditor( SUBJECT_ID );
		opener.editorOpen.value = false;

		getSubjectForEditing.mockRejectedValue( new Error( 'network down' ) );
		await opener.openEditor( SUBJECT_ID );

		expect( opener.editingSubject.value ).toBe( storedSubject );
		expect( opener.editingSchema.value ).toBe( SCHEMAS.Company );
		expect( opener.editorOpen.value ).toBe( false );
	} );

	it( 'opens no other Subject while the editor is open', async () => {
		const opener = newOpener();
		await opener.openEditor( SUBJECT_ID );

		getSubjectForEditing.mockResolvedValue( newSubject( { id: OTHER_SUBJECT_ID, schemaName: 'Person' } ) );
		await opener.openEditor( OTHER_SUBJECT_ID );

		expect( opener.editingSubject.value ).toBe( storedSubject );
	} );

	it( 'is opening an editor until it has read what the editor shows', async () => {
		const read = deferred<Subject>();
		getSubjectForEditing.mockReturnValue( read.promise );
		const opened = newOpener().openEditor( SUBJECT_ID );
		const whileReading = editorOpening.inProgress.value;

		read.resolve( storedSubject );
		await opened;

		expect( whileReading ).toBe( true );
		expect( editorOpening.inProgress.value ).toBe( false );
	} );

	// Another editor's open, as anywhere on the page.
	it( 'opens nothing while another editor is opening', async () => {
		holdAnotherEditorOpening();
		const { editorOpen, openEditor } = newOpener();

		await openEditor( SUBJECT_ID );

		expect( editorOpen.value ).toBe( false );
	} );

	// A failed load is final for the page, so this test gets an EditorOpening of its own.
	it( 'tells the viewer to reload the page on an open after its editor\'s code failed to load', async () => {
		vi.resetModules();
		const { useSubjectEditor: freshOpener } = await import( '@/composables/useSubjectEditor' );
		const { editorOpening: freshOpening } = await import( '@/presentation/EditorOpening.ts' );
		const opener = freshOpener( { getSubjectForEditing }, { getSchema } );
		await opener.openEditor( SUBJECT_ID );
		await freshOpening.codeLoader( () => Promise.reject( new Error( 'Failed dependency: ext.neowiki' ) ) )()
			.catch( () => undefined );
		vi.mocked( mw.notify ).mockClear();

		await opener.openEditor( SUBJECT_ID );

		expect( mw.notify ).toHaveBeenCalledWith( 'neowiki-editor-load-error', expect.objectContaining( { type: 'error' } ) );
	} );

	it( 'keeps the Subject asked for first when a second open starts before the first has landed', async () => {
		const first = deferred<Subject>();
		getSubjectForEditing
			.mockReturnValueOnce( first.promise )
			.mockResolvedValueOnce( newSubject( { id: OTHER_SUBJECT_ID, schemaName: 'Person' } ) );
		const opener = newOpener();
		const opened = opener.openEditor( SUBJECT_ID );

		await opener.openEditor( OTHER_SUBJECT_ID );
		first.resolve( storedSubject );
		await opened;

		expect( opener.editingSubject.value ).toBe( storedSubject );
	} );

	it( 'gives each caller its own editor state', async () => {
		const first = newOpener();
		const second = newOpener();

		await first.openEditor( SUBJECT_ID );

		expect( second.editingSubject.value ).toBeNull();
		expect( second.editorOpen.value ).toBe( false );
	} );

} );
