import { ITEM_TYPES, type ItemType } from '../application/ModelBundle';
import { type InstallItem, type InstallPlan, type InstallStatus, selectedByDefault } from '../application/installPlan';
import type { InstallOutcome, ItemOutcome } from '../application/installRun';
import { generatedSubjectName } from '@/presentation/subjectDisplayName';

export const TYPE_HEADINGS = {
	schema: 'neowiki-bundle-type-schema',
	layout: 'neowiki-bundle-type-layout',
	mapping: 'neowiki-bundle-type-mapping',
	subject: 'neowiki-bundle-type-subject',
} as const;

interface GroupedItem {
	readonly type: ItemType;
	readonly key: string;
	/** Null for a Subject with neither a label nor a page title. */
	readonly name: string | null;
	readonly schema: string | null;
}

export interface ItemGroup<T> {
	/** Null for the group of Schemas, Layouts or Mappings. */
	readonly schema: string | null;
	readonly items: readonly T[];
}

interface ItemSection<G> {
	readonly type: ItemType;
	readonly groups: readonly G[];
}

export function itemName( item: GroupedItem ): string {
	return item.name ?? generatedSubjectName( item.key );
}

const KINDS = {
	schema: 'neowiki-bundle-kind-schema',
	layout: 'neowiki-bundle-kind-layout',
	mapping: 'neowiki-bundle-kind-mapping',
	subject: 'neowiki-bundle-kind-subject',
} as const;

/**
 * What the item is: its type, and a Subject's Schema.
 */
export function itemKind( item: GroupedItem ): string {
	if ( item.type === 'subject' && item.schema !== null && item.schema !== '' ) {
		return mw.msg( 'neowiki-bundle-kind-subject-of', item.schema );
	}

	// Messages used here:
	// * neowiki-bundle-kind-schema
	// * neowiki-bundle-kind-layout
	// * neowiki-bundle-kind-mapping
	// * neowiki-bundle-kind-subject
	return mw.msg( KINDS[ item.type ] );
}

/**
 * The items in one list, in the order of {@link itemSections}.
 */
export function inListOrder<T extends GroupedItem>( items: readonly T[] ): T[] {
	return itemSections( items ).flatMap( sectionItems );
}

export function sectionItems<T>( section: ItemSection<ItemGroup<T>> ): T[] {
	return section.groups.flatMap( ( group ) => [ ...group.items ] );
}

/**
 * The items by type, in the order they are written, and Subjects by Schema, each group by name.
 */
export function itemSections<T extends GroupedItem>( items: readonly T[] ): ItemSection<ItemGroup<T>>[] {
	return ITEM_TYPES
		.map( ( type ) => ( { type, groups: groupsOf( type, items.filter( ( item ) => item.type === type ) ) } ) )
		.filter( ( section ) => section.groups.length > 0 );
}

function groupsOf<T extends GroupedItem>( type: ItemType, items: readonly T[] ): ItemGroup<T>[] {
	const sorted = [ ...items ].sort( ( a, b ) => byText( itemName( a ), itemName( b ) ) );

	if ( sorted.length === 0 ) {
		return [];
	}

	if ( type !== 'subject' ) {
		return [ { schema: null, items: sorted } ];
	}

	return [ ...new Set( sorted.map( ( item ) => item.schema ?? '' ) ) ]
		.sort( byText )
		.map( ( schema ) => ( { schema, items: sorted.filter( ( item ) => ( item.schema ?? '' ) === schema ) } ) );
}

function byText( a: string, b: string ): number {
	return a.localeCompare( b );
}

/**
 * Whether installing leaves the item to the user: it asks a choice, or it cannot be installed.
 */
export function needsDecision( item: InstallItem ): boolean {
	return item.status === 'conflict' || item.status === 'removed-upstream' || ( item.action !== null && !selectedByDefault( item ) );
}

/**
 * The status every item has, which their rows then leave out: new when all are, unchanged when installing changes
 * none. Null otherwise.
 */
export function commonStatus( items: readonly InstallItem[] ): InstallStatus | null {
	if ( items.every( ( item ) => item.status === 'new' ) ) {
		return 'new';
	}

	return items.every( leftAsItIs ) ? 'unchanged' : null;
}

function leftAsItIs( item: InstallItem ): boolean {
	return item.status !== 'new' && item.status !== 'changed-upstream' && !needsDecision( item );
}

/**
 * Whether the preview asks what to do with the item: leave it as it is, or write it.
 */
export function asksChoice( item: InstallItem ): boolean {
	return item.action !== null && needsDecision( item );
}

/**
 * Whether an item that asks a choice is chosen between this wiki's version and the bundle's.
 */
function choosesVersion( item: InstallItem ): boolean {
	return item.status === 'changed-both' || item.status === 'differs';
}

export interface ChoiceOption {
	/** Whether choosing it writes the item. */
	readonly write: boolean;
	/** Above the text: the version it keeps. */
	readonly caption: string | null;
	readonly text: string;
	/** Below the text. */
	readonly note: string | null;
}

/**
 * The two choices of an item that asks one: leaving it, then writing it.
 */
