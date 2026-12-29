import { normalizeSchemaName } from '@/stores/SchemaStore';
import {
	itemHash,
	itemText,
	pageItem,
	relationTargets,
	subjectItem,
	subjectsAreDependent,
} from './canonical';
import {
	type BundleToInstall,
	type DependentSubjectEntry,
	itemId,
	type ItemType,
	type JsonObject,
	type ModelBundle,
	type SubjectEntry,
} from './ModelBundle';
import { type InstallRecord, type RecordedItem, recordedHash, recordedItems } from './InstallRecord';
import type { CurrentState, CurrentStateReader } from './CurrentStateReader';
import { mapConcurrently } from './mapConcurrently';
import type { DataModelRepository } from './DataModelRepository';
import { sameBundleName } from './bundleName';

/**
 * - new: the wiki does not have it
 * - declined: the wiki does not have it, and an earlier install or update left it out
 * - unchanged: the wiki has it as the file does
 * - differs: the wiki has it otherwise, and no record says where that version came from
 * - changed-upstream: the bundle changed it since the installed version, and this wiki did not
 * - changed-both: the bundle and this wiki both changed it
 * - changed-here: this wiki changed it, and the bundle did not
 * - deleted-here: the installed version had it, and this wiki deleted it
 * - removed-upstream: the installed version had it, and the file does not
 * - conflict: it cannot be written; the reason says why
 *
 * Uninstalling says unchanged or changed-here of what it may remove, and removed-upstream of what stays.
 */
export type InstallStatus = 'new' | 'declined' | 'unchanged' | 'differs' | 'changed-upstream' | 'changed-both' | 'changed-here' |
	'deleted-here' | 'removed-upstream' | 'conflict';

type InstallAction = 'create' | 'replace' | 'remove';

export type ItemContent =
	| { readonly type: 'schema' | 'layout' | 'mapping'; readonly json: JsonObject }
	| { readonly type: 'subject'; readonly entry: SubjectEntry };

export interface InstallItem {
	readonly id: string;
	readonly type: ItemType;
	readonly key: string;
	/** Its name, or a Subject's label, else its page's title; null for a Subject with neither. */
	readonly name: string | null;
	readonly schema: string | null;
	readonly status: InstallStatus;
	/** What installing the item does; null when there is nothing it may do. */
	readonly action: InstallAction | null;
	readonly reason: string | null;
	/** For a Subject to create: the title to give its page, or null to leave it to the wiki. */
	readonly pageTitle: string | null;
	/** Whether the title the Subject's page would take is taken, so that the page takes its ID instead. */
	readonly pageTitleTaken: boolean;
	/** The wiki's version and the file's, where both exist and differ. */
	readonly versionHere: string | null;
	readonly versionUpstream: string | null;
	readonly content: ItemContent | null;
	/** What the record keeps of the file's version once it is written; null for an item the file no longer has. */
	readonly upstreamRecord: RecordedItem | null;
	/** The bundle's version of the item when it was last installed or updated. */
	readonly recorded: RecordedItem | null;
	/** Of the page that holds the item, as the plan read it, for the write to save over. */
	readonly revisionId: number | null;
	/**
	 * Of a Subject or Schema to remove, what needs it while that stays, as `neededAs` names them: the Subjects with a
	 * relation to the Subject, a Dependent Subject by its Host Subject; or the Subjects that use the Schema, or whose
	 * Dependent Subjects do, and the Schemas with a relation property to it.
	 */
	readonly neededBy: readonly string[];
}

/**
 * Whether installing the bundle would leave it holding nothing on this wiki: every item of its file is in conflict.
 */
export function installsNothing( plan: InstallPlan ): boolean {
	const fileItems = plan.items.filter( ( item ) => item.upstreamRecord !== null );
	return fileItems.length > 0 && fileItems.every( ( item ) => item.status === 'conflict' );
}

/**
 * Whether the preview ticks the item to begin with: what the wiki does not have, what only the bundle changed, and
 * what uninstalling removes that the wiki did not change.
 */
