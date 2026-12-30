import { computed, ref, shallowRef, type ComputedRef, type Ref, type ShallowRef } from 'vue';
import { ModelBundleServices } from '../ModelBundleServices.ts';
import type { BundleToInstall } from '../application/ModelBundle.ts';
import type { InstallRecord } from '../application/InstallRecord.ts';
import { CurrentStateReader } from '../application/CurrentStateReader.ts';
import { defaultChoice, planInstalls, planUninstall, type InstallPlan } from '../application/installPlan.ts';
import { nothingToRun, runInstalls, type InstallOutcome } from '../application/installRun.ts';
import { asksChoice, choosesItems, needsDecision } from '../presentation/bundleItems.ts';

interface BundleInstall {
	/** One for each bundle, in the order they are installed. */
	plans: ShallowRef<InstallPlan[] | null>;
	/** What is ticked, for each plan. */
	chosen: Ref<Set<string>[]>;
	/** For each plan, the items that ask a choice and were given one, either way. */
	decided: Ref<Set<string>[]>;
	/** How many items of an update ask a choice that was not made yet, which the run waits for. */
	undecided: ComputedRef<number>;
	/** Whether a bundle would hold nothing, or no bundle would change, so that there is nothing to run. */
	pointless: ComputedRef<boolean>;
	/** Whether an item needs a decision, so that the plans show their items rather than run at once. */
	decisionsNeeded: ComputedRef<boolean>;
	/** Whether the plans are made, with every choice, and there is something to run, no run being under way. */
	ready: ComputedRef<boolean>;
	planning: Ref<boolean>;
	running: Ref<boolean>;
	progress: Ref<{ done: number; total: number }>;
	outcomes: ShallowRef<InstallOutcome[] | null>;
	error: Ref<string | null>;
	/**
	 * Compares the files with the wiki, putting each bundle after those before it in the list; again for other
	 * names, without reading the wiki again. New Subjects get their pages as on a wiki of the type given.
	 */
	prepare: ( bundles: readonly BundleToInstall[], records: readonly InstallRecord[], subjectFirst: boolean ) => Promise<void>;
	/** Compares what the installed bundle created with the wiki, to remove it. */
	prepareUninstall: ( record: InstallRecord ) => Promise<void>;
	run: () => Promise<void>;
}

export function useBundleInstall(): BundleInstall {
	const repository = ModelBundleServices.getDataModelRepository();
	const recordRepository = ModelBundleServices.getInstallRecordRepository();
	const reader = new CurrentStateReader( repository );

	const plans = shallowRef<InstallPlan[] | null>( null );
	const chosen = ref<Set<string>[]>( [] );
	const decided = ref<Set<string>[]>( [] );
	const undecided = computed( () => ( plans.value ?? [] ).reduce(
		( count, plan, index ) => choosesItems( plan ) ? count :
			count + plan.items.filter( ( item ) => asksChoice( item ) && !decided.value[ index ]?.has( item.id ) ).length,
		0,
	) );
	const pointless = computed( () => plans.value !== null && nothingToRun( plans.value ) );
	const decisionsNeeded = computed( () => ( plans.value ?? [] ).some( ( plan ) => plan.items.some( needsDecision ) ) );
	const planning = ref( false );
	const running = ref( false );
	const ready = computed( () => plans.value !== null && !planning.value && !running.value && undecided.value === 0 && !pointless.value );
	const progress = ref( { done: 0, total: 0 } );
	const outcomes = shallowRef<InstallOutcome[] | null>( null );
	const error = ref<string | null>( null );
	// Numbers the comparisons asked for, so one answered after a later one cannot replace its newer plans.
	let preparation = 0;
	// The wiki type the plans give pages by, which the run gives them by too.
	let plannedSubjectFirst = false;

	function prepare( bundles: readonly BundleToInstall[], records: readonly InstallRecord[], subjectFirst: boolean ): Promise<void> {
		return adopt( () => planInstalls( bundles, { reader, repository, records, subjectFirst } ), subjectFirst );
	}

	function prepareUninstall( record: InstallRecord ): Promise<void> {
		// Uninstalling creates no Subject, whose page the wiki type would decide.
		return adopt( async () => [ await planUninstall( record, { reader, repository } ) ], false );
	}

	async function adopt( plan: () => Promise<InstallPlan[]>, subjectFirst: boolean ): Promise<void> {
		const sequence = ++preparation;
		planning.value = true;
		error.value = null;

		try {
			const prepared = await plan();

			if ( sequence === preparation ) {
				plans.value = prepared;
				chosen.value = prepared.map( defaultChoice );
				decided.value = prepared.map( () => new Set<string>() );
				plannedSubjectFirst = subjectFirst;
			}
		} catch ( planError ) {
			if ( sequence === preparation ) {
				plans.value = null;
				error.value = planError instanceof Error ? planError.message : String( planError );
			}
		} finally {
			if ( sequence === preparation ) {
				planning.value = false;
			}
		}
	}

	async function run(): Promise<void> {
		const preparedPlans = plans.value;

		if ( preparedPlans === null ) {
			return;
		}

		running.value = true;

		try {
			outcomes.value = await runInstalls(
				preparedPlans.map( ( plan, index ) => ( {
					plan,
					chosen: chosen.value[ index ],
					context: { repository, recordRepository, comment: summaryOf( plan ), subjectFirst: plannedSubjectFirst },
				} ) ),
				( done, total ) => {
					progress.value = { done, total };
				},
			);
		} catch ( runError ) {
			error.value = runError instanceof Error ? runError.message : String( runError );
		} finally {
			running.value = false;
		}
	}

	return {
		plans, chosen, decided, undecided, pointless, decisionsNeeded, ready, planning, running, progress, outcomes, error,
		prepare, prepareUninstall, run,
	};
}

function summaryOf( plan: InstallPlan ): string {
	// Messages used here:
	// * neowiki-bundle-install-summary
	// * neowiki-bundle-update-summary
	// * neowiki-bundle-uninstall-summary
	return mw.msg( `neowiki-bundle-${ plan.kind }-summary`, plan.bundleName );
}