export function choiceOptions( item: InstallItem, plan: InstallPlan ): [ ChoiceOption, ChoiceOption ] {
	if ( choosesVersion( item ) ) {
		const name = itemName( item );

		return [
			{ write: false, caption: mw.msg( 'neowiki-bundle-choice-here' ), text: mw.msg( 'neowiki-bundle-choice-keep', name ), note: null },
			{ write: true, caption: upstreamCaption( plan ), text: mw.msg( 'neowiki-bundle-choice-replace', name ), note: null },
		];
	}

	if ( item.action === 'remove' ) {
		return [
			{ write: false, caption: null, text: mw.msg( 'neowiki-bundle-choice-own' ), note: mw.msg( 'neowiki-bundle-choice-own-note' ) },
			{ write: true, caption: null, text: mw.msg( 'neowiki-bundle-choice-remove' ), note: mw.msg( 'neowiki-bundle-choice-remove-note' ) },
		];
	}

	if ( item.status === 'deleted-here' ) {
		return [
			{ write: false, caption: null, text: mw.msg( 'neowiki-bundle-choice-keep-deleted' ), note: null },
			{ write: true, caption: null, text: mw.msg( 'neowiki-bundle-choice-restore' ), note: null },
		];
	}

	return [
		{ write: false, caption: null, text: mw.msg( 'neowiki-bundle-choice-leave-out' ), note: null },
		{ write: true, caption: null, text: mw.msg( 'neowiki-bundle-choice-install' ), note: null },
	];
}

/**
 * The bundle's side of a choice: its version, or the bundle when it has none.
 */
export function upstreamCaption( plan: InstallPlan ): string {
	const version = plan.bundle.metadata?.version ?? '';
	return version === '' ? mw.msg( 'neowiki-bundle-choice-bundle' ) : mw.msg( 'neowiki-bundle-choice-version', version );
}

export function installStatusText( item: InstallItem ): string {
	if ( item.status === 'conflict' ) {
		return mw.msg( 'neowiki-bundle-status-conflict', item.reason ?? '' );
	}

	if ( item.status === 'removed-upstream' ) {
		return item.reason ?? mw.msg( 'neowiki-bundle-status-removed-upstream' );
	}

	if ( item.status === 'deleted-here' && item.action === 'create' ) {
		return mw.msg( 'neowiki-bundle-status-deleted-here-changed-upstream' );
	}

	// Messages used here:
	// * neowiki-bundle-status-new
	// * neowiki-bundle-status-declined
	// * neowiki-bundle-status-unchanged
	// * neowiki-bundle-status-differs
	// * neowiki-bundle-status-changed-upstream
	// * neowiki-bundle-status-changed-both
	// * neowiki-bundle-status-changed-here
	// * neowiki-bundle-status-deleted-here
	return mw.msg( `neowiki-bundle-status-${ item.status }` );
}

/**
 * What a row of the preview says besides its status, each on a line of its own.
 */
export function installNotes( item: InstallItem ): string[] {
	return item.pageTitleTaken ? [ mw.msg( 'neowiki-bundle-page-title-taken', item.pageTitle ?? '' ) ] : [];
}

/**
 * Names the bundles that require the one named, which they install it with; null when none does.
 */
export function requiredByText( requiredBy: ReadonlyMap<string, readonly string[]>, bundleName: string ): string | null {
	const requirers = requiredBy.get( bundleName ) ?? [];
	return requirers.length === 0 ? null : mw.msg( 'neowiki-bundle-required-by', mw.language.listToText( [ ...requirers ] ) );
}

interface ResultLine {
	readonly type: 'success' | 'warning' | 'error';
	readonly text: string;
	/** How many items were not written; null when all were. */
	readonly note: string | null;
}

/**
 * What an install or update came to, on one line, as "Installed model bundle Vocabularies: 2 items created". When
 * the bundle could not be recorded as installed, the line says that instead.
 */
export function resultLine( plan: InstallPlan, outcome: InstallOutcome ): ResultLine {
	const failed = outcome.items.filter( ( item ) => item.result === 'failed' ).length;
	const note = failed === 0 ? null : mw.msg( 'neowiki-bundle-not-written', failed );

	if ( !outcome.record.saved ) {
		return { type: 'error', text: mw.msg( 'neowiki-bundle-record-failed', plan.bundleName, outcome.record.reason ), note };
	}

	return {
		type: failed === 0 ? 'success' : 'warning',
		text: doneText( plan, plan.bundleName ) + mw.msg( 'colon-separator' ) + writtenCounts( outcome.items ),
		note,
	};
}

const WRITTEN_COUNTS = {
	created: 'neowiki-bundle-count-created',
	replaced: 'neowiki-bundle-count-replaced',
	removed: 'neowiki-bundle-count-removed',
} as const;

function writtenCounts( outcomes: readonly ItemOutcome[] ): string {
	const counts = ( [ 'created', 'replaced', 'removed' ] as const )
		.map( ( result ) => [ result, outcomes.filter( ( outcome ) => outcome.result === result ).length ] as const )
		.filter( ( [ , count ] ) => count > 0 )
		// Messages used here:
		// * neowiki-bundle-count-created
		// * neowiki-bundle-count-replaced
		// * neowiki-bundle-count-removed
		.map( ( [ result, count ] ) => mw.msg( WRITTEN_COUNTS[ result ], count ) );

	return counts.length === 0 ? mw.msg( 'neowiki-bundle-count-nothing' ) : counts.join( mw.msg( 'comma-separator' ) );
}

function doneText( plan: InstallPlan, bundleName: string ): string {
	if ( plan.record === null ) {
		return mw.msg( 'neowiki-bundle-installed', bundleName );
	}

	const version = plan.bundle.metadata?.version ?? '';

	return version === '' ?
		mw.msg( 'neowiki-bundle-updated-unversioned', bundleName ) :
		mw.msg( 'neowiki-bundle-updated', bundleName, version );
}