export function selectedByDefault( item: InstallItem ): boolean {
	return item.status === 'new' || item.status === 'changed-upstream' || ( item.status === 'unchanged' && item.action === 'remove' );
}

export function defaultChoice( plan: InstallPlan ): Set<string> {
	return new Set( plan.items.filter( selectedByDefault ).map( ( item ) => item.id ) );
}

interface PlannedItems {
	readonly bundleName: string;
	/** Where the bundle was read from: its URL, or FILE_SOURCE. */
	readonly source: string;
	readonly items: readonly InstallItem[];
}

/**
 * Installing a file the wiki has not installed, updating an installed bundle to a file, or uninstalling one.
 */
export type InstallPlan =
	| PlannedItems & { readonly kind: 'install'; readonly bundle: ModelBundle; readonly record: null }
	| PlannedItems & { readonly kind: 'update'; readonly bundle: ModelBundle; readonly record: InstallRecord }
	| PlannedItems & { readonly kind: 'uninstall'; readonly record: InstallRecord };

/**
 * A plan of writing a file.
 */
export type FilePlan = Extract<InstallPlan, { readonly bundle: ModelBundle }>;

interface PlanContext {
	readonly reader: CurrentStateReader;
	readonly repository: DataModelRepository;
	readonly records: readonly InstallRecord[];
	readonly subjectFirst: boolean;
}

interface Upstream {
	readonly type: ItemType;
	readonly key: string;
	readonly content: ItemContent;
	readonly item: JsonObject;
	readonly hash: string;
}

/**
 * Plans bundles installed together, in the order given, which puts a bundle after those it requires: what an
 * earlier bundle provides counts as present for a later one, and belongs to the earlier one. The wiki is read
 * through the context's reader, which keeps what it read.
 */
export async function planInstalls( bundles: readonly BundleToInstall[], context: PlanContext ): Promise<InstallPlan[]> {
	const plans: InstallPlan[] = [];

	for ( const toInstall of bundles ) {
		plans.push( await planBundle( toInstall, context, [ ...plans ] ) );
	}

	return plans;
}

async function planBundle(
	{ bundle, name: bundleName, source }: BundleToInstall,
	context: PlanContext,
	earlier: readonly InstallPlan[],
): Promise<InstallPlan> {
	const record = context.records.find( ( installed ) => sameBundleName( installed.name, bundleName ) ) ?? null;
	const recorded = recordedItems( record );
	const declined = new Set( ( record?.declined ?? [] ).map( ( item ) => itemId( item.type, item.key ) ) );
	const owners = new Map( [ ...ownersOtherThan( context.records, record ), ...ownersIn( earlier ) ] );
	const upstream = upstreamItems( bundle );
	const removed = [ ...recorded.values() ].filter( ( item ) => !upstream.has( itemId( item.type, item.key ) ) );
	const dependents = dependentSubjects( bundle );

	const states = await context.reader.readAll( [
		...upstream.values(),
		...removed,
		...dependents.map( ( dependent ) => ( { type: 'subject' as const, key: dependent.id } ) ),
		...dependents.map( ( dependent ) => ( { type: 'schema' as const, key: dependent.schema } ) ),
	] );

	const fileItems = withDependentSchemasChecked( [ ...upstream.values() ].map( ( item ) => classifyUpstream(
		item,
		states,
		recorded.get( itemId( item.type, item.key ) ) ?? null,
		declined.has( itemId( item.type, item.key ) ),
		owners.get( itemId( item.type, item.key ) ) ?? null,
	) ), states, earlier );

	const bundleSubjects = withDependents( [
		...bundle.subjects.keys(),
		...[ ...recorded.values() ].filter( ( item ) => item.type === 'subject' ).map( ( item ) => item.key ),
	], states );
	const removedItems = await classifyRemoved( removed, states, bundleSubjects, context.repository );

	const items = await withPageTitles( [ ...fileItems, ...removedItems ].sort( byKey ), context );

	return record === null ?
		{ kind: 'install', bundle, bundleName, source, record, items } :
		{ kind: 'update', bundle, bundleName, source, record, items };
}

