<template>
	<div class="ext-neowiki-bundle-plans">
		<section
			v-for="( plan, index ) in plans"
			:key="plan.bundleName"
			class="ext-neowiki-bundle-plans__bundle"
		>
			<InstallResults
				v-if="outcomes !== null"
				:plan="plan"
				:outcome="outcomes[ index ]"
			/>
			<template v-else>
				<!-- The page names a bundle installed alone. -->
				<div
					v-if="plans.length > 1"
					class="ext-neowiki-bundle-plans__summary"
				>
					<strong>{{ plan.bundleName }}</strong>{{ versionText( plan ) }}
					<span
						v-if="requiredText( plan ) !== null"
						class="ext-neowiki-bundle-plans__required"
					>{{ requiredText( plan ) }}</span>
				</div>
				<CdxMessage
					v-if="changesNothing( plan ) && !installsNothing( plan )"
					class="ext-neowiki-bundle-plans__message"
				>
					{{ $i18n( 'neowiki-bundle-up-to-date', plan.bundleName ).text() }}
				</CdxMessage>
				<CdxMessage
					v-if="!isExpanded( index ) && blockedOf( plan ).length > 0"
					class="ext-neowiki-bundle-plans__message"
					:type="installsNothing( plan ) ? 'error' : 'warning'"
				>
					<p v-if="installsNothing( plan )">
						<strong>{{ $i18n( 'neowiki-bundle-installs-nothing', plan.bundleName ).text() }}</strong>
					</p>
					<ul class="ext-neowiki-bundle-plans__blocked">
						<li
							v-for="item in blockedOf( plan )"
							:key="item.id"
						>
							<span class="ext-neowiki-bundle-plans__blocked-name">{{ itemName( item ) }}</span>
							<span class="ext-neowiki-bundle-plans__blocked-kind">{{ itemKind( item ) }}</span>
							<span class="ext-neowiki-bundle-plans__blocked-reason">{{ installStatusText( item ) }}</span>
						</li>
					</ul>
				</CdxMessage>
				<div
					v-if="!isExpanded( index ) && plan.items.some( asksChoice )"
					class="ext-neowiki-bundle-plans__header"
				>
					<h3 class="ext-neowiki-bundle-plans__heading">
						{{ $i18n( 'neowiki-bundle-decisions-heading' ).text() }}
					</h3>
					<div
						v-if="versionChoices( plan ).length > 1"
						class="ext-neowiki-bundle-plans__choose-all"
					>
						<span>{{ $i18n( 'neowiki-bundle-choose-all' ).text() }}</span>
						<CdxButton
							action="progressive"
							weight="quiet"
							:disabled="disabled"
							@click="decideAll( index, false )"
						>
							{{ $i18n( 'neowiki-bundle-choose-all-here' ).text() }}
						</CdxButton>
						<CdxButton
							action="progressive"
							weight="quiet"
							:disabled="disabled"
							@click="decideAll( index, true )"
						>
							{{ useUpstreamText( plan ) }}
						</CdxButton>
					</div>
				</div>
				<BundlePreview
					:model-value="modelValue[ index ]"
					:decided="decided[ index ]"
					:plan="plan"
					:disabled="disabled"
					:expanded="isExpanded( index )"
					@update:model-value="setChosen( index, $event )"
					@update:decided="setDecided( index, $event )"
				/>
				<CdxButton
					v-if="plan.record === null && !isExpanded( index ) && !installsNothing( plan )"
					class="ext-neowiki-bundle-plans__choose"
					action="progressive"
					weight="quiet"
					:disabled="disabled"
					@click="expand( index, $event )"
				>
					{{ $i18n( 'neowiki-bundle-choose-items' ).text() }}
				</CdxButton>
			</template>
		</section>
	</div>
</template>

<script setup lang="ts">
import { nextTick, reactive } from 'vue';
import { CdxButton, CdxMessage } from '@wikimedia/codex';
import { type InstallItem, type InstallPlan, installsNothing } from '../application/installPlan.ts';
import { changesNothing, type InstallOutcome } from '../application/installRun.ts';
import {
	asksChoice,
	choosesVersion,
	inListOrder,
	installStatusText,
	itemKind,
	itemName,
	needsDecision
} from '../presentation/bundleItems.ts';
import BundlePreview from './BundlePreview.vue';
import InstallResults from './InstallResults.vue';

