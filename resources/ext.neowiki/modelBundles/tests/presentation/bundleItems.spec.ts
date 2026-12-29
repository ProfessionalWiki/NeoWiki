import { beforeEach, describe, expect, it } from 'vitest';
import { choiceOptions, inListOrder, itemKind, needsDecision, resultLine } from '../../src/presentation/bundleItems';
import type { InstallItem, InstallPlan } from '../../src/application/installPlan';
import type { InstallOutcome, ItemResult } from '../../src/application/installRun';
import { setupMwMock } from '../../../tests/VueTestHelpers';
import { InMemoryDataModel } from '../application/InMemoryDataModel';
import { bundleOf, installed, planOn, subjectEntry, uninstallPlanOn, VOCABULARIES } from '../application/builders';

const ID_1 = 's1demo1aaaaaaa1';
const ID_2 = 's1demo1aaaaaaa2';
const ID_3 = 's1demo1aaaaaaa3';
const FEMALE = subjectEntry( { label: 'female' } );
const MALE = subjectEntry( { label: 'male' } );
const OTHER = subjectEntry( { label: 'other' } );

let wiki: InMemoryDataModel;

function plan( version = VOCABULARIES.version ): Promise<InstallPlan> {
	return planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ], [], { metadata: { ...VOCABULARIES, version } } ) );
}

function outcome( installPlan: InstallPlan, ...results: ItemResult[] ): InstallOutcome {
	return {
		items: results.map( ( result, index ) => ( {
			item: installPlan.items[ index ],
			result,
			reason: result === 'failed' ? 'The page is protected' : null,
		} ) ),
		record: { saved: true },
	};
}

describe( 'resultLine', () => {

	beforeEach( () => {
		setupMwMock( { messages: { 'colon-separator': ': ', 'comma-separator': ', ' } } );
		wiki = new InMemoryDataModel();
	} );

	it( 'says that the bundle was installed, and how many items it wrote', async () => {
		const installPlan = await plan();

		expect( resultLine( installPlan, outcome( installPlan, 'created' ) ) ).toEqual( {
			type: 'success',
			text: 'neowiki-bundle-installedVocabularies: neowiki-bundle-count-created1',
			note: null,
		} );
	} );

	it( 'counts the items created, replaced and removed apart', async () => {
		const installPlan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ], [ ID_3, OTHER ] ] ) );

		expect( resultLine( installPlan, outcome( installPlan, 'removed', 'created', 'replaced' ) ).text ).toBe(
			'neowiki-bundle-installedVocabularies: neowiki-bundle-count-created1, neowiki-bundle-count-replaced1, neowiki-bundle-count-removed1',
		);
	} );

	it( 'says when it wrote nothing', async () => {
		const installPlan = await plan();

		expect( resultLine( installPlan, outcome( installPlan ) ).text ).toBe( 'neowiki-bundle-installedVocabularies: neowiki-bundle-count-nothing' );
	} );

	it( 'says which version the bundle was updated to', async () => {
		wiki.records = [ installed( [ [ ID_1, FEMALE ] ] ) ];
		const installPlan = await plan();

		expect( resultLine( installPlan, outcome( installPlan ) ).text ).toBe( 'neowiki-bundle-updatedVocabularies2: neowiki-bundle-count-nothing' );
	} );

	it( 'says that the bundle was updated when the file gives no version', async () => {
		wiki.records = [ installed( [ [ ID_1, FEMALE ] ] ) ];
		const installPlan = await plan( '' );

		expect( resultLine( installPlan, outcome( installPlan ) ).text ).toBe( 'neowiki-bundle-updated-unversionedVocabularies: neowiki-bundle-count-nothing' );
	} );

	it( 'warns, saying how many items were not written, when a write failed', async () => {
		const installPlan = await plan();

		expect( resultLine( installPlan, outcome( installPlan, 'failed' ) ) ).toEqual( {
			type: 'warning',
			text: 'neowiki-bundle-installedVocabularies: neowiki-bundle-count-nothing',
			note: 'neowiki-bundle-not-written1',
		} );
	} );

	it( 'says instead that the bundle could not be recorded as installed', async () => {
		const installPlan = await plan();

		expect( resultLine( installPlan, { ...outcome( installPlan, 'created' ), record: { saved: false, reason: 'Edit conflict' } } ) ).toEqual( {
			type: 'error',
			text: 'neowiki-bundle-record-failedVocabulariesEdit conflict',
			note: null,
		} );
	} );

	describe( 'of an uninstall', () => {

		async function uninstallPlan(): Promise<InstallPlan> {
			wiki.records = [ installed( [ [ ID_1, FEMALE ] ] ) ];
			wiki.withSubject( ID_1, FEMALE );
			return uninstallPlanOn( wiki );
		}

		it( 'says that the bundle was uninstalled, and how many items it removed', async () => {
			const installPlan = await uninstallPlan();

			expect( resultLine( installPlan, outcome( installPlan, 'removed' ) ).text ).toBe( 'neowiki-bundle-uninstalledVocabularies: neowiki-bundle-count-removed1' );
		} );

		it( 'warns, saying how many items were not removed and stay in the bundle, when a removal failed', async () => {
			const installPlan = await uninstallPlan();

			expect( resultLine( installPlan, outcome( installPlan, 'failed' ) ) ).toMatchObject( { type: 'warning', note: 'neowiki-bundle-not-removed1' } );
		} );

		it( 'says instead that the bundle is still recorded as installed', async () => {
			const installPlan = await uninstallPlan();

			expect( resultLine( installPlan, { ...outcome( installPlan, 'removed' ), record: { saved: false, reason: 'Edit conflict' } } ).text )
				.toBe( 'neowiki-bundle-uninstall-record-failedVocabulariesEdit conflict' );
		} );

	} );

} );