/**
 * Plans removing what the bundle created, then its install record. What this wiki changed since asks whether to
 * remove it. What other Subjects use, and what this wiki had before the bundle, stays as this wiki's own.
 */
export async function planUninstall(
	record: InstallRecord,
	context: Pick<PlanContext, 'reader' | 'repository'>,
): Promise<InstallPlan> {
	const states = await context.reader.readAll( record.items );
	const created = record.items.filter( ( item ) => item.created );
	const classified = await classifyRemoved( created, states, new Set(), context.repository );
	// Reading what points at a Schema means reading every Schema of the wiki, which only a Schema to remove needs.
	const removals = classified.some( ( item ) => item.type === 'schema' && item.action === 'remove' ) ?
		withSchemaPointers( classified, await schemaPointersOf( context.reader ) ) :
		classified;
	const found = record.items
		.filter( ( item ) => !item.created && isPresent( item, states ) )
		.map( ( item ) => removedItem( item, states, mw.msg( 'neowiki-bundle-stays-found' ) ) );

	return {
		kind: 'uninstall',
		bundleName: record.name,
		source: record.source,
		record,
		items: [ ...removals.map( ( item ) => uninstallItem( item, states ) ), ...found ].sort( byKey ),
	};
}

/**
 * A removal as uninstalling makes it, which tells apart what this wiki changed.
 */
function uninstallItem( item: InstallItem, states: Map<string, CurrentState> ): InstallItem {
	if ( item.action === null || item.recorded === null ) {
		return item;
	}

	const state = states.get( item.id ) as CurrentState;

	if ( state.hash === recordedHash( item.recorded ) ) {
		return { ...item, status: 'unchanged' };
	}

	return { ...item, status: 'changed-here', ...recordedVersions( state, item.recorded ) };
}

/**
 * The wiki's version and the one the bundle created. A Subject's record holds a hash alone, which shows nothing.
 */
function recordedVersions( state: CurrentState, recorded: RecordedItem ): Pick<InstallItem, 'versionHere' | 'versionUpstream'> {
	if ( recorded.type === 'subject' || state.item === null ) {
		return { versionHere: null, versionUpstream: null };
	}

	return { versionHere: itemText( state.item ), versionUpstream: itemText( pageItem( recorded.type, recorded.item ) ) };
}

/**
 * Within each type, items are written in the order of their names, or of their IDs.
 */
function byKey( a: InstallItem, b: InstallItem ): number {
	return a.key.localeCompare( b.key );
}

function upstreamItems( bundle: ModelBundle ): Map<string, Upstream> {
	const items = [
		...[ ...bundle.schemas ].map( ( [ key, json ] ) => upstreamItem( key, { type: 'schema', json }, pageItem( 'schema', json ) ) ),
		...[ ...bundle.layouts ].map( ( [ key, json ] ) => upstreamItem( key, { type: 'layout', json }, pageItem( 'layout', json ) ) ),
		...[ ...bundle.mappings ].map( ( [ key, json ] ) => upstreamItem( key, { type: 'mapping', json }, pageItem( 'mapping', json ) ) ),
		...[ ...bundle.subjects ].map( ( [ key, entry ] ) => upstreamItem( key, { type: 'subject', entry }, subjectItem( entry ) ) ),
	];

	return new Map( items.map( ( item ) => [ itemId( item.type, item.key ), item ] ) );
}

function upstreamItem( key: string, content: ItemContent, item: JsonObject ): Upstream {
	return { type: content.type, key, content, item, hash: itemHash( item ) };
}

/**
 * With the mark of an item the bundle created, as recorded: writing it may create it.
 */
function recordOf( upstream: Upstream, recorded: RecordedItem | null ): RecordedItem {
	const created = recorded?.created ?? false;

	if ( upstream.content.type === 'subject' ) {
		const { label, schema } = upstream.content.entry;
		return { type: 'subject', key: upstream.key, hash: upstream.hash, label, schema, created };
	}

	return { type: upstream.content.type, key: upstream.key, item: upstream.item, created };
}

