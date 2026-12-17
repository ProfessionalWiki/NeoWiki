import { DOMWrapper, enableAutoUnmount, flushPromises, mount, VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import BundlePlans from '../../src/components/BundlePlans.vue';
import { defaultChoice, type InstallPlan } from '../../src/application/installPlan';
import { itemId } from '../../src/application/ModelBundle';
import type { InstallOutcome } from '../../src/application/installRun';
import { accessibleName, createI18nMock, setupMwMock } from '../../../tests/VueTestHelpers.ts';
import { InMemoryDataModel } from '../application/InMemoryDataModel';
import { bundleOf, installed, planOn, subjectEntry } from '../application/builders';

enableAutoUnmount( afterEach );

const ID_1 = 's1demo1aaaaaaa1';
const ID_2 = 's1demo1aaaaaaa2';
const FEMALE = subjectEntry( { label: 'female' } );
const MALE = subjectEntry( { label: 'male' } );

let wiki: InMemoryDataModel;

function mountPlans(
	plans: InstallPlan[],
	outcomes: InstallOutcome[] | null = null,
	requiredBy: ReadonlyMap<string, string[]> = new Map(),
): VueWrapper {
	return mount( BundlePlans, {
		// In the document, where focus moves.
		attachTo: document.body,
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
 * The names of the items the preview shows.
 */
function shownItems( wrapper: VueWrapper ): string[] {
	return wrapper.findAll( '.ext-neowiki-bundle-preview__name, .ext-neowiki-bundle-preview__item .cdx-label__label__text' )
		.map( ( name ) => name.text() );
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

async function chooseItems( wrapper: VueWrapper ): Promise<void> {
	await wrapper.find( '.ext-neowiki-bundle-plans__choose' ).trigger( 'click' );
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
		setupMwMock( { messages: { 'colon-separator': ': ', 'comma-separator': ', ' } } );
		wiki = new InMemoryDataModel();
	} );

	it( 'names each bundle of several with its version, their items out of view', async () => {
		const plans = [
			await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ), 'Core' ),
			await planOn( wiki, bundleOf( [ [ ID_2, MALE ] ] ), 'Museum' ),
		];

		const wrapper = mountPlans( plans );

		expect( wrapper.findAll( '.ext-neowiki-bundle-plans__summary' ).map( ( summary ) => summary.text() ) )
			.toEqual( [ 'Core neowiki-bundle-version2', 'Museum neowiki-bundle-version2' ] );
		expect( shownItems( wrapper ) ).toEqual( [] );
	} );

	it( 'leaves the name of a bundle installed alone to the page', async () => {
		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ] ] ) ) ] );

		expect( wrapper.find( '.ext-neowiki-bundle-plans__summary' ).exists() ).toBe( false );
	} );

	it( 'keeps in view what needs a decision', async () => {
		wiki.withSubject( ID_2, subjectEntry( { label: 'male (edited)' } ) );

		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		expect( shownItems( wrapper ) ).toEqual( [ 'male' ] );
	} );

	it( 'shows every item of an install once asked to choose them', async () => {
		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		await chooseItems( wrapper );

		expect( shownItems( wrapper ) ).toEqual( [ 'female', 'male' ] );
	} );

	it( 'moves the focus to the items to choose once asked', async () => {
		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		await chooseItems( wrapper );
		await flushPromises();

		expect( document.activeElement ).toBe( wrapper.find( '.ext-neowiki-bundle-preview input' ).element );
	} );

	it( 'offers no choice of items for an update, whose changes apply as the bundle made them', async () => {
		const wrapper = mountPlans( [ await planChangedOnBothSides() ] );

		expect( wrapper.find( '.ext-neowiki-bundle-plans__choose' ).exists() ).toBe( false );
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

			expect( wrapper.find( '[role="group"]' ).findAll( 'button' ).map( ( button ) => button.attributes( 'disabled' ) !== undefined ) )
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

	it( 'leaves out of each row the status every item has', async () => {
		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		await chooseItems( wrapper );

		expect( wrapper.find( '.ext-neowiki-bundle-preview' ).text() ).not.toContain( 'neowiki-bundle-status-new' );
	} );

	it( 'shows the status of each row where the items differ in it', async () => {
		wiki.withSubject( ID_2, subjectEntry( { label: 'male (edited)' } ) );
		const wrapper = mountPlans( [ await planOn( wiki, bundleOf( [ [ ID_1, FEMALE ], [ ID_2, MALE ] ] ) ) ] );

		await chooseItems( wrapper );

		expect( wrapper.find( '.ext-neowiki-bundle-preview' ).text() ).toContain( 'neowiki-bundle-status-new' );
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
