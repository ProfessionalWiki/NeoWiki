import { PageTitleTakenError } from '@/persistence/PageTitleTakenError';
import { ITEM_TYPES, itemId, type ItemType, type SubjectEntry } from './ModelBundle';
import type { DataModelRepository, InstallRecordRepository } from './DataModelRepository';
import { type DeclinedItem, FILE_SOURCE, type InstallRecord, isUrlSource, type RecordedItem, recordedHash } from './InstallRecord';
import { type FilePlan, type InstallItem, type InstallPlan, installsNothing, neededAs, neededByStaying, neededReason } from './installPlan';

/** kept: left on the wiki as its own, as it is in use */
export type ItemResult = 'created' | 'replaced' | 'removed' | 'kept' | 'failed';

export interface ItemOutcome {
	readonly item: InstallItem;
	readonly result: ItemResult;
	readonly reason: string | null;
}

type RecordOutcome = { readonly saved: true } | { readonly saved: false; readonly reason: string };

export interface InstallOutcome {
	readonly items: readonly ItemOutcome[];
	readonly record: RecordOutcome;
}

export interface RunContext {
	readonly repository: DataModelRepository;
	readonly recordRepository: InstallRecordRepository;
	readonly comment: string;
	readonly subjectFirst: boolean;
}

/**
 * Writes the chosen items one at a time: Schemas, then Layouts, Mappings and Subjects, then the removals in the
 * opposite order. A failure does not stop the others, but what a removal leaves keeps what it needs. The install
 * record is written last, or deleted by an uninstall.
 */
export async function runInstall(
	plan: InstallPlan,
	chosen: ReadonlySet<string>,
	context: RunContext,
	onProgress?: ( done: number, total: number ) => void,
): Promise<InstallOutcome> {
	const { kept, steps } = runOf( plan, chosen );
	const outcomes: ItemOutcome[] = [];
	const left = new Set<string>();

	onProgress?.( 0, steps.length );

	for ( const item of steps ) {
		const needer = item.neededBy.find( ( name ) => left.has( name ) );
		const outcome = needer === undefined ? await runStep( item, plan.kind, context ) : keptFor( item, needer );

		if ( item.action === 'remove' && outcome.result !== 'removed' ) {
			left.add( neededAs( item ) );
		}

		outcomes.push( outcome );
		onProgress?.( outcomes.length, steps.length );
	}

	const items = [ ...kept, ...outcomes ];

	return { items, record: await writeRecord( plan.bundleName, recordAfter( plan, items ), context ) };
}

/**
 * What a run keeps of what was chosen, and the steps it takes for the rest.
 */
function runOf( plan: InstallPlan, chosen: ReadonlySet<string> ): { kept: ItemOutcome[]; steps: InstallItem[] } {
	const kept = plan.kind === 'uninstall' ? keptByUninstall( plan, chosen ) : [];
	const keptIds = new Set( kept.map( ( outcome ) => outcome.item.id ) );

	return { kept, steps: stepsOf( plan, chosen ).filter( ( item ) => !keptIds.has( item.id ) ) };
}

/**
 * What an uninstall keeps of what was chosen: what something it leaves needs.
 */
function keptByUninstall( plan: InstallPlan, chosen: ReadonlySet<string> ): ItemOutcome[] {
	const needers = neededByStaying( plan.items, ( item ) => item.action === 'remove' && chosen.has( item.id ) );
	return plan.items.filter( ( item ) => needers.has( item.id ) ).map( ( item ) => keptFor( item, needers.get( item.id ) as string ) );
}

function keptFor( item: InstallItem, needer: string ): ItemOutcome {
	return { item, result: 'kept', reason: neededReason( item, needer ) };
}

export interface BundleRun {
	readonly plan: InstallPlan;
	readonly chosen: ReadonlySet<string>;
	readonly context: RunContext;
}

/**
 * Runs bundles installed together in the order given, each writing its items and then its install record, so
 * that planning them again finds what was written.
 */
export async function runInstalls(
	runs: readonly BundleRun[],
	onProgress?: ( done: number, total: number ) => void,
): Promise<InstallOutcome[]> {
	const total = runs.reduce( ( sum, run ) => sum + runOf( run.plan, run.chosen ).steps.length, 0 );
	const outcomes: InstallOutcome[] = [];

	for ( const run of runs ) {
		const doneBefore = outcomes.reduce( ( sum, outcome ) => sum + outcome.items.length, 0 );
		outcomes.push( await runInstall( run.plan, run.chosen, run.context, ( done ) => onProgress?.( doneBefore + done, total ) ) );
	}

	return outcomes;
}