function ownersOtherThan( records: readonly InstallRecord[], own: InstallRecord | null ): Map<string, string> {
	return new Map( records
		.filter( ( record ) => record !== own )
		.flatMap( ( record ) => record.items.map( ( item ) => [ itemId( item.type, item.key ), record.name ] as const ) ) );
}

function ownersIn( plans: readonly InstallPlan[] ): Map<string, string> {
	return new Map( plans.flatMap( ( plan ) => plan.items
		.filter( ( item ) => item.content !== null )
		.map( ( item ) => [ item.id, plan.bundleName ] as const ) ) );
}

function dependentSubjects( bundle: ModelBundle ): DependentSubjectEntry[] {
	return [ ...bundle.subjects.values() ].flatMap( ( entry ) => entry.dependentSubjects );
}

function classifyUpstream(
	upstream: Upstream,
	states: Map<string, CurrentState>,
	recorded: RecordedItem | null,
	declined: boolean,
	owner: string | null,
): InstallItem {
	const state = states.get( itemId( upstream.type, upstream.key ) ) as CurrentState;
	const item = {
		...baseItem( upstream.type, upstream.key, upstreamName( upstream ), upstreamSchema( upstream ) ),
		content: upstream.content,
		upstreamRecord: recordOf( upstream, recorded ),
		recorded,
		revisionId: state.revisionId,
		...versions( state, upstream ),
	};
	const reason = conflictOf( upstream, state, states, owner );

	if ( reason !== null ) {
		return { ...item, status: 'conflict', reason };
	}

	return { ...item, ...comparison( state.hash, upstream.hash, recorded === null ? null : recordedHash( recorded ), declined ) };
}

type Comparison = Pick<InstallItem, 'status' | 'action'>;

function comparison( here: string | null, upstream: string, recorded: string | null, declined: boolean ): Comparison {
	if ( recorded === null ) {
		if ( here === null ) {
			return declined ?
				{ status: 'declined', action: 'create' } :
				{ status: 'new', action: 'create' };
		}

		return here === upstream ?
			{ status: 'unchanged', action: null } :
			{ status: 'differs', action: 'replace' };
	}

	if ( upstream === recorded ) {
		if ( here === null ) {
			return { status: 'deleted-here', action: null };
		}

		return here === recorded ?
			{ status: 'unchanged', action: null } :
			{ status: 'changed-here', action: null };
	}

	if ( here === null ) {
		return { status: 'deleted-here', action: 'create' };
	}

	if ( here === upstream ) {
		return { status: 'unchanged', action: null };
	}

	return here === recorded ?
		{ status: 'changed-upstream', action: 'replace' } :
		{ status: 'changed-both', action: 'replace' };
}

function conflictOf(
	upstream: Upstream,
	state: CurrentState,
	states: Map<string, CurrentState>,
	owner: string | null,
): string | null {
	if ( state.error !== null ) {
		return mw.msg( 'neowiki-bundle-conflict-unreadable', state.error );
	}

	if ( owner !== null ) {
		return mw.msg( 'neowiki-bundle-conflict-owned', owner );
	}

	if ( upstream.type === 'schema' && state.item !== null &&
		subjectsAreDependent( state.item ) !== subjectsAreDependent( upstream.item ) ) {
		return mw.msg( 'neowiki-bundle-conflict-dependence' );
	}

	if ( upstream.content.type === 'subject' ) {
		return subjectConflictOf( upstream.key, upstream.content.entry, state, states );
	}

	return null;
}

/**
 * A replace keeps a Subject's Schema whatever it is sent, and a write refuses a Dependent Subject ID that
 * another Subject holds.
 */
