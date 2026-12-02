import { mount, DOMWrapper, VueWrapper } from '@vue/test-utils';
import { describe, it, expect, beforeEach } from 'vitest';
import OpenSubjectList from '@/components/SubjectEditor/OpenSubjectList.vue';
import { SubjectId } from '@/domain/SubjectId.ts';
import { newSubject } from '@/TestHelpers.ts';
import { createI18nMock, pressOn, setupMwMock, statusInWords } from '../../VueTestHelpers.ts';
import type { Subject } from '@/domain/Subject.ts';

// SubjectId's format (ADR 14) excludes '0', 'O', 'I' and 'l', hence the runs of '1's.
const PERSON_ID = 's1person1111111';
const BIRTH_ID = 's2birth11111111';
const PLACE_ID = 's3city111111111';

const person = newSubject( { id: PERSON_ID, label: 'Rembrandt', schemaName: 'Person' } );

// Nobody named it, so the server derives its Schema name as the display name (ADR 31).
const birth = newSubject( {
	id: BIRTH_ID,
	label: null,
	displayName: 'Birth event',
	displayNameIsGenerated: true,
	schemaName: 'Birth event',
} );

const place = newSubject( { id: PLACE_ID, label: 'Amsterdam', schemaName: 'Place' } );

// A page's Main Subject without a label of its own, which the server names after the page (ADR 31).
const museum = newSubject( { id: 's4museum1111111', label: null, displayName: 'Rijksmuseum', schemaName: 'Museum' } );

const attendance = newSubject( {
	id: 's5attendance111',
	label: null,
	displayName: 'Attendance',
	displayNameIsGenerated: true,
	schemaName: 'Attendance',
	hostSubject: {
		id: 's4museum1111111',
		schemaName: 'Museum',
		displayName: 'Rijksmuseum',
		displayNameIsGenerated: false,
		hostSubject: null,
	},
} );

function mountList( overrides: {
	subjects?: Subject[];
	activeId?: string;
	unsavedIds?: string[];
	blockingIds?: string[];
	attachTo?: Element;
} = {} ): VueWrapper {
	return mount( OpenSubjectList, {
		props: {
			subjects: overrides.subjects ?? [ person, birth, place ],
			activeId: overrides.activeId ?? PERSON_ID,
			unsavedIds: overrides.unsavedIds ?? [],
			blockingIds: overrides.blockingIds ?? [],
		},
		attachTo: overrides.attachTo,
		global: {
			mocks: { $i18n: createI18nMock() },
		},
	} );
}

function options( wrapper: VueWrapper ): DOMWrapper<Element>[] {
	return wrapper.findAll( '[role="option"]' );
}

function names( wrapper: VueWrapper ): string[] {
	return options( wrapper ).map( ( option ) => option.get( '.ext-neowiki-open-subject-list__name' ).text() );
}

function schemaNames( wrapper: VueWrapper ): string[] {
	return options( wrapper ).map( ( option ) => option.find( '.ext-neowiki-schema-name__text' ).text() );
}

function selectedIds( wrapper: VueWrapper ): string[] {
	return idsEmitted( wrapper, 'select' );
}

function openedIds( wrapper: VueWrapper ): string[] {
	return idsEmitted( wrapper, 'open' );
}

function idsEmitted( wrapper: VueWrapper, name: string ): string[] {
	return wrapper.emitted( name )?.map(
		( event ) => ( event[ 0 ] as SubjectId ).text,
	) ?? [];
}