const props = defineProps<{
	/** One for each bundle, in the order they are installed. */
	plans: readonly InstallPlan[];
	/** Once they ran: one for each plan. */
	outcomes: readonly InstallOutcome[] | null;
	/** What is ticked, for each plan. */
	modelValue: readonly Set<string>[];
	/** For each plan, the items that ask a choice and were given one. */
	decided: readonly Set<string>[];
	/** The names of the bundles that pulled each bundle in, by its name; none for those chosen. */
	requiredBy: ReadonlyMap<string, readonly string[]>;
	disabled: boolean;
}>();

const emit = defineEmits<{
	'update:modelValue': [ chosen: Set<string>[] ];
	'update:decided': [ decided: Set<string>[] ];
}>();

// By position: the installs whose items are all shown, to choose from. What asks a choice shows either way, and an
// update writes every change the bundle made.
const expanded = reactive( new Set<number>() );

function isExpanded( index: number ): boolean {
	return expanded.has( index );
}

/**
 * Shows every item of the plan, moving the focus from the button, which goes, to the first of them.
 */
async function expand( index: number, event: MouseEvent ): Promise<void> {
	const bundle = ( event.currentTarget as HTMLElement ).closest( '.ext-neowiki-bundle-plans__bundle' );
	expanded.add( index );
	await nextTick();
	bundle?.querySelector<HTMLElement>( '.ext-neowiki-bundle-preview input' )?.focus();
}

function versionText( plan: InstallPlan ): string {
	const version = plan.bundle.metadata?.version ?? '';
	return version === '' ? '' : ' ' + mw.msg( 'neowiki-bundle-version', version );
}

function requiredText( plan: InstallPlan ): string | null {
	const requirers = props.requiredBy.get( plan.bundleName ) ?? [];
	return requirers.length === 0 ? null : mw.msg( 'neowiki-bundle-required-by', mw.language.listToText( [ ...requirers ] ) );
}

function useUpstreamText( plan: InstallPlan ): string {
	const version = plan.bundle.metadata?.version ?? '';
	return version === '' ? mw.msg( 'neowiki-bundle-choose-all-bundle' ) : mw.msg( 'neowiki-bundle-choose-all-version', version );
}

/**
 * What the plan leaves as it is without asking, as it cannot write it.
 */
function blockedOf( plan: InstallPlan ): InstallItem[] {
	return inListOrder( plan.items.filter( ( item ) => needsDecision( item ) && !asksChoice( item ) ) );
}

function versionChoices( plan: InstallPlan ): InstallItem[] {
	return plan.items.filter( ( item ) => asksChoice( item ) && choosesVersion( item ) );
}

/**
 * Chooses this wiki's version, or the bundle's, of every item of the plan that asks which.
 */
function decideAll( index: number, write: boolean ): void {
	const ids = versionChoices( props.plans[ index ] ).map( ( item ) => item.id );
	const chosen = new Set( props.modelValue[ index ] );
	ids.forEach( ( id ) => write ? chosen.add( id ) : chosen.delete( id ) );

	setChosen( index, chosen );
	setDecided( index, new Set( [ ...props.decided[ index ], ...ids ] ) );
}

function setChosen( index: number, chosen: Set<string> ): void {
	emit( 'update:modelValue', props.modelValue.map( ( set, at ) => at === index ? chosen : set ) );
}

function setDecided( index: number, decided: Set<string> ): void {
	emit( 'update:decided', props.decided.map( ( set, at ) => at === index ? decided : set ) );
}
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-bundle-plans {
	&__bundle + &__bundle {
		margin-top: @spacing-75;
	}

	&__required {
		margin-inline-start: @spacing-50;
		color: @color-subtle;
	}

	&__header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		column-gap: @spacing-50;
	}

	& &__heading {
		.ext-neowiki-interface-heading();
	}

	&__summary + &__header {
		margin-top: @spacing-75;
	}

	&__message {
		margin-bottom: @spacing-100;
	}

	& &__blocked {
		margin: 0;
		padding: 0;
		list-style: none;

		li + li {
			margin-top: @spacing-50;
		}
	}

	&__blocked-name {
		font-weight: @font-weight-bold;
	}

	&__blocked-kind::before {
		content: '·';
		padding: 0 @spacing-25;
	}

	&__blocked-reason {
		display: block;
	}

	&__choose-all {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: @spacing-25;
		color: @color-subtle;
	}

	// Lines the quiet button's text up with the items above; Codex buttons reset their margins otherwise.
	& &__choose {
		margin-top: @spacing-50;
		margin-inline-start: -@spacing-75;
	}
}
</style>