function subjectConflictOf(
	id: string,
	entry: SubjectEntry,
	state: CurrentState,
	states: Map<string, CurrentState>,
): string | null {
	if ( state.item !== null && !sameSchema( state.schema, entry.schema ) ) {
		return mw.msg( 'neowiki-bundle-conflict-subject-schema', state.schema ?? '' );
	}

	if ( state.item !== null && state.hostRootId !== null ) {
		return mw.msg( 'neowiki-bundle-conflict-id-in-use', id );
	}

	for ( const dependent of entry.dependentSubjects ) {
		const dependentState = states.get( itemId( 'subject', dependent.id ) ) as CurrentState;

		if ( dependentState.error !== null ) {
			return mw.msg( 'neowiki-bundle-conflict-unreadable', dependentState.error );
		}

		const heldByThisSubject = dependentState.hostRootId === id && sameSchema( dependentState.schema, dependent.schema );

		if ( dependentState.item !== null && !heldByThisSubject ) {
			return mw.msg( 'neowiki-bundle-conflict-id-in-use', dependent.id );
		}
	}

	return null;
}

/**
 * The wiki refuses a Dependent Subject whose Schema it does not have as one of Dependent Subjects, so a
 * Subject to write with one is in conflict, unless the install, or an earlier bundle of it, creates that Schema.
 */
function withDependentSchemasChecked(
	items: InstallItem[],
	states: Map<string, CurrentState>,
	earlier: readonly InstallPlan[],
): InstallItem[] {
	const created = new Set( [ ...earlier.flatMap( ( plan ) => plan.items ), ...items ]
		.filter( ( item ) => item.action === 'create' && item.content?.type === 'schema' && subjectsAreDependent( item.content.json ) )
		.map( ( item ) => item.key ) );
	const isAvailable = ( schema: string ): boolean => {
		const here = states.get( itemId( 'schema', schema ) )?.item ?? null;
		return created.has( schema ) || ( here !== null && subjectsAreDependent( here ) );
	};

	return items.map( ( item ) => {
		const missing = item.action !== null && item.content?.type === 'subject' ?
			item.content.entry.dependentSubjects.find( ( dependent ) => !isAvailable( dependent.schema ) ) :
			undefined;

		return missing === undefined ? item : {
			...item,
			status: 'conflict',
			action: null,
			reason: mw.msg( 'neowiki-bundle-conflict-dependent-schema', missing.schema ),
		};
	} );
}

function sameSchema( a: string | null, b: string ): boolean {
	return a !== null && normalizeSchemaName( a ) === normalizeSchemaName( b );
}

/**
 * A Subject or Schema stays while something that stays needs it, but for Subjects pointing at it that are among
 * `notBlocking`, and a Schema while Subjects outside those removed use it.
 */
async function classifyRemoved(
	removed: readonly RecordedItem[],
	states: Map<string, CurrentState>,
	notBlocking: ReadonlySet<string>,
	repository: DataModelRepository,
): Promise<InstallItem[]> {
	const present = removed.filter( ( item ) => isPresent( item, states ) );
	const readableSubjects = present
		.filter( ( item ) => item.type === 'subject' && states.get( itemId( item.type, item.key ) )?.item !== null )
		.map( ( item ) => item.key );
	const hosts = hostsOf( readableSubjects, states );
	const users = schemaUsers( readableSubjects, states );
	const removable = withDependents( readableSubjects, states );

	const items = await mapConcurrently( present, async ( item ): Promise<InstallItem> => {
		if ( item.type === 'subject' ) {
			const referencing = await repository.getReferencingSubjectIds( item.key );

			return {
				...removedItem( item, states, referencing.truncated ? mw.msg( 'neowiki-bundle-remove-blocked-referenced' ) : null ),
				neededBy: referencing.ids
					.map( ( id ) => hosts.get( id ) ?? id )
					.filter( ( id ) => !notBlocking.has( id ) )
					.map( ( id ) => itemId( 'subject', id ) ),
			};
		}

		if ( item.type === 'schema' ) {
			const used = await repository.hasSubjectsOutside( item.key, removable );

			return {
				...removedItem( item, states, used ? mw.msg( 'neowiki-bundle-remove-blocked-used' ) : null ),
				neededBy: users.get( normalizeSchemaName( item.key ) ) ?? [],
			};
		}

		return removedItem( item, states, null );
	} );

	return withNeededKept( items );
}

/**
 * Whether the wiki has the item, or could not tell.
 */
function isPresent( item: RecordedItem, states: Map<string, CurrentState> ): boolean {
	const state = states.get( itemId( item.type, item.key ) ) as CurrentState;
	return state.item !== null || state.error !== null;
}