function stepsOf( plan: InstallPlan, chosen: ReadonlySet<string> ): InstallItem[] {
	const chosenOf = ( type: ItemType, actions: readonly string[] ): InstallItem[] => plan.items.filter(
		( item ) => item.type === type && item.action !== null && actions.includes( item.action ) && chosen.has( item.id ),
	);

	return [
		...ITEM_TYPES.flatMap( ( type ) => chosenOf( type, [ 'create', 'replace' ] ) ),
		...[ ...ITEM_TYPES ].reverse().flatMap( ( type ) => neededFirst( chosenOf( type, [ 'remove' ] ) ) ),
	];
}

/**
 * Removals of one type in an order that removes what needs an item before the item, so that what a failure leaves
 * keeps what it needs. Items that need each other go in the order given.
 */
function neededFirst( items: readonly InstallItem[] ): InstallItem[] {
	const pending = new Map( items.map( ( item ) => [ neededAs( item ), item ] ) );
	const order: InstallItem[] = [];

	while ( pending.size > 0 ) {
		const free = [ ...pending ].filter( ( [ name, item ] ) => !item.neededBy.some( ( needer ) => needer !== name && pending.has( needer ) ) );

		for ( const [ name, item ] of free.length > 0 ? free : [ ...pending ].slice( 0, 1 ) ) {
			order.push( item );
			pending.delete( name );
		}
	}

	return order;
}

async function runStep( item: InstallItem, kind: InstallPlan[ 'kind' ], context: RunContext ): Promise<ItemOutcome> {
	try {
		if ( item.action === 'remove' ) {
			return await remove( item, kind, context );
		}

		await write( item, context );
		return { item, result: item.action === 'create' ? 'created' : 'replaced', reason: null };
	} catch ( error ) {
		return { item, result: 'failed', reason: error instanceof Error ? error.message : String( error ) };
	}
}

async function write( item: InstallItem, context: RunContext ): Promise<void> {
	const { repository, comment } = context;
	const content = item.content;

	switch ( content?.type ) {
		case 'schema':
			return repository.saveSchema( item.key, content.json, comment, item.revisionId );
		case 'layout':
			return repository.saveLayout( item.key, content.json, comment, item.revisionId );
		case 'mapping':
			return repository.saveMapping( item.key, content.json, comment, item.revisionId );
		case 'subject':
			return item.action === 'create' ?
				createSubject( item, content.entry, context ) :
				repository.replaceSubject( item.key, content.entry, comment, item.revisionId );
	}
}

/**
 * On a page-first wiki a title taken since the preview makes the page take the Subject's ID, as a title the
 * preview found taken did. When the ID is taken too, by the page that removing the Subject left empty, the
 * Subject goes back on that page.
 */
async function createSubject( item: InstallItem, entry: SubjectEntry, context: RunContext ): Promise<void> {
	const titles = context.subjectFirst || item.pageTitle === item.key ? [ item.pageTitle ] : [ item.pageTitle, item.key ];
	let refusal: PageTitleTakenError | null = null;

	for ( const title of titles ) {
		try {
			return await context.repository.createSubject( item.key, entry, title, context.comment );
		} catch ( error ) {
			if ( !( error instanceof PageTitleTakenError ) ) {
				throw error;
			}

			refusal = error;
		}
	}

	// The page the last title took, which on a subject-first wiki is in the namespace of Subject pages.
	const takenPage = ( refusal as PageTitleTakenError ).pageTitle;

	if ( !await context.repository.addSubjectToEmptyPage( takenPage, item.key, entry, context.comment ) ) {
		throw refusal;
	}
}

/**
 * A Schema is removed after the Subjects, so that one whose Subjects were all removed goes too, and one that
 * Subjects still use, such as those kept as this wiki's own, stays. Uninstalling also deletes the pages its Subjects
 * leave empty, as installing created them.
 */
async function remove( item: InstallItem, kind: InstallPlan[ 'kind' ], context: RunContext ): Promise<ItemOutcome> {
	if ( item.type === 'schema' && await context.repository.hasSubjectsOutside( item.key, new Set() ) ) {
		return { item, result: 'kept', reason: mw.msg( 'neowiki-bundle-remove-blocked-used' ) };
	}

	await deleteItem( item, kind, context );
	return { item, result: 'removed', reason: null };
}

async function deleteItem( item: InstallItem, kind: InstallPlan[ 'kind' ], { repository, comment }: RunContext ): Promise<void> {
	switch ( item.type ) {
		case 'subject':
			return kind === 'uninstall' ? repository.deleteSubjectAndItsPage( item.key, comment ) : repository.deleteSubject( item.key, comment );
		case 'mapping':
			return repository.deleteMapping( item.key, comment );
		case 'layout':
			return repository.deleteLayout( item.key, comment );
		case 'schema':
			return repository.deleteSchema( item.key, comment );
	}
}

