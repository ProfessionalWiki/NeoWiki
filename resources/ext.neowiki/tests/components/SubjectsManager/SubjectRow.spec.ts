import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, shallowMount, VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { CdxMenuButton } from '@wikimedia/codex';
import SubjectRow from '@/components/SubjectsManager/SubjectRow.vue';
import SchemaNameDisplay from '@/components/common/SchemaNameDisplay.vue';
import ReorderHandle from '@/components/common/ReorderHandle.vue';
import { createI18nMock, setupMwMock } from '../../VueTestHelpers.ts';
import { NeoWikiTestServices } from '../../NeoWikiTestServices.ts';
import { Service } from '@/NeoWikiServices.ts';
import { PageIdentifiers } from '@/domain/PageIdentifiers.ts';
import { PropertyDefinitionList } from '@/domain/PropertyDefinitionList.ts';
import { StatementList } from '@/domain/StatementList.ts';
import { Statement } from '@/domain/Statement.ts';
import { PropertyName } from '@/domain/PropertyDefinition.ts';
import { newRelation, newStringValue, RelationValue } from '@/domain/Value.ts';
import { newRelationProperty, RelationType } from '@/domain/propertyTypes/Relation.ts';
import { newTextProperty, TextType } from '@/domain/propertyTypes/Text.ts';
import { useSchemaStore } from '@/stores/SchemaStore.ts';
import { useSubjectStore } from '@/stores/SubjectStore.ts';
import { newSchema, newSubject } from '@/TestHelpers.ts';
import type { Schema } from '@/domain/Schema.ts';
import type { Subject } from '@/domain/Subject.ts';

const SUBJECT_ID = 's1aaaaaaaaaaaa1';
const IRI_BASE = 'https://data.example.org/entity/';
const IRI = IRI_BASE + SUBJECT_ID;

const subject = newSubject( { id: SUBJECT_ID, label: 'ACME Inc', schemaName: 'Company' } );

let writeText: ReturnType<typeof vi.fn>;

function stubMw( config: Record<string, unknown> = {} ): void {
	setupMwMock( {
		functions: [ 'config', 'msg', 'message', 'notify', 'util', 'language' ],
		config: { wgNeoWikiSubjectIriBase: IRI_BASE, ...config },
	} );
}

function mountRow( props: Record<string, unknown> = {} ): VueWrapper {
	stubMw();

	return shallowMount( SubjectRow, {
		props: { subject, expanded: true, ...props },
		global: {
			mocks: { $i18n: createI18nMock() },
			stubs: { CdxIcon: true },
		},
	} );
}