/**
 * Dependent Subjects go with their Host Subject, as the wiki holds them.
 */
function withDependents( ids: readonly string[], states: Map<string, CurrentState> ): Set<string> {
	return new Set( ids.flatMap( ( id ) => [ id, ...dependentIdsOf( states.get( itemId( 'subject', id ) ) ) ] ) );
}

function dependentsOf( state: CurrentState | undefined ): { id: string; schema: string }[] {
	const dependents = state?.item?.dependentSubjects;
	return Array.isArray( dependents ) ? dependents as { id: string; schema: string }[] : [];
}

function dependentIdsOf( state: CurrentState | undefined ): string[] {
	return dependentsOf( state ).map( ( dependent ) => dependent.id );
}

function hostsOf( hostIds: readonly string[], states: Map<string, CurrentState> ): Map<string, string> {
	return new Map( hostIds.flatMap( ( host ) => dependentIdsOf( states.get( itemId( 'subject', host ) ) ).map( ( dependent ): [ string, string ] => [ dependent, host ] ) ) );
}

/**
 * By normalised Schema name, the Subjects that use the Schema, or whose Dependent Subjects do, as `neededAs` names them.
 */
function schemaUsers( subjectIds: readonly string[], states: Map<string, CurrentState> ): Map<string, string[]> {
	const users = new Map<string, string[]>();

	for ( const id of subjectIds ) {
		const state = states.get( itemId( 'subject', id ) );

		for ( const schema of [ state?.schema ?? null, ...dependentsOf( state ).map( ( dependent ) => dependent.schema ) ] ) {
			if ( schema !== null ) {
				const name = normalizeSchemaName( schema );
				users.set( name, [ ...users.get( name ) ?? [], itemId( 'subject', id ) ] );
			}
		}
	}

	return users;
}

/**
 * How `neededBy` names an item: Schemas by their normalised names, as relations name them.
 */
export function neededAs( item: InstallItem ): string {
	return itemId( item.type, item.type === 'schema' ? normalizeSchemaName( item.key ) : item.key );
}

/**
 * Of the items that would go, those that stay because something that stays needs them, through any number of items,
 * each by its ID with what needs it: an item goes only with everything that needs it.
 */
export function neededByStaying( items: readonly InstallItem[], isGoing: ( item: InstallItem ) => boolean ): Map<string, string> {
	const going = new Map( items.filter( isGoing ).map( ( item ) => [ neededAs( item ), item ] ) );
	const needers = new Map<string, string>();
	let found: boolean;

	do {
		found = false;

		for ( const [ name, item ] of going ) {
			const needer = item.neededBy.find( ( other ) => !going.has( other ) );

			if ( needer !== undefined ) {
				needers.set( item.id, needer );
				going.delete( name );
				found = true;
			}
		}
	} while ( found );

	return needers;
}

function withNeededKept( items: InstallItem[] ): InstallItem[] {
	const needers = neededByStaying( items, ( item ) => item.action === 'remove' );

	return items.map( ( item ) => {
		const needer = needers.get( item.id );
		return needer === undefined ? item : { ...item, action: null, reason: neededReason( item, needer ) };
	} );
}

/**
 * Why an item stays while what needs it, as `neededAs` names it, stays.
 */
export function neededReason( item: InstallItem, needer: string ): string {
	if ( needer.startsWith( itemId( 'schema', '' ) ) ) {
		return mw.msg( 'neowiki-bundle-remove-blocked-pointed-at' );
	}

	return mw.msg( item.type === 'schema' ? 'neowiki-bundle-remove-blocked-used' : 'neowiki-bundle-remove-blocked-referenced' );
}

/**
 * The items with the Schemas that point at a Schema among what needs it, and what they keep. More that needs an item
 * only keeps more, so this ends where classifying with them in the first place would.
 */