describe( 'OpenSubjectList', () => {
	beforeEach( () => {
		setupMwMock();
	} );

	it( 'lists every subject it is given, in that order, under its name', () => {
		expect( names( mountList( { subjects: [ person, place ] } ) ) )
			.toStrictEqual( [ 'Rembrandt', 'Amsterdam' ] );
	} );

	it( 'says a subject nobody named has no label, rather than naming it by its id', () => {
		expect( names( mountList( { subjects: [ birth ] } ) ) ).toStrictEqual( [ 'neowiki-subject-no-label' ] );
	} );

	it( 'names a subject without a label after the page it is shown under', () => {
		expect( names( mountList( { subjects: [ museum ] } ) ) ).toStrictEqual( [ 'Rijksmuseum' ] );
	} );

	it( 'names a dependent subject after its host subject', () => {
		expect( names( mountList( { subjects: [ attendance ] } ) ) ).toStrictEqual( [ 'Attendance of Rijksmuseum' ] );
	} );

	it( 'shows the schema of a subject by its label in the reader\'s language', () => {
		const location = newSubject( { id: PLACE_ID, label: 'Amsterdam', schemaName: 'Place', schemaLabels: { en: 'Location' } } );

		expect( schemaNames( mountList( { subjects: [ person, location ] } ) ) ).toStrictEqual( [ 'Person', 'Location' ] );
	} );

	it( 'shows the schema of each subject, named or not', () => {
		expect( schemaNames( mountList() ) ).toStrictEqual( [ 'Person', 'Birth event', 'Place' ] );
	} );

	it( 'selects the active subject and nothing else', () => {
		const wrapper = mountList( { activeId: BIRTH_ID } );

		expect( options( wrapper ).map( ( option ) => option.attributes( 'aria-selected' ) ) )
			.toStrictEqual( [ 'false', 'true', 'false' ] );
	} );

	it( 'holds the tab stop on the active subject', () => {
		const wrapper = mountList( { activeId: BIRTH_ID } );

		expect( options( wrapper ).map( ( option ) => option.attributes( 'tabindex' ) ) )
			.toStrictEqual( [ '-1', '0', '-1' ] );
	} );

	it( 'opens the subject that was clicked', async () => {
		const wrapper = mountList();

		await options( wrapper )[ 2 ].trigger( 'click' );

		expect( openedIds( wrapper ) ).toStrictEqual( [ PLACE_ID ] );
	} );

	it( 'opens the active subject on Space, as on Enter', async () => {
		const wrapper = mountList( { activeId: BIRTH_ID } );

		await pressOn( options( wrapper )[ 1 ], ' ' );

		expect( openedIds( wrapper ) ).toStrictEqual( [ BIRTH_ID ] );
	} );

	it( 'opens the active subject once Enter on its row is released', async () => {
		const wrapper = mountList( { activeId: BIRTH_ID } );

		await pressOn( options( wrapper )[ 1 ], 'Enter' );

		expect( openedIds( wrapper ) ).toStrictEqual( [ BIRTH_ID ] );
	} );

	// Three rows, so an implementation that printed them in any fixed order other than the one it
	// was given would still be caught.
	it( 'says which subject each row stands for, in the order it was given them', () => {
		const wrapper = mountList( { subjects: [ place, person, birth ] } );

		expect( options( wrapper ).map( ( option ) => option.attributes( 'data-mw-neowiki-subject-id' ) ) )
			.toStrictEqual( [ PLACE_ID, PERSON_ID, BIRTH_ID ] );
	} );

	it( 'marks the subjects with unsaved changes and no others', () => {
		const wrapper = mountList( { unsavedIds: [ BIRTH_ID ] } );

		expect( options( wrapper ).map( statusInWords ) ).toStrictEqual( [ null, 'neowiki-subject-editor-unsaved', null ] );
	} );

	it( 'marks the subjects whose errors block saving, which outweighs their unsaved changes', () => {
		const wrapper = mountList( { unsavedIds: [ PERSON_ID, BIRTH_ID, PLACE_ID ], blockingIds: [ BIRTH_ID ] } );

		expect( options( wrapper ).map( statusInWords ) ).toStrictEqual(
			[ 'neowiki-subject-editor-unsaved', 'neowiki-subject-editor-save-blocked', 'neowiki-subject-editor-unsaved' ],
		);
	} );

	it( 'moves down the list with the down arrow', async () => {
		const wrapper = mountList( { activeId: BIRTH_ID } );

		await options( wrapper )[ 1 ].trigger( 'keydown', { key: 'ArrowDown' } );

		expect( selectedIds( wrapper ) ).toStrictEqual( [ PLACE_ID ] );
	} );

	it( 'moves up the list with the up arrow', async () => {
		const wrapper = mountList( { activeId: BIRTH_ID } );

		await options( wrapper )[ 1 ].trigger( 'keydown', { key: 'ArrowUp' } );

		expect( selectedIds( wrapper ) ).toStrictEqual( [ PERSON_ID ] );
	} );

	it( 'moves to the next subject whose name starts with a typed letter', async () => {
		const wrapper = mountList( { activeId: PERSON_ID } );

		await options( wrapper )[ 0 ].trigger( 'keydown', { key: 'a' } );

		expect( selectedIds( wrapper ) ).toStrictEqual( [ PLACE_ID ] );
	} );

	it( 'stops at the top of the list rather than wrapping round', async () => {
		const wrapper = mountList( { activeId: PERSON_ID } );

		await options( wrapper )[ 0 ].trigger( 'keydown', { key: 'ArrowUp' } );

		expect( selectedIds( wrapper ) ).toStrictEqual( [] );
	} );

	it( 'stops at the bottom of the list rather than wrapping round', async () => {
		const wrapper = mountList( { activeId: PLACE_ID } );

		await options( wrapper )[ 2 ].trigger( 'keydown', { key: 'ArrowDown' } );

		expect( selectedIds( wrapper ) ).toStrictEqual( [] );
	} );

	// The selection is the tab stop, so a move that left the focus behind would send the next
	// Shift+Tab back to the row the reader arrived from.
	it( 'takes the focus to the row it moves to', async () => {
		const wrapper = mountList( { activeId: PERSON_ID, attachTo: document.body } );

		await options( wrapper )[ 0 ].trigger( 'keydown', { key: 'ArrowDown' } );

		expect( document.activeElement ).toBe( options( wrapper )[ 1 ].element );
		wrapper.unmount();
	} );

	// Otherwise the arrow that moves the selection scrolls the dialog around it as well.
	it( 'keeps the arrow keys from scrolling what is around it', async () => {
		const wrapper = mountList( { activeId: PERSON_ID } );
		const event = new KeyboardEvent( 'keydown', { key: 'ArrowDown', cancelable: true, bubbles: true } );

		options( wrapper )[ 0 ].element.dispatchEvent( event );

		expect( event.defaultPrevented ).toBe( true );
	} );

	it( 'leaves keys it does not act on to the dialog around it', async () => {
		const wrapper = mountList();

		await options( wrapper )[ 0 ].trigger( 'keydown', { key: 'Escape' } );

		expect( selectedIds( wrapper ) ).toStrictEqual( [] );
	} );

	it( 'names itself for assistive technology', () => {
		const wrapper = mountList();

		expect( wrapper.get( '[role="listbox"]' ).attributes( 'aria-label' ) )
			.toBe( 'neowiki-subject-editor-open-subjects' );
	} );
} );