/**
 * The install record a run leaves: null when it is to be deleted. An uninstall keeps in it only what it failed to
 * remove, so that uninstalling again removes that, and what stays on purpose leaves the bundle.
 */
function recordAfter( plan: InstallPlan, outcomes: readonly ItemOutcome[] ): InstallRecord | null {
	if ( plan.kind !== 'uninstall' ) {
		return nextRecord( plan, outcomes );
	}

	const failed = new Set( outcomes.filter( ( outcome ) => outcome.result === 'failed' ).map( ( outcome ) => outcome.item.id ) );
	const left = plan.record.items.filter( ( item ) => failed.has( itemId( item.type, item.key ) ) );

	return left.length === 0 ? null : { ...plan.record, items: left };
}

async function writeRecord( bundleName: string, record: InstallRecord | null, context: RunContext ): Promise<RecordOutcome> {
	try {
		await ( record === null ?
			context.recordRepository.deleteInstallRecord( bundleName, context.comment ) :
			context.recordRepository.saveInstallRecord( record, context.comment ) );
		return { saved: true };
	} catch ( error ) {
		return { saved: false, reason: error instanceof Error ? error.message : String( error ) };
	}
}

/**
 * The record keeps, for every item of the file on the wiki, the bundle's version of it: what was written,
 * and what was left as it was, which then shows as changed here. An item whose write failed keeps the
 * version recorded before. What the file no longer has leaves the record, removed or not. What the file
 * would have created, had it been ticked, is declined.
 */
function nextRecord( plan: FilePlan, outcomes: readonly ItemOutcome[] ): InstallRecord {
	const results = new Map( outcomes.map( ( outcome ) => [ outcome.item.id, outcome.result ] ) );
	const metadata = plan.bundle.metadata;

	return {
		name: plan.bundleName,
		version: metadata?.version ?? '',
		description: metadata?.description ?? '',
		source: recordedSource( plan ),
		items: plan.items.flatMap( ( item ): RecordedItem[] => {
			const recorded = recordedAfter( item, results.get( item.id ) );
			return recorded === null ? [] : [ recorded ];
		} ),
		declined: plan.items.flatMap( ( item ): DeclinedItem[] =>
			isAbsent( item ) && !results.has( item.id ) ? [ { type: item.type, key: item.key } ] : [] ),
		revisionId: plan.record?.revisionId ?? null,
	};
}

/**
 * Whether updating to the file would write nothing: no item, and the install record as it is.
 */
export function changesNothing( plan: InstallPlan ): boolean {
	const next = recordAfter( plan, [] );
	return plan.record !== null && next !== null && plan.items.every( ( item ) => item.action === null ) && sameRecord( next, plan.record );
}

/**
 * Whether there is nothing to run: a bundle would hold nothing, or none would change.
 */
export function nothingToRun( plans: readonly InstallPlan[] ): boolean {
	return plans.some( installsNothing ) || plans.every( changesNothing );
}

function sameRecord( a: InstallRecord, b: InstallRecord ): boolean {
	return a.version === b.version && a.description === b.description && a.source === b.source &&
		sameEntries( a.items.map( recordedEntry ), b.items.map( recordedEntry ) ) &&
		sameEntries( a.declined.map( declinedEntry ), b.declined.map( declinedEntry ) );
}

// An item as the record keeps it, whatever form a Schema, Layout or Mapping was stored in.
function recordedEntry( recorded: RecordedItem ): string {
	return JSON.stringify( recorded.type === 'subject' ?
		[ recorded.type, recorded.key, recorded.hash, recorded.label, recorded.schema ] :
		[ recorded.type, recorded.key, recordedHash( recorded ) ] );
}

function declinedEntry( declined: DeclinedItem ): string {
	return JSON.stringify( [ declined.type, declined.key ] );
}

function sameEntries( a: readonly string[], b: readonly string[] ): boolean {
	return JSON.stringify( [ ...a ].sort() ) === JSON.stringify( [ ...b ].sort() );
}

/**
 * A bundle installed from a URL keeps it when a file updates it, so that the wiki goes on checking that URL for
 * other versions.
 */
function recordedSource( plan: FilePlan ): string {
	return plan.source === FILE_SOURCE && plan.record !== null && isUrlSource( plan.record.source ) ? plan.record.source : plan.source;
}

function recordedAfter( item: InstallItem, result: ItemResult | undefined ): RecordedItem | null {
	if ( item.upstreamRecord === null ) {
		return null;
	}

	if ( item.status === 'conflict' || result === 'failed' ) {
		return item.recorded;
	}

	if ( result === 'created' ) {
		return { ...item.upstreamRecord, created: true };
	}

	return isAbsent( item ) ? null : item.upstreamRecord;
}

function isAbsent( item: InstallItem ): boolean {
	return item.status === 'new' || item.status === 'declined';
}
