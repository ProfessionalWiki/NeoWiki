import { cdxIconTrash, type Icon } from '@wikimedia/codex-icons';
import type { ItemType } from '../application/ModelBundle';
import { changedSinceInstall, type DataModelItem } from '../application/bundleStatus';
import type { InstallItem, InstallPlan } from '../application/installPlan';
import { asksChoice, choosesItems, inListOrder, installNotes, needsDecision, upstreamCaption } from './bundleItems';
import { subjectPageUrl } from '@/presentation/subjectPageUrl';

/**
 * A row of a table of items: the item, and what to know about it on this wiki.
 */
export interface ItemRow {
	readonly type: ItemType;
	readonly key: string;
	readonly name: string | null;
	readonly schema: string | null;
	/** Whether the wiki has a page of the item to link to. */
	readonly linked: boolean;
	readonly chip: StateChip | null;
	readonly notes: readonly string[];
	readonly changes: ItemVersions | null;
}

export interface StateChip {
	readonly text: string;
	readonly status: 'notice' | 'warning' | 'error';
	readonly icon: Icon | undefined;
}

/**
 * The wiki's version of an item and the bundle's, where they differ.
 */
export interface ItemVersions {
	readonly here: string;
	readonly upstream: string;
	/** What the bundle's version is called, beside this wiki's. */
	readonly upstreamCaption: string;
}

/**
 * A row of the table of what a plan leaves as this wiki has it.
 */
export type StayingRow = Pick<ItemRow, 'type' | 'key' | 'name' | 'schema' | 'linked'> & { readonly why: string };

const CONTENTS_CHIPS = {
	'changed-here': { message: 'neowiki-bundle-state-changed', status: 'warning', icon: undefined },
	'deleted-here': { message: 'neowiki-bundle-state-deleted', status: 'notice', icon: cdxIconTrash },
	unreadable: { message: 'neowiki-bundle-status-unreadable', status: 'error', icon: undefined },
} as const;

/**
 * A row of a bundle's contents, which marks what this wiki changed since the bundle wrote it.
 */
export function contentsRow( item: DataModelItem ): ItemRow {
	return {
		...identityOf( item ),
		linked: item.status !== 'deleted-here',
		chip: changedSinceInstall( item ) ? contentsChip( item.status ) : null,
		notes: [],
		changes: null,
	};
}

function contentsChip( status: keyof typeof CONTENTS_CHIPS ): StateChip {
	const chip = CONTENTS_CHIPS[ status ];

	// Messages used here:
	// * neowiki-bundle-state-changed
	// * neowiki-bundle-state-deleted
	// * neowiki-bundle-status-unreadable
	return { text: mw.msg( chip.message ), status: chip.status, icon: chip.icon };
}

/**
 * The rows of the items to tick in an install or an uninstall: what it may write.
 */
export function tickableRows( plan: InstallPlan ): ItemRow[] {
	return plan.items.filter( ( item ) => item.action !== null ).map( ( item ) => ( {
		...identityOf( item ),
		linked: item.status !== 'new',
		chip: planChip( item ),
		notes: installNotes( item ),
		changes: itemChanges( item, plan ),
	} ) );
}

// A ticked item needs no state: what is new is created, and what uninstalling finds as the bundle created it goes.
function planChip( item: InstallItem ): StateChip | null {
	if ( item.status === 'differs' ) {
		return { text: mw.msg( 'neowiki-bundle-state-differs' ), status: 'warning', icon: undefined };
	}

	return item.status === 'changed-here' ? contentsChip( 'changed-here' ) : null;
}

export function itemChanges( item: InstallItem, plan: InstallPlan ): ItemVersions | null {
	if ( item.versionHere === null || item.versionUpstream === null ) {
		return null;
	}

	return { here: item.versionHere, upstream: item.versionUpstream, upstreamCaption: upstreamCaption( plan ) };
}

/**
 * What the plan leaves as this wiki has it without asking: what an install or an uninstall may not write, and what
 * an update cannot. An update leaves much else as it is, which goes unlisted.
 */
export function stayingRows( plan: InstallPlan ): StayingRow[] {
	const staying = choosesItems( plan ) ?
		plan.items.filter( ( item ) => item.action === null ) :
		plan.items.filter( ( item ) => needsDecision( item ) && !asksChoice( item ) );

	// An item in conflict may be one the wiki lacks.
	return inListOrder( staying ).map( ( item ) => ( { ...identityOf( item ), linked: item.status !== 'conflict', why: whyItStays( item ) } ) );
}

// Only an item this wiki has as the bundle does stays without a reason.
function whyItStays( item: InstallItem ): string {
	return item.reason ?? mw.msg( 'neowiki-bundle-stays-unchanged' );
}

export function staysHeading( plan: InstallPlan ): string {
	return mw.msg( plan.kind === 'uninstall' ? 'neowiki-bundle-stays-heading-uninstall' : 'neowiki-bundle-stays-heading' );
}

const PAGE_PREFIXES: Record<Exclude<ItemType, 'subject'>, string> = {
	schema: 'Schema:',
	layout: 'Layout:',
	mapping: 'Mapping:',
};

export function itemPageUrl( item: { type: ItemType; key: string } ): string {
	return item.type === 'subject' ? subjectPageUrl( item.key ) : mw.util.getUrl( PAGE_PREFIXES[ item.type ] + item.key );
}

function identityOf( item: { type: ItemType; key: string; name: string | null; schema: string | null } ): Pick<ItemRow, 'type' | 'key' | 'name' | 'schema'> {
	return { type: item.type, key: item.key, name: item.name, schema: item.schema };
}