describe( 'SubjectRow', () => {

	beforeEach( () => {
		setActivePinia( createPinia() );
		writeText = vi.fn().mockResolvedValue( undefined );
		Object.defineProperty( navigator, 'clipboard', { value: { writeText }, configurable: true } );
	} );

	afterEach( () => {
		vi.restoreAllMocks();
	} );

	describe( 'the identifiers in the expanded footer', () => {

		it( 'copies the Subject id and says what it copied', async () => {
			const wrapper = mountRow();

			await wrapper.find( '.ext-neowiki-subject-row__id-button' ).trigger( 'click' );

			expect( writeText ).toHaveBeenCalledWith( SUBJECT_ID );
			expect( mw.notify ).toHaveBeenCalledWith(
				'neowiki-managesubjects-id-copied' + SUBJECT_ID,
				{ type: 'success' },
			);
		} );

		it( 'shows the Subject id on a control named for copying it', () => {
			const button = mountRow().get( '.ext-neowiki-subject-row__id-button' );

			expect( button.text() ).toBe( SUBJECT_ID );
			expect( button.attributes( 'aria-label' ) ).toBe( 'neowiki-managesubjects-id-copy' + SUBJECT_ID );
			expect( button.attributes( 'title' ) ).toBe( 'neowiki-managesubjects-id-copy' + SUBJECT_ID );
		} );

		it( 'copies the concept URI, not the bare id', async () => {
			const wrapper = mountRow();

			await wrapper.find( '.ext-neowiki-subject-row__iri-button' ).trigger( 'click' );

			expect( writeText ).toHaveBeenCalledWith( IRI );
			expect( mw.notify ).toHaveBeenCalledWith(
				'neowiki-managesubjects-iri-copied' + IRI,
				{ type: 'success' },
			);
		} );

		// A Subject's page is worth naming only where the reader is not already on it, so the surface
		// decides rather than the row reading it off the Subject.
		it( 'links the page a surface names', () => {
			const wrapper = mountRow( { page: new PageIdentifiers( 7, 'ACME Inc' ) } );

			const link = wrapper.find( '.ext-neowiki-subject-row__page-value a' );
			expect( link.text() ).toBe( 'ACME Inc' );
			expect( link.attributes( 'href' ) ).toBe( '/wiki/ACME Inc' );
		} );

		it( 'names no page where the surface names none', () => {
			expect( mountRow().find( '.ext-neowiki-subject-row__page' ).exists() ).toBe( false );
		} );

		// A Subject of another Source is named under that Source's own base, which this wiki does not
		// hold, so the row shows an id and a page rather than an empty entry.
		it( 'shows no concept URI for a Subject of another Source', () => {
			const wrapper = mountRow( { subject: newSubject( { id: 'otherwiki:abc-123' } ) } );

			expect( wrapper.find( '.ext-neowiki-subject-row__iri' ).exists() ).toBe( false );
			expect( wrapper.find( '.ext-neowiki-subject-row__id' ).exists() ).toBe( true );
		} );

		// A clipboard write is refused outright in some browsers and permission setups.
		it.each( [
			[ 'id', 'neowiki-managesubjects-id-copy-error' ],
			[ 'iri', 'neowiki-managesubjects-iri-copy-error' ],
		] )( 'reports a refused %s copy instead of claiming success', async ( which, message ) => {
			vi.spyOn( console, 'error' ).mockImplementation( () => undefined );
			writeText.mockRejectedValue( new Error( 'clipboard denied' ) );

			const wrapper = mountRow();
			await wrapper.find( `.ext-neowiki-subject-row__${ which }-button` ).trigger( 'click' );
			await Promise.resolve();

			expect( mw.notify ).toHaveBeenCalledWith( message, { type: 'error' } );
		} );

	} );

	it( 'badges the Subject\'s Schema with its label in the reader\'s language', () => {
		const wrapper = mountRow( { subject: newSubject( { id: SUBJECT_ID, label: 'ACME Inc', schemaName: 'Company', schemaLabels: { en: 'Firm' } } ) } );

		expect( wrapper.findComponent( SchemaNameDisplay ).props( 'displayName' ) ).toBe( 'Firm' );
	} );

	// The row's only computation: a property the Subject leaves unset is not one of its statements.
	it( 'counts only the statements that hold a value', () => {
		const wrapper = mountRow( { subject: newSubject( {
			id: SUBJECT_ID,
			statements: new StatementList( [
				new Statement( new PropertyName( 'Founded' ), TextType.typeName, newStringValue( '2005' ) ),
				new Statement( new PropertyName( 'Slogan' ), TextType.typeName, undefined ),
			] ),
		} ) } );

		expect( wrapper.find( '.ext-neowiki-subject-row__count' ).text() )
			.toBe( 'neowiki-managesubjects-statement-count1' );
	} );

	describe( 'the Main Subject indicator', () => {

		it( 'is a demote control for a user who may edit', async () => {
			const wrapper = mountRow( { mainSubjectControl: 'demote', canEdit: true } );

			const indicator = wrapper.find( '[aria-label="neowiki-managesubjects-row-demote"]' );
			expect( indicator.exists() ).toBe( true );

			await indicator.trigger( 'click' );
			expect( wrapper.emitted( 'demote' ) ).toHaveLength( 1 );
		} );

		// Nothing to press: the pin only says which Subject the page is about.
		it( 'is a plain marker for a user who may not edit', () => {
			const wrapper = mountRow( { mainSubjectControl: 'demote' } );

			expect( wrapper.find( '[aria-label="neowiki-managesubjects-row-demote"]' ).exists() ).toBe( false );
			expect( wrapper.find( '.ext-neowiki-subject-row__main-indicator' ).exists() ).toBe( true );
		} );

		it( 'is absent where a page\'s Main Subject is not the row\'s business', () => {
			const wrapper = mountRow( { canEdit: true } );

			expect( wrapper.find( '.ext-neowiki-subject-row__main-indicator' ).exists() ).toBe( false );
			expect( wrapper.find( '[aria-label="neowiki-managesubjects-row-promote"]' ).exists() ).toBe( false );
		} );

	} );

	describe( 'the actions on a Controlled Subject', () => {

		async function mountControlledSubjectRow( canEditControlledSubjects: boolean ): Promise<VueWrapper> {
			stubMw();
			useSchemaStore().setSchema( 'Gender', newSchema( { title: 'Gender', subjectsAreControlled: true } ) );

			const wrapper = shallowMount( SubjectRow, {
				props: {
					subject: newSubject( { id: SUBJECT_ID, label: 'Woman', schemaName: 'Gender' } ),
					expanded: true,
					canEdit: true,
					canDelete: true,
					canMove: true,
					mainSubjectControl: 'promote',
				},
				global: {
					mocks: { $i18n: createI18nMock() },
					stubs: { CdxIcon: true },
					provide: {
						[ Service.SubjectPermissionHints ]: { canEditControlledSubjects: async () => canEditControlledSubjects },
					},
				},
			} );
			await flushPromises();

			return wrapper;
		}

		// The row carries each action twice, as a button and as a menu item, and its width decides which shows.
		function offeredIn( wrapper: VueWrapper, action: string ): { buttons: boolean; menu: boolean } {
			return {
				buttons: wrapper.find( `[aria-label="neowiki-managesubjects-row-${ action }"]` ).exists(),
				menu: ( wrapper.findComponent( CdxMenuButton ).props( 'menuItems' ) as { value: string }[] )
					.some( ( item ) => item.value === action ),
			};
		}

		it.each( [ 'edit', 'move', 'delete' ] )( 'offers no %s to a user without the right to edit Controlled Subjects', async ( action ) => {
			expect( offeredIn( await mountControlledSubjectRow( false ), action ) ).toEqual( { buttons: false, menu: false } );
		} );

		it( 'offers editing to a user with the right to edit Controlled Subjects', async () => {
			expect( offeredIn( await mountControlledSubjectRow( true ), 'edit' ) ).toEqual( { buttons: true, menu: true } );
		} );

		it( 'offers making it the Main Subject to a user without the right to edit Controlled Subjects', async () => {
			expect( offeredIn( await mountControlledSubjectRow( false ), 'promote' ) ).toEqual( { buttons: true, menu: true } );
		} );

	} );

	// The page decides what each action does to which Subject, so the row only reports it.
	describe( 'the actions it reports rather than performs', () => {

		const ACTIONS = [ 'copy-link', 'edit', 'promote', 'move', 'delete' ];

		function rowWithEveryAction(): VueWrapper {
			return mountRow( {
				canEdit: true,
				canDelete: true,
				canMove: true,
				mainSubjectControl: 'promote',
			} );
		}

		it.each( ACTIONS )( 'emits %s when its control is used, without toggling the row', async ( action ) => {
			const wrapper = rowWithEveryAction();

			await wrapper.find( `[aria-label="neowiki-managesubjects-row-${ action }"]` ).trigger( 'click' );

			expect( wrapper.emitted( action ) ).toHaveLength( 1 );
			expect( wrapper.emitted( 'toggle' ) ).toBeUndefined();
		} );

		// What loads the editing code as the pointer or focus nears it.
		it( 'marks its edit button as an editing control', () => {
			expect( rowWithEveryAction().find( '[aria-label="neowiki-managesubjects-row-edit"]' ).attributes() )
				.toHaveProperty( 'data-mw-neowiki-editing-control' );
		} );

		it.each( ACTIONS )( 'emits %s when it is chosen from the overflow menu', async ( action ) => {
			const wrapper = rowWithEveryAction();

			wrapper.findComponent( CdxMenuButton ).vm.$emit( 'update:selected', action );
			await wrapper.vm.$nextTick();

			expect( wrapper.emitted( action ) ).toHaveLength( 1 );
			// Cleared, so the same entry can be chosen again straight away.
			expect( wrapper.findComponent( CdxMenuButton ).props( 'selected' ) ).toBeNull();
		} );

		// Both sit inside the header, where a click would otherwise toggle the row.
		it.each( [
			[ 'the drag handle', '[title="neowiki-managesubjects-row-drag-handle"]' ],
			[ 'the Schema badge', '.ext-neowiki-subject-row__schema' ],
		] )( 'leaves the row alone when %s is clicked', async ( _name, selector ) => {
			const wrapper = mountRow( { canEdit: true, showDragHandle: true } );

			await wrapper.find( selector ).trigger( 'click' );

			expect( wrapper.emitted( 'toggle' ) ).toBeUndefined();
		} );

		it( 'shows no schema badge beside a subject labelled after its schema', () => {
			const wrapper = mountRow( { subject: newSubject( { label: 'Company', schemaName: 'Company' } ) } );

			expect( wrapper.find( '.ext-neowiki-subject-row__schema' ).exists() ).toBe( false );
		} );

		it( 'emits toggle rather than letting the disclosure open itself', async () => {
			const wrapper = mountRow();

			const click = new Event( 'click', { bubbles: true, cancelable: true } );
			wrapper.find( '.ext-neowiki-subject-row__header' ).element.dispatchEvent( click );

			expect( wrapper.emitted( 'toggle' ) ).toHaveLength( 1 );
			// The page owns which rows are open; a summary left to itself would disagree with it.
			expect( click.defaultPrevented ).toBe( true );
		} );

	} );

	// The header toggles the row wherever it is clicked except on its links, and the name is one of
	// them where the surface names a page for the Subject.
	describe( 'the way to the Subject\'s own page', () => {

		const NAME_LINK = 'a.ext-neowiki-subject-row__name';
		const URL = '/wiki/Special:Subject/' + SUBJECT_ID;

		afterEach( () => {
			vi.unstubAllGlobals();
		} );

		it( 'is the Subject\'s name, linked to the page the surface named', () => {
			const wrapper = mountRow( { subjectPageUrl: URL } );

			const link = wrapper.find( NAME_LINK );
			expect( link.attributes( 'href' ) ).toBe( URL );
			expect( link.find( '.ext-neowiki-subject-row__label' ).text() ).toBe( 'ACME Inc' );
			// The cue that it leads somewhere, which CSS shows while the name is pointed at.
			expect( link.find( '.ext-neowiki-subject-row__name-arrow' ).exists() ).toBe( true );
		} );

		// Codex selects a menu item chosen with the keyboard but does not follow its url.
		it( 'goes there when chosen from the overflow menu', async () => {
			vi.stubGlobal( 'location', { href: '' } );
			const wrapper = mountRow( { subjectPageUrl: URL } );

			wrapper.findComponent( CdxMenuButton ).vm.$emit( 'update:selected', 'open' );
			await wrapper.vm.$nextTick();

			expect( location.href ).toBe( URL );
		} );

		it( 'leaves the name plain text on a row the reader is already on', () => {
			const wrapper = mountRow();

			expect( wrapper.find( NAME_LINK ).exists() ).toBe( false );
			expect( wrapper.find( '.ext-neowiki-subject-row__label' ).text() ).toBe( 'ACME Inc' );
			expect( wrapper.findComponent( CdxMenuButton ).props( 'menuItems' ).map( ( item ) => item.value ) )
				.not.toContain( 'open' );
		} );

		// Following the name must not also toggle the row it sits in, and must still be followed: the
		// header one line above it cancels the clicks it handles.
		it( 'keeps a click on the name from reaching the header, and follows it', () => {
			const wrapper = mountRow( { subjectPageUrl: URL } );

			const click = new Event( 'click', { bubbles: true, cancelable: true } );
			wrapper.find( NAME_LINK ).element.dispatchEvent( click );

			expect( wrapper.emitted( 'toggle' ) ).toBeUndefined();
			expect( click.defaultPrevented ).toBe( false );
		} );

	} );

	it( 'tells a Dependent Subject apart from the others named after its Host Subject by its first value', () => {
		useSchemaStore().setSchema( 'Attendance', newSchema( {
			title: 'Attendance',
			subjectsAreDependent: true,
			properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Year' } ) ] ),
		} ) );

		const wrapper = mountRow( { subject: newSubject( {
			label: null,
			displayNameIsGenerated: true,
			schemaName: 'Attendance',
			statements: new StatementList( [ new Statement( new PropertyName( 'Year' ), TextType.typeName, newStringValue( '2024' ) ) ] ),
			hostSubject: { id: SUBJECT_ID, schemaName: 'Museum', displayName: 'Rijksmuseum', displayNameIsGenerated: false, hostSubject: null },
		} ) } );

		expect( wrapper.find( '.ext-neowiki-subject-row__label' ).text() ).toBe( 'Attendance of Rijksmuseum (Year: 2024)' );
	} );

	it( 'offers no reorder handle where the page gives the row no place to move to', () => {
		expect( mountRow( { canEdit: true } ).findComponent( ReorderHandle ).exists() ).toBe( false );
	} );

	it( 'shows the handle that only drags where the page asks for it', () => {
		const handle = '[title="neowiki-managesubjects-row-drag-handle"]';

		expect( mountRow( { canEdit: true } ).find( handle ).exists() ).toBe( false );
		expect( mountRow( { canEdit: true, showDragHandle: true } ).find( handle ).exists() ).toBe( true );
	} );

	describe( 'a relation in the expanded row', () => {

		const TARGET_ID = 's1bbbbbbbbbbbb1';
		const RELATION_LINK = '.ext-neowiki-subject-statements__value a';

		// A reader of these rows is browsing Subjects, so a relation leads to its target's own page
		// rather than to the page storing it, which is about another Subject whenever the target is
		// not that page's Main Subject.
		it( 'leads to the target Subject itself on a subject-first wiki', () => {
			const wrapper = mountRowRelatingToTarget( true );

			expect( wrapper.find( RELATION_LINK ).attributes( 'href' ) )
				.toBe( '/wiki/Special:Subject/' + TARGET_ID );
		} );

		// The page-first answer to the same problem: the target's row on the Data tab of the page
		// storing it, rather than that page, which is about another Subject.
		it( 'leads to the target\'s row on its page\'s Data tab on a page-first wiki', () => {
			const wrapper = mountRowRelatingToTarget( false );

			expect( wrapper.find( RELATION_LINK ).attributes( 'href' ) )
				.toBe( '/wiki/Anvil (product)?action=subjects#' + TARGET_ID );
		} );

		// A View leaves it out unless a Layout names its property.
		it( 'shows a Dependent Subject inside the row of its Host Subject', () => {
			const wrapper = mountRowRelatingTo(
				newSubject( {
					id: TARGET_ID,
					label: null,
					displayNameIsGenerated: true,
					schemaName: 'Founding',
					statements: new StatementList( [
						new Statement( new PropertyName( 'Year' ), TextType.typeName, newStringValue( '1849' ) ),
					] ),
					hostSubject: {
						id: SUBJECT_ID,
						schemaName: 'Company',
						displayName: 'ACME Inc',
						displayNameIsGenerated: false,
						hostSubject: null,
					},
				} ),
				newSchema( {
					title: 'Founding',
					properties: new PropertyDefinitionList( [ newTextProperty( { name: 'Year' } ) ] ),
					subjectsAreDependent: true,
				} ),
				false,
			);

			expect( wrapper.find( '.ext-neowiki-dependent-subject-display' ).text() ).toContain( '1849' );
		} );

		function mountRowRelatingToTarget( subjectFirst: boolean ): VueWrapper {
			return mountRowRelatingTo(
				newSubject( {
					id: TARGET_ID,
					label: 'Anvil',
					schemaName: 'Product',
					pageIdentifiers: new PageIdentifiers( 7, 'Anvil (product)' ),
				} ),
				newSchema( { title: 'Product' } ),
				subjectFirst,
			);
		}

		// Mounted rather than shallow-rendered, so the relation is rendered by the value-display
		// components the surfaces really use.
		function mountRowRelatingTo( target: Subject, targetSchema: Schema, subjectFirst: boolean ): VueWrapper {
			stubMw( { wgNeoWikiSubjectFirst: subjectFirst } );
			const pinia = createPinia();
			setActivePinia( pinia );

			useSubjectStore().setSubject( target );
			useSchemaStore().setSchema( targetSchema.getName(), targetSchema );
			useSchemaStore().setSchema( 'Company', newSchema( {
				title: 'Company',
				properties: new PropertyDefinitionList( [ newRelationProperty( { name: 'Makes' } ) ] ),
			} ) );

			return mount( SubjectRow, {
				props: {
					subject: newSubject( {
						id: SUBJECT_ID,
						label: 'ACME Inc',
						schemaName: 'Company',
						statements: new StatementList( [ new Statement(
							new PropertyName( 'Makes' ),
							RelationType.typeName,
							new RelationValue( [ newRelation( undefined, TARGET_ID ) ] ),
						) ] ),
					} ),
					expanded: true,
				},
				global: {
					plugins: [ pinia ],
					provide: NeoWikiTestServices.getServices(),
					mocks: { $i18n: createI18nMock() },
					stubs: { CdxIcon: true, CdxMenuButton: true, DataExportButtons: true },
				},
			} );
		}

	} );

} );
