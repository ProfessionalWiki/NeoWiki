<template>
	<div
		v-if="decisions.length > 0"
		class="ext-neowiki-item-decisions"
	>
		<div class="ext-neowiki-item-decisions__header">
			<component
				:is="`h${ headingLevel }`"
				class="ext-neowiki-item-decisions__heading"
			>
				{{ $i18n( 'neowiki-bundle-decisions-heading' ).text() }}
			</component>
			<div
				v-if="decisions.length > 1"
				class="ext-neowiki-item-decisions__choose-all"
				role="group"
				:aria-labelledby="chooseAllId"
			>
				<span :id="chooseAllId">{{ $i18n( 'neowiki-bundle-choose-all' ).text() }}</span>
				<CdxButtonGroup
					:buttons="chooseAllButtons"
					@click="choose( decisions.map( ( decision ) => decision.item ), $event === 'write' )"
				/>
			</div>
		</div>
		<div
			v-for="{ item, changes } in decisions"
			:key="item.id"
			class="ext-neowiki-item-decisions__decision"
		>
			<ItemChoice
				:options="choiceOptions( item, plan )"
				:chosen="decided.has( item.id ) ? modelValue.has( item.id ) : null"
				:name="`ext-neowiki-item-decisions-${ plan.bundleName }-${ item.id }`"
				@choose="choose( [ item ], $event )"
			>
				<span class="ext-neowiki-item-decisions__name">{{ itemName( item ) }}</span>
				<span class="ext-neowiki-item-decisions__kind">{{ itemKind( item ) }}</span>
				<span class="ext-neowiki-item-decisions__reason">{{ installStatusText( item ) }}</span>
				<span
					v-for="note in installNotes( item )"
					:key="note"
					class="ext-neowiki-item-decisions__note"
				>{{ note }}</span>
			</ItemChoice>
			<div
				v-if="changes !== null"
				class="ext-neowiki-item-decisions__changes"
			>
				<ItemChanges
					:title="itemName( item )"
					:changes="changes"
				/>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { type ButtonGroupItem, CdxButtonGroup, useGeneratedId } from '@wikimedia/codex';
import type { InstallItem, InstallPlan } from '../application/installPlan.ts';
import {
	asksChoice,
	choiceOptions,
	inListOrder,
	installNotes,
	installStatusText,
	itemKind,
	itemName,
	upstreamCaption
} from '../presentation/bundleItems.ts';
import { itemChanges } from '../presentation/itemRows.ts';
import ItemChanges from './ItemChanges.vue';
import ItemChoice from './ItemChoice.vue';

const props = defineProps<{
	plan: InstallPlan;
	modelValue: ReadonlySet<string>;
	/** The items that ask a choice and were given one. */
	decided: ReadonlySet<string>;
	/** Of the heading: one below the heading the decisions sit under. */
	headingLevel: 3 | 4;
}>();

const emit = defineEmits<{
	'update:modelValue': [ chosen: Set<string> ];
	'update:decided': [ decided: Set<string> ];
}>();

const decisions = computed( () => inListOrder( props.plan.items.filter( asksChoice ) ).map( ( item ) => ( { item, changes: itemChanges( item, props.plan ) } ) ) );

const chooseAllId = useGeneratedId( 'ext-neowiki-item-decisions-choose-all' );

const chooseAllButtons = computed( (): ButtonGroupItem[] => [
	{ value: 'keep', label: mw.msg( 'neowiki-bundle-choice-here' ) },
	{ value: 'write', label: upstreamCaption( props.plan ) }
] );

function choose( items: readonly InstallItem[], write: boolean ): void {
	const chosen = new Set( props.modelValue );

	for ( const item of items ) {
		if ( write ) {
			chosen.add( item.id );
		} else {
			chosen.delete( item.id );
		}
	}

	emit( 'update:modelValue', chosen );
	emit( 'update:decided', new Set( [ ...props.decided, ...items.map( ( item ) => item.id ) ] ) );
}
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-item-decisions {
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

	&__choose-all {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: @spacing-50;
		color: @color-subtle;
	}

	&__decision {
		padding: @spacing-100 0;
		border-bottom: @border-subtle;
	}

	&__name {
		font-weight: @font-weight-bold;
	}

	&__kind {
		color: @color-subtle;

		&::before {
			content: '·';
			padding: 0 @spacing-25;
		}
	}

	&__reason {
		display: block;
		color: @color-subtle;
	}

	&__note {
		display: block;
	}

	// Under the card, its quiet button's text lined up with the card's; Codex buttons reset their margins otherwise.
	&__changes {
		margin-top: @spacing-50;

		.cdx-button {
			margin-inline-start: -@spacing-75;
		}
	}
}
</style>