function withSchemaPointers( items: InstallItem[], pointers: Map<string, string[]> ): InstallItem[] {
	return withNeededKept( items.map( ( item ) => item.type === 'schema' ?
		{ ...item, neededBy: [ ...item.neededBy, ...( pointers.get( normalizeSchemaName( item.key ) ) ?? [] ).map( ( pointer ) => itemId( 'schema', pointer ) ) ] } :
		item ) );
}

/**
 * For each Schema of this wiki, by its normalised name, the normalised names of the Schemas whose relation properties
 * point at it.
 */
async function schemaPointersOf( reader: CurrentStateReader ): Promise<Map<string, string[]>> {
	const names = [ ...( await reader.getNames() ).get( 'schema' ) ?? [] ];
	const states = await reader.readAll( names.map( ( key ) => ( { type: 'schema' as const, key } ) ) );
	const pointers = new Map<string, string[]>();

	for ( const name of names ) {
		const schema = states.get( itemId( 'schema', name ) )?.item ?? null;

		for ( const target of schema === null ? [] : relationTargets( schema ) ) {
			const pointing = pointers.get( target ) ?? [];
			pointing.push( normalizeSchemaName( name ) );
			pointers.set( target, pointing );
		}
	}

	return pointers;
}

function removedItem( recorded: RecordedItem, states: Map<string, CurrentState>, blocker: string | null ): InstallItem {
	const state = states.get( itemId( recorded.type, recorded.key ) ) as CurrentState;
	const reason = state.error !== null ? mw.msg( 'neowiki-bundle-remove-blocked-unreadable', state.error ) : blocker;

	return {
		...baseItem(
			recorded.type,
			recorded.key,
			recorded.type === 'subject' ? state.label ?? recorded.label : recorded.key,
			recorded.type === 'subject' ? state.schema ?? recorded.schema : null,
		),
		status: 'removed-upstream',
		action: reason === null ? 'remove' : null,
		reason,
		upstreamRecord: null,
		recorded,
	};
}

function baseItem( type: ItemType, key: string, name: string | null, schema: string | null ): InstallItem {
	return {
		id: itemId( type, key ),
		type,
		key,
		name,
		schema,
		status: 'unchanged',
		action: null,
		reason: null,
		pageTitle: null,
		pageTitleTaken: false,
		versionHere: null,
		versionUpstream: null,
		content: null,
		upstreamRecord: null,
		recorded: null,
		revisionId: null,
		neededBy: [],
	};
}

function upstreamName( upstream: Upstream ): string | null {
	return upstream.content.type === 'subject' ?
		upstream.content.entry.label ?? upstream.content.entry.pageTitle :
		upstream.key;
}

function upstreamSchema( upstream: Upstream ): string | null {
	return upstream.content.type === 'subject' ? upstream.content.entry.schema : null;
}

function versions( state: CurrentState, upstream: Upstream ): Pick<InstallItem, 'versionHere' | 'versionUpstream'> {
	if ( state.item === null || state.hash === upstream.hash ) {
		return { versionHere: null, versionUpstream: null };
	}

	return { versionHere: itemText( state.item ), versionUpstream: itemText( upstream.item ) };
}

/**
 * On a page-first wiki a new Subject's page takes the title the file names, else its label, else its ID.
 * A title that is taken would fail the create, so the page takes the Subject's ID instead.
 */
async function withPageTitles( items: InstallItem[], context: PlanContext ): Promise<InstallItem[]> {
	if ( context.subjectFirst ) {
		return items;
	}

	const wanted = new Map( items.flatMap( ( item ) => {
		const title = item.action === 'create' && item.content?.type === 'subject' ?
			item.content.entry.pageTitle ?? item.content.entry.label :
			null;
		return title === null ? [] : [ [ item.id, title ] as const ];
	} ) );

	const unavailable = await context.repository.getUnavailablePageTitles( [ ...new Set( wanted.values() ) ] );

	return items.map( ( item ) => {
		const title = wanted.get( item.id );

		if ( title === undefined || item.content?.type !== 'subject' ) {
			return item;
		}

		return unavailable.has( title ) ?
			{ ...item, pageTitle: item.key, pageTitleTaken: true } :
			{ ...item, pageTitle: item.content.entry.pageTitle };
	} );
}
