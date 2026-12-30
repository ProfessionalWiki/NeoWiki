import { DOMWrapper, enableAutoUnmount, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import BundlePlans from '../../src/components/BundlePlans.vue';
import { defaultChoice, type InstallPlan } from '../../src/application/installPlan';
import { itemId } from '../../src/application/ModelBundle';
import type { InstallOutcome } from '../../src/application/installRun';
import { accessibleName, createI18nMock, setupMwMock } from '../../../tests/VueTestHelpers.ts';
import { InMemoryDataModel } from '../application/InMemoryDataModel';
import { bundleOf, found, installed, planOn, subjectEntry, uninstallPlanOn } from '../application/builders';
import { newSchema } from '@/TestHelpers';

enableAutoUnmount( afterEach );

const ID_1 = 's1demo1aaaaaaa1';
const ID_2 = 's1demo1aaaaaaa2';
const ID_3 = 's1demo1aaaaaaa3';
const FEMALE = subjectEntry( { label: 'female' } );
const MALE = subjectEntry( { label: 'male' } );
const WOMAN = subjectEntry( { label: 'woman' } );

let wiki: InMemoryDataModel;

function mountPlans(
	plans: InstallPlan[],
	outcomes: InstallOutcome[] | null = null,
	requiredBy: ReadonlyMap<string, string[]> = new Map(),
): VueWrapper {
	return mount( BundlePlans, {
		props: {
			plans,
			outcomes,
			requiredBy,
			modelValue: plans.map( defaultChoice ),
			decided: plans.map( () => new Set<string>() ),
			disabled: false,
		},
		global: { mocks: { $i18n: createI18nMock() }, stubs: { CdxIcon: true } },
	} );
}

/**
 * The items of the first plan in the first value the event was emitted with.
 */
function emittedIds( wrapper: VueWrapper, event: 'update:modelValue' | 'update:decided' ): string[] {
	return [ ...( wrapper.emitted( event )?.[ 0 ][ 0 ] as Set<string>[] )[ 0 ] ];
}

/**
 * The rows of the tables to tick: each item's name and whether it is ticked.
 */
function tickRows( wrapper: VueWrapper | DOMWrapper<Element> ): [ string, boolean ][] {
	return wrapper.findAll( '.ext-neowiki-item-list tbody tr' ).map( ( row ) => [
		row.find( '.ext-neowiki-item-list__name' ).text(),
		row.find<HTMLInputElement>( 'input[type="checkbox"]' ).element.checked,
	] );
}

function stateOf( wrapper: VueWrapper, name: string ): string {
	const row = wrapper.findAll( '.ext-neowiki-item-list tbody tr' ).find( ( candidate ) => candidate.find( '.ext-neowiki-item-list__name' ).text() === name );

	expect( row, `row ${ name }` ).toBeDefined();
	return row!.find( '.ext-neowiki-item-list__state' ).text();
}

/**
 * The rows of the table of what stays: each item's name and why it stays.
 */
function stayRows( wrapper: VueWrapper ): [ string, string ][] {
	return wrapper.findAll( '.ext-neowiki-staying-items tbody tr' ).map( ( row ) => [
		row.find( '.ext-neowiki-staying-items__name' ).text(),
		row.find( '.ext-neowiki-staying-items__why' ).text(),
	] );
}

/**
 * The text of the lines of the open changes dialog that changed this way.
 */
function diffLines( change: 'removed' | 'added' ): string {
	return [ ...document.body.querySelectorAll( `.ext-neowiki-item-changes__dialog .ext-neowiki-version-diff__lines .ext-neowiki-version-diff__line--${ change }` ) ]
		.map( ( line ) => line.textContent ?? '' )
		.join( '\n' );
}

function failedItems( wrapper: VueWrapper ): string[] {
	return wrapper.findAll( '.ext-neowiki-install-results__failures li' ).map( ( failure ) => failure.element.firstChild?.textContent?.trim() ?? '' );
}

function outcomeOf( plan: InstallPlan, ...results: InstallOutcome[ 'items' ][ number ][ 'result' ][] ): InstallOutcome {
	return {
		items: results.map( ( result, index ) => ( {
			item: plan.items[ index ],
			result,
			reason: result === 'failed' ? 'The page is protected' : null,
		} ) ),
		record: { saved: true },
	};
}

/**
 * The captions of the choices offered for an item, and whether each is chosen.
 */
function choices( wrapper: VueWrapper ): [ string, boolean ][] {
	return wrapper.findAll( '.ext-neowiki-item-choice__option' ).map( ( option ) => [
		option.find( '.ext-neowiki-item-choice__caption' ).text(),
		option.find<HTMLInputElement>( 'input' ).element.checked,
	] );
}

/**
 * A plan that updates male, which both this wiki and the bundle changed.
 */
async function planChangedOnBothSides(): Promise<InstallPlan> {
	wiki.records = [ installed( [ [ ID_2, MALE ] ] ) ];
	wiki.withSubject( ID_2, subjectEntry( { label: 'male (edited)' } ) );

	return planOn( wiki, bundleOf( [ [ ID_2, subjectEntry( { label: 'male (2)' } ) ] ] ) );
}

describe( 'BundlePlans', () => {

	beforeEach( () => {
		setupMwMock( { functions: [ 'msg', 'message', 'util', 'language' ], messages: { 'colon-separator': ': ', 'comma-separator': ', ' } } );
		wiki = new InMemoryDataModel();
	} );

	it( 'names each bundle of several with its version, above its items', async () => {
		const plans = [
			await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ), 'Core' ),
			await planOn( wiki, bundleOf( [ [ ID_2, MALE ] ] ), 'Museum' ),
		];

		const wrapper = mountPlans( plans );

		expect( wrapper.findAll( '.ext-neowiki-bundle-plans__bundle' ).map( ( bundle ) => [
			bundle.find( '.ext-neowiki-bundle-plans__summary' ).text(),
			tickRows( bundle ),
		] ) ).toEqual( [ [ 'Core neowiki-bundle-version2', [ [ 'female', true ] ] ], [ 'Museum neowiki-bundle-version2', [ [ 'male', true ] ] ] ] );
	} );

	it( 'leaves the name of a bundle installed alone to the page', async () => {
		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ) ] );

		expect( wrapper.find( '.ext-neowiki-bundle-plans__summary' ).exists() ).toBe( false );
	} );

	it( 'leaves unticked, asking no choice, an item this wiki has otherwise', async () => {
		wiki.withSubject( ID_2, subjectEntry( { label: 'male (edited)' } ) );

		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		expect( [ tickRows( wrapper ), wrapper.find( '.ext-neowiki-item-choice' ).exists() ] ).toEqual( [ [ [ 'female', true ], [ 'male', false ] ], false ] );
	} );

	it( 'marks an item this wiki has otherwise as differing, and no new one', async () => {
		wiki.withSubject( ID_2, subjectEntry( { label: 'male (edited)' } ) );

		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		expect( [ stateOf( wrapper, 'female' ), stateOf( wrapper, 'male' ).includes( 'neowiki-bundle-state-differs' ) ] ).toEqual( [ '', true ] );
	} );

	it( 'shows no State column where no item has a state', async () => {
		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		expect( wrapper.find( '.ext-neowiki-item-list thead' ).text() ).not.toContain( 'neowiki-bundle-column-state' );
	} );

	it( 'links the items this wiki has, and no new one', async () => {
		wiki.withSubject( ID_2, subjectEntry( { label: 'male (edited)' } ) );

		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		expect( wrapper.findAll( '.ext-neowiki-item-list a.ext-neowiki-item-list__name' ).map( ( link ) => link.text() ) ).toEqual( [ 'male' ] );
	} );

	it( 'notes on an item to install that its page would take its ID, the title being taken', async () => {
		wiki.takenPageTitles.add( 'Female' );

		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, subjectEntry( { label: 'female', pageTitle: 'Female' } ) ] ] ) ) ] );

		expect( stateOf( wrapper, 'female' ) ).toBe( `neowiki-bundle-page-title-taken${ ID_1 }` );
	} );

	it( 'ticks with a table\'s header only the items of that table', async () => {
		const plan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ], [ newSchema( { title: 'Gender Types' } ) ] ) );
		const wrapper = mountPlans( [ plan ] );
		await wrapper.setProps( { modelValue: [ new Set() ] } );

		await wrapper.find( '.ext-neowiki-item-list thead input[type="checkbox"]' ).setValue( true );

		expect( emittedIds( wrapper, 'update:modelValue' ) ).toEqual( [ itemId( 'schema', 'Gender Types' ) ] );
	} );

	it( 'unticks every item of a table with its header', async () => {
		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		await wrapper.find( '.ext-neowiki-item-list thead input[type="checkbox"]' ).setValue( false );

		expect( emittedIds( wrapper, 'update:modelValue' ) ).toEqual( [] );
	} );

	it( 'names the checkbox of a table\'s header', async () => {
		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ) ] );

		expect( accessibleName( wrapper.find( '.ext-neowiki-item-list thead input[type="checkbox"]' ).element ) ).toBe( 'cdx-table-select-all-label' );
	} );

	it( 'ticks an item left unticked with the others of its table', async () => {
		wiki.withSubject( ID_2, subjectEntry( { label: 'male (edited)' } ) );
		const plan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) );
		const wrapper = mountPlans( [ plan ] );

		await wrapper.find( '.ext-neowiki-item-list thead input[type="checkbox"]' ).setValue( true );

		expect( emittedIds( wrapper, 'update:modelValue' ).sort() ).toEqual( [ itemId( 'subject', ID_1 ), itemId( 'subject', ID_2 ) ] );
	} );

	it( 'marks a table some of whose items are ticked as partly ticked', async () => {
		wiki.withSubject( ID_2, subjectEntry( { label: 'male (edited)' } ) );

		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		const all = wrapper.find<HTMLInputElement>( '.ext-neowiki-item-list thead input[type="checkbox"]' ).element;
		expect( [ all.checked, all.indeterminate ] ).toEqual( [ false, true ] );
	} );

	it( 'names each item\'s checkbox after the item', async () => {
		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		expect( wrapper.findAll( '.ext-neowiki-item-list tbody input[type="checkbox"]' ).map( ( checkbox ) => accessibleName( checkbox.element ) ) )
			.toEqual( [ 'female', 'male' ] );
	} );

	it( 'unticks an item on its own', async () => {
		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		await wrapper.findAll( '.ext-neowiki-item-list tbody input[type="checkbox"]' )[ 0 ].setValue( false );

		expect( emittedIds( wrapper, 'update:modelValue' ) ).toEqual( [ itemId( 'subject', ID_2 ) ] );
	} );

	it( 'ticks nothing while the plans are disabled', async () => {
		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ) ] );

		await wrapper.setProps( { disabled: true } );

		expect( wrapper.findAll( '.ext-neowiki-item-list input[type="checkbox"]' ).map( ( checkbox ) => checkbox.element.matches( ':disabled' ) ) )
			.toEqual( [ true, true ] );
	} );

	it( 'lists apart what an install leaves as this wiki has it, saying why', async () => {
		wiki.records = [ { ...installed( [ [ ID_2, MALE ] ] ), name: 'Other' } ];
		wiki.withSubject( ID_1, FEMALE ).withSubject( ID_2, MALE );

		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ], [ ID_3, WOMAN ] ] ) ) ] );

		expect( [ tickRows( wrapper ), stayRows( wrapper ) ] ).toEqual( [
			[ [ 'woman', true ] ],
			[ [ 'female', 'neowiki-bundle-stays-unchanged' ], [ 'male', 'neowiki-bundle-conflict-ownedOther' ] ],
		] );
	} );

	it( 'links what stays, but for an item in conflict, which the wiki may not have', async () => {
		wiki.records = [ { ...installed( [ [ ID_2, MALE ] ] ), name: 'Other' } ];
		wiki.withSubject( ID_1, FEMALE ).withSubject( ID_2, MALE );

		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		expect( wrapper.findAll( '.ext-neowiki-staying-items a.ext-neowiki-staying-items__name' ).map( ( link ) => link.text() ) ).toEqual( [ 'female' ] );
	} );

	it( 'heads what an install leaves as staying as this wiki has it', async () => {
		wiki.withSubject( ID_1, FEMALE );

		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		expect( wrapper.find( '.ext-neowiki-staying-items__heading' ).text() ).toBe( 'neowiki-bundle-stays-heading' );
	} );

	it( 'shows every item an uninstall removes, leaving unticked what this wiki changed since', async () => {
		wiki.records = [ installed( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ];
		wiki.withSubject( ID_1, FEMALE ).withSubject( ID_2, subjectEntry( { label: 'male (edited)' } ) );

		const wrapper = mountPlans( [ await uninstallPlanOn( wiki ) ] );

		expect( tickRows( wrapper ) ).toEqual( [ [ 'female', true ], [ 'male (edited)', false ] ] );
	} );

	it( 'lists apart what an uninstall leaves on this wiki, headed so, saying why', async () => {
		wiki.records = [ found( installed( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ), ID_2 ) ];
		wiki.withSubject( ID_1, FEMALE ).withSubject( ID_2, MALE );

		const wrapper = mountPlans( [ await uninstallPlanOn( wiki ) ] );

		expect( [ tickRows( wrapper ), wrapper.find( '.ext-neowiki-staying-items__heading' ).text(), stayRows( wrapper ) ] ).toEqual( [
			[ [ 'female', true ] ],
			'neowiki-bundle-stays-heading-uninstall',
			[ [ 'male', 'neowiki-bundle-stays-found' ] ],
		] );
	} );

	it( 'lists what an update cannot write as staying as this wiki has it', async () => {
		wiki.records = [ installed( [ [ ID_1, FEMALE ] ] ), { ...installed( [ [ ID_2, MALE ] ] ), name: 'Other' } ];
		wiki.withSubject( ID_1, FEMALE ).withSubject( ID_2, MALE );

		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, subjectEntry( { label: 'female (2)' } ) ], [ ID_2, MALE ] ] ) ) ] );

		expect( stayRows( wrapper ) ).toEqual( [ [ 'male', 'neowiki-bundle-conflict-ownedOther' ] ] );
	} );

	it( 'opens the changes of an item in a dialog', async () => {
		wiki.withSubject( ID_2, subjectEntry( { label: 'male (edited)' } ) );
		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_2, MALE ] ] ) ) ] );

		await wrapper.find( '.ext-neowiki-item-list__state button' ).trigger( 'click' );

		expect( [ diffLines( 'removed' ), diffLines( 'added' ) ] ).toEqual( [ expect.stringContaining( 'male (edited)' ), expect.stringContaining( '"male"' ) ] );
	} );

	it( 'calls the model bundle\'s side of an uninstall\'s changes by the version installed', async () => {
		wiki.records = [ installed( [], [ newSchema( { title: 'Gender Types' } ) ] ) ];
		wiki.withSchemas( newSchema( { title: 'Gender Types', description: 'Edited on this wiki' } ) );
		const wrapper = mountPlans( [ await uninstallPlanOn( wiki ) ] );

		await wrapper.find( '.ext-neowiki-item-list__state button' ).trigger( 'click' );

		expect( document.body.querySelector( '.ext-neowiki-item-changes__dialog .ext-neowiki-version-diff__legend .ext-neowiki-version-diff__line--added' )?.textContent?.trim() )
			.toBe( '+ neowiki-bundle-choice-version1' );
	} );

	it( 'offers to show the changes of an item an update asks about', async () => {
		const wrapper = mountPlans( [ await planChangedOnBothSides() ] );

		expect( wrapper.find( '.ext-neowiki-item-decisions' ).text() ).toContain( 'neowiki-bundle-preview-show-changes' );
	} );

	it( 'lists what stays by kind, then by name', async () => {
		wiki.records = [ found( installed( [ [ ID_1, subjectEntry( { label: 'zeta' } ) ], [ ID_2, subjectEntry( { label: 'alpha' } ) ] ] ), ID_1, ID_2 ) ];
		wiki.withSubject( ID_1, subjectEntry( { label: 'zeta' } ) ).withSubject( ID_2, subjectEntry( { label: 'alpha' } ) );

		const wrapper = mountPlans( [ await uninstallPlanOn( wiki ) ] );

		expect( stayRows( wrapper ).map( ( [ name ] ) => name ) ).toEqual( [ 'alpha', 'zeta' ] );
	} );

	it( 'names the kind of an item that stays', async () => {
		wiki.records = [ found( installed( [ [ ID_1, FEMALE ] ] ), ID_1 ) ];
		wiki.withSubject( ID_1, FEMALE );

		const wrapper = mountPlans( [ await uninstallPlanOn( wiki ) ] );

		expect( wrapper.find( '.ext-neowiki-staying-items__kind' ).text() ).toBe( 'neowiki-bundle-kind-subject-ofGender Types' );
	} );

	it( 'offers no choice of items for an update, whose changes apply as the bundle made them', async () => {
		const wrapper = mountPlans( [ await planChangedOnBothSides() ] );

		expect( wrapper.find( 'input[type="checkbox"]' ).exists() ).toBe( false );
	} );

	it( 'offers an item both sides changed as this wiki\'s version or the bundle\'s, neither chosen', async () => {
		const wrapper = mountPlans( [ await planChangedOnBothSides() ] );

		expect( choices( wrapper ) ).toEqual( [ [ 'neowiki-bundle-choice-here', false ], [ 'neowiki-bundle-choice-version2', false ] ] );
	} );

	it( 'writes the bundle\'s version of an item once it is chosen', async () => {
		const plan = await planChangedOnBothSides();
		const wrapper = mountPlans( [ plan ] );

		await wrapper.findAll( '.ext-neowiki-item-choice__option input' )[ 1 ].setValue( true );

		expect( [ emittedIds( wrapper, 'update:modelValue' ), emittedIds( wrapper, 'update:decided' ) ] )
			.toEqual( [ [ plan.items[ 0 ].id ], [ plan.items[ 0 ].id ] ] );
	} );

	it( 'checks and marks the version chosen for an item', async () => {
		const plan = await planChangedOnBothSides();
		const wrapper = mountPlans( [ plan ] );

		await wrapper.setProps( { modelValue: [ new Set( [ plan.items[ 0 ].id ] ) ], decided: [ new Set( [ plan.items[ 0 ].id ] ) ] } );

		expect( [ choices( wrapper ), wrapper.findAll( '.ext-neowiki-item-choice__option' ).map( ( option ) => option.classes( 'ext-neowiki-item-choice__option--selected' ) ) ] )
			.toEqual( [ [ [ 'neowiki-bundle-choice-here', false ], [ 'neowiki-bundle-choice-version2', true ] ], [ false, true ] ] );
	} );

	it( 'notes on an item to choose that its page would take its ID, the title being taken', async () => {
		wiki.records = [ installed( [], [], { declined: [ { type: 'subject', key: ID_1 } ] } ) ];
		wiki.takenPageTitles.add( 'Female' );
		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, subjectEntry( { label: 'female', pageTitle: 'Female' } ) ] ] ) ) ] );

		expect( wrapper.find( '.ext-neowiki-item-choice__legend' ).text() ).toContain( `neowiki-bundle-page-title-taken${ ID_1 }` );
	} );

	it( 'marks a bundle that another pulled in as required by it', async () => {
		const plans = [
			await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ), 'Core' ),
			await planOn( wiki, bundleOf( [ [ ID_2, MALE ] ] ), 'Museum' ),
		];

		const wrapper = mountPlans( plans, null, new Map( [ [ 'Core', [ 'Museum', 'EDM' ] ] ] ) );

		expect( wrapper.findAll( '.ext-neowiki-bundle-plans__bundle' ).map( ( bundle ) => bundle.find( '.ext-neowiki-bundle-plans__required' ).exists() ?
			bundle.find( '.ext-neowiki-bundle-plans__required' ).text() :
			null ) ).toEqual( [ 'neowiki-bundle-required-byMuseum and EDM', null ] );
	} );

	describe( 'choosing for every item at once', () => {

		async function planOfTwoChangedOnBothSides(): Promise<InstallPlan> {
			wiki.records = [ installed( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ];
			wiki.withSubject( ID_1, subjectEntry( { label: 'female (edited)' } ) ).withSubject( ID_2, subjectEntry( { label: 'male (edited)' } ) );
			return planOn( wiki, bundleOf( [ [ ID_1, subjectEntry( { label: 'female (2)' } ) ], [ ID_2, subjectEntry( { label: 'male (2)' } ) ] ] ) );
		}

		async function planOfOneChangedOnBothSidesAndOneDropped(): Promise<InstallPlan> {
			wiki.records = [ installed( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ];
			wiki.withSubject( ID_1, subjectEntry( { label: 'female (edited)' } ) ).withSubject( ID_2, MALE );
			return planOn( wiki, bundleOf( [ [ ID_1, subjectEntry( { label: 'female (2)' } ) ] ] ) );
		}

		function buttonLabelled( within: VueWrapper | DOMWrapper<Element>, label: string ): DOMWrapper<Element> | undefined {
			return within.findAll( 'button' ).find( ( candidate ) => candidate.text() === label );
		}

		async function chooseAll( plan: InstallPlan, label: string ): Promise<string[][]> {
			const wrapper = mountPlans( [ plan ] );
			// One item's version chosen already, so that keeping this wiki's has something to undo.
			await wrapper.setProps( { modelValue: [ new Set( [ plan.items[ 0 ].id ] ) ] } );

			await buttonLabelled( wrapper, label )!.trigger( 'click' );

			return [ emittedIds( wrapper, 'update:modelValue' ), emittedIds( wrapper, 'update:decided' ) ].map( ( ids ) => ids.sort() );
		}

		it( 'keeps this wiki\'s version of every one', async () => {
			expect( await chooseAll( await planOfTwoChangedOnBothSides(), 'neowiki-bundle-choice-here' ) )
				.toEqual( [ [], [ itemId( 'subject', ID_1 ), itemId( 'subject', ID_2 ) ] ] );
		} );

		it( 'takes the bundle\'s version of every one', async () => {
			expect( await chooseAll( await planOfTwoChangedOnBothSides(), 'neowiki-bundle-choice-version2' ) )
				.toEqual( [ [ itemId( 'subject', ID_1 ), itemId( 'subject', ID_2 ) ], [ itemId( 'subject', ID_1 ), itemId( 'subject', ID_2 ) ] ] );
		} );

		it( 'removes an item the bundle\'s version dropped when taking that version of every item', async () => {
			expect( await chooseAll( await planOfOneChangedOnBothSidesAndOneDropped(), 'neowiki-bundle-choice-version2' ) )
				.toEqual( [ [ itemId( 'subject', ID_1 ), itemId( 'subject', ID_2 ) ], [ itemId( 'subject', ID_1 ), itemId( 'subject', ID_2 ) ] ] );
		} );

		it( 'chooses for every item of the bundle whose buttons were used, leaving the other bundles', async () => {
			const wrapper = mountPlans( [ await planOfTwoChangedOnBothSides(), await planOfTwoChangedOnBothSides() ] );

			await buttonLabelled( wrapper.findAll( '.ext-neowiki-bundle-plans__bundle' )[ 1 ], 'neowiki-bundle-choice-version2' )!.trigger( 'click' );

			const chosen = wrapper.emitted( 'update:modelValue' )![ 0 ][ 0 ] as Set<string>[];
			expect( chosen.map( ( set ) => [ ...set ].sort() ) ).toEqual( [ [], [ itemId( 'subject', ID_1 ), itemId( 'subject', ID_2 ) ] ] );
		} );

		it( 'offers no choice for every item while the plans are disabled', async () => {
			const wrapper = mountPlans( [ await planOfTwoChangedOnBothSides() ] );

			await wrapper.setProps( { disabled: true } );

			expect( wrapper.find( '[role="group"]' ).findAll( 'button' ).map( ( button ) => button.element.matches( ':disabled' ) ) )
				.toEqual( [ true, true ] );
		} );

		it( 'labels the buttons for every item as a group for all', async () => {
			const wrapper = mountPlans( [ await planOfTwoChangedOnBothSides() ] );

			expect( accessibleName( wrapper.find( '[role="group"]' ).element ) ).toBe( 'neowiki-bundle-choose-all' );
		} );

		it( 'offers no choice for every item when only one item asks one', async () => {
			wiki.records = [ installed( [ [ ID_1, FEMALE ] ] ) ];
			wiki.withSubject( ID_1, subjectEntry( { label: 'female (edited)' } ) );

			const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, subjectEntry( { label: 'female (2)' } ) ] ] ) ) ] );

			expect( wrapper.find( '[role="group"]' ).exists() ).toBe( false );
		} );

	} );

	it( 'tells, once installed, what each bundle came to on one line', async () => {
		const plan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) );

		const wrapper = mountPlans( [ plan ], [ outcomeOf( plan, 'created', 'created' ) ] );

		expect( [ wrapper.find( '.ext-neowiki-bundle-plans__summary' ).exists(), wrapper.find( '.ext-neowiki-install-results' ).text() ] )
			.toEqual( [ false, 'neowiki-bundle-installedVocabularies: neowiki-bundle-count-created2' ] );
	} );

	it( 'lists the items that failed under that line, and no others', async () => {
		const plan = await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) );

		const wrapper = mountPlans( [ plan ], [ outcomeOf( plan, 'failed', 'created' ) ] );

		expect( failedItems( wrapper ) ).toEqual( [ 'female' ] );
	} );

} );