describe( 'needsDecision', () => {

	function itemWith( status: InstallItem[ 'status' ], action: InstallItem[ 'action' ] ): InstallItem {
		return { status, action } as InstallItem;
	}

	it.each( [
		[ 'differs', 'replace' ],
		[ 'changed-both', 'replace' ],
		[ 'declined', 'create' ],
		[ 'deleted-here', 'create' ],
		[ 'removed-upstream', 'remove' ],
		[ 'removed-upstream', null ],
		[ 'conflict', null ],
	] as const )( 'takes %s, to %s, for a decision', ( status, action ) => {
		expect( needsDecision( itemWith( status, action ) ) ).toBe( true );
	} );

	it.each( [
		[ 'new', 'create' ],
		[ 'changed-upstream', 'replace' ],
		[ 'unchanged', null ],
		[ 'changed-here', null ],
		[ 'deleted-here', null ],
	] as const )( 'leaves %s, to %s, to installing', ( status, action ) => {
		expect( needsDecision( itemWith( status, action ) ) ).toBe( false );
	} );

} );

describe( 'choiceOptions', () => {

	beforeEach( () => {
		setupMwMock();
		wiki = new InMemoryDataModel();
	} );

	it( 'offers to keep an item the bundle no longer has as this wiki\'s own, or to remove it', async () => {
		wiki.records = [ installed( [ [ ID_1, FEMALE ] ] ) ];
		wiki.withSubject( ID_1, FEMALE );
		const installPlan = await planOn( wiki, bundleOf( [] ) );

		expect( choiceOptions( installPlan.items[ 0 ], installPlan ).map( ( option ) => [ option.write, option.text ] ) )
			.toEqual( [ [ false, 'neowiki-bundle-choice-own' ], [ true, 'neowiki-bundle-choice-remove' ] ] );
	} );

	it( 'offers to keep an item deleted on this wiki deleted, or to restore it', async () => {
		wiki.records = [ installed( [ [ ID_1, FEMALE ] ] ) ];
		const installPlan = await planOn( wiki, bundleOf( [ [ ID_1, subjectEntry( { label: 'woman' } ) ] ] ) );

		expect( choiceOptions( installPlan.items[ 0 ], installPlan ).map( ( option ) => [ option.write, option.text ] ) )
			.toEqual( [ [ false, 'neowiki-bundle-choice-keep-deleted' ], [ true, 'neowiki-bundle-choice-restore' ] ] );
	} );

	it( 'offers to leave out again an item an earlier install left out, or to install it', async () => {
		wiki.records = [ installed( [], [], { declined: [ { type: 'subject', key: ID_1 } ] } ) ];
		const installPlan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) );

		expect( choiceOptions( installPlan.items[ 0 ], installPlan ).map( ( option ) => [ option.write, option.text ] ) )
			.toEqual( [ [ false, 'neowiki-bundle-choice-leave-out' ], [ true, 'neowiki-bundle-choice-install' ] ] );
	} );

	it( 'names the bundle\'s side by the bundle when it has no version', async () => {
		wiki.withSubject( ID_1, subjectEntry( { label: 'female (edited)' } ) );
		const installPlan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ], [], { metadata: null } ) );

		expect( choiceOptions( installPlan.items[ 0 ], installPlan )[ 1 ].caption ).toBe( 'neowiki-bundle-choice-bundle' );
	} );

} );

describe( 'itemKind', () => {

	beforeEach( () => {
		setupMwMock();
	} );

	it( 'calls a Subject a Subject of its Schema', () => {
		expect( itemKind( { type: 'subject', key: ID_1, name: 'female', schema: 'Gender Types' } ) ).toBe( 'neowiki-bundle-kind-subject-ofGender Types' );
	} );

	it( 'calls a Subject of no known Schema a Subject', () => {
		expect( itemKind( { type: 'subject', key: ID_1, name: 'female', schema: null } ) ).toBe( 'neowiki-bundle-kind-subject' );
	} );

	it( 'gives the type of anything else', () => {
		expect( itemKind( { type: 'layout', key: 'Person card', name: 'Person card', schema: null } ) ).toBe( 'neowiki-bundle-kind-layout' );
	} );

} );

describe( 'inListOrder', () => {

	it( 'lists the items by type, Subjects by Schema, each by name', () => {
		const items = [
			{ type: 'subject', key: ID_1, name: 'male', schema: 'Gender Types' },
			{ type: 'subject', key: ID_2, name: 'Bronze', schema: 'Material' },
			{ type: 'mapping', key: 'EDM', name: 'EDM', schema: null },
			{ type: 'subject', key: ID_3, name: 'female', schema: 'Gender Types' },
			{ type: 'schema', key: 'Material', name: 'Material', schema: null },
			{ type: 'schema', key: 'Gender Types', name: 'Gender Types', schema: null },
		] as const;

		expect( inListOrder( items ).map( ( item ) => item.name ) )
			.toEqual( [ 'Gender Types', 'Material', 'EDM', 'female', 'male', 'Bronze' ] );
	} );

} );
