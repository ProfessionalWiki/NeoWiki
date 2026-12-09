<template>
	<div class="ext-neowiki-bundle-preview">
		<template v-if="!expanded">
			<div
				v-for="item in decisions"
				:key="item.id"
				class="ext-neowiki-bundle-preview__decision"
			>
				<ItemChoice
					v-if="asksChoice( item )"
					:options="choiceOptions( item, plan )"
					:chosen="decided.has( item.id ) ? isSelected( item ) : null"
					:name="`ext-neowiki-bundle-preview-${ plan.bundleName }-${ item.id }`"
					:disabled="disabled"
					@choose="decide( item, $event )"
				>
					<span class="ext-neowiki-bundle-preview__name">{{ itemName( item ) }}</span>
					<span class="ext-neowiki-bundle-preview__kind">{{ itemKind( item ) }}</span>
					<span class="ext-neowiki-bundle-preview__reason">{{ installStatusText( item ) }}</span>
					<span
						v-for="note in installNotes( item )"
						:key="note"
						class="ext-neowiki-bundle-preview__note"
					>{{ note }}</span>
				</ItemChoice>
				<p
					v-else
					class="ext-neowiki-bundle-preview__static-item"
				>
					<span class="ext-neowiki-bundle-preview__name">{{ itemName( item ) }}</span>
					<span class="ext-neowiki-bundle-preview__kind">{{ itemKind( item ) }}</span>
					<span class="ext-neowiki-bundle-preview__reason">{{ installStatusText( item ) }}</span>
				</p>
				<ItemChanges
					:item="item"
					:upstream-caption="upstreamCaption( plan )"
				/>
			</div>
		</template>

		<template v-else>
			<section
				v-for="section in sections"
				:key="section.type"
				class="ext-neowiki-bundle-preview__section"
			>
				<h4 class="ext-neowiki-bundle-preview__heading">
					{{ $i18n( TYPE_HEADINGS[ section.type ] ).text() }}
				</h4>

				<div
					v-for="group in section.groups"
					:key="group.schema ?? ''"
					class="ext-neowiki-bundle-preview__group"
				>
					<CdxCheckbox
						v-if="tickedTogether( group.items ).length > 0"
						class="ext-neowiki-bundle-preview__group-heading"
						:model-value="tickedTogether( group.items ).every( isSelected )"
						:indeterminate="isPartlySelected( tickedTogether( group.items ) )"
						:disabled="disabled"
						@update:model-value="setSelected( tickedTogether( group.items ), $event )"
					>
						<strong>{{ groupTitle( section.type, group ) }}</strong>
					</CdxCheckbox>
					<p
						v-else-if="group.schema !== null"
						class="ext-neowiki-bundle-preview__group-heading"
					>
						<strong>{{ group.schema }}</strong>
					</p>

					<div
						class="ext-neowiki-bundle-preview__items"
						:class="{ 'ext-neowiki-bundle-preview__items--unheaded': tickedTogether( group.items ).length === 0 && group.schema === null }"
					>
						<div
							v-for="item in group.items"
							:key="item.id"
							class="ext-neowiki-bundle-preview__item"
						>
							<ItemChoice
								v-if="asksChoice( item )"
								:options="choiceOptions( item, plan )"
								:chosen="decided.has( item.id ) ? isSelected( item ) : null"
								:name="`ext-neowiki-bundle-preview-${ plan.bundleName }-${ item.id }`"
								:disabled="disabled"
								@choose="decide( item, $event )"
							>
								<span class="ext-neowiki-bundle-preview__name">{{ itemName( item ) }}</span>
								<span class="ext-neowiki-bundle-preview__status">{{ installStatusText( item ) }}</span>
								<span
									v-for="note in installNotes( item )"
									:key="note"
									class="ext-neowiki-bundle-preview__note"
								>{{ note }}</span>
							</ItemChoice>
							<CdxCheckbox
								v-else-if="item.action !== null"
								:model-value="isSelected( item )"
								:disabled="disabled"
								@update:model-value="setSelected( [ item ], $event )"
							>
								{{ itemName( item ) }}
								<template
									v-if="shownStatus( item ) !== null || installNotes( item ).length > 0"
									#description
								>
									{{ shownStatus( item ) }}
									<span
										v-for="note in installNotes( item )"
										:key="note"
										class="ext-neowiki-bundle-preview__note"
									>
										{{ note }}
									</span>
								</template>
							</CdxCheckbox>
							<p
								v-else
								class="ext-neowiki-bundle-preview__static-item"
							>
								<span class="ext-neowiki-bundle-preview__name">{{ itemName( item ) }}</span>
								<span
									v-if="shownStatus( item ) !== null"
									class="ext-neowiki-bundle-preview__status"
								>{{ shownStatus( item ) }}</span>
								<span
									v-for="note in installNotes( item )"
									:key="note"
									class="ext-neowiki-bundle-preview__note"
								>
									{{ note }}
								</span>
							</p>
							<ItemChanges
								:item="item"
								:upstream-caption="upstreamCaption( plan )"
							/>
						</div>
					</div>
				</div>
			</section>
		</template>
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { CdxCheckbox } from '@wikimedia/codex';
import type { ItemType } from '../application/ModelBundle.ts';
import type { InstallItem, InstallPlan } from '../application/installPlan.ts';
import {
	asksChoice,
	choiceOptions,
	commonStatus,
	inListOrder,
	installNotes,
	installStatusText,
	itemKind,
	itemName,
	itemSections,
	type ItemGroup,
	needsDecision,
	TYPE_HEADINGS,
	upstreamCaption
} from '../presentation/bundleItems.ts';
import ItemChanges from './ItemChanges.vue';
import ItemChoice from './ItemChoice.vue';

const props = defineProps<{
	plan: InstallPlan;
	modelValue: ReadonlySet<string>;
	/** The items that ask a choice and were given one. */
	decided: ReadonlySet<string>;
	disabled: boolean;
	/** Whether to show every item, rather than only those that need a decision. */
	expanded: boolean;
}>();

const emit = defineEmits<{
	'update:modelValue': [ chosen: Set<string> ];
	'update:decided': [ decided: Set<string> ];
}>();

const sections = computed( () => itemSections( props.plan.items ) );
// Unless expanded, the preview shows only these, in one list.
const decisions = computed( () => inListOrder( props.plan.items.filter( needsDecision ) ) );
const statusOfAll = computed( () => commonStatus( props.plan.items ) );

// Left out where every item has it.
function shownStatus( item: InstallItem ): string | null {
	return item.status === statusOfAll.value ? null : installStatusText( item );
}

function groupTitle( type: ItemType, group: ItemGroup<InstallItem> ): string {
	const count = group.items.length;

	return type === 'subject' ?
		mw.msg( 'neowiki-bundle-preview-schema-group', group.schema ?? '', count ) :
		mw.msg( 'neowiki-bundle-preview-all', count );
}

/**
 * A group's heading ticks what may be written without asking: an item that asks takes its own choice.
 */
function tickedTogether( items: readonly InstallItem[] ): InstallItem[] {
	return items.filter( ( item ) => item.action !== null && !asksChoice( item ) );
}

function decide( item: InstallItem, write: boolean ): void {
	setSelected( [ item ], write );
	emit( 'update:decided', new Set( [ ...props.decided, item.id ] ) );
}

function isSelected( item: InstallItem ): boolean {
	return props.modelValue.has( item.id );
}

function isPartlySelected( items: InstallItem[] ): boolean {
	return items.some( isSelected ) && !items.every( isSelected );
}

function setSelected( items: InstallItem[], selected: boolean ): void {
	const chosen = new Set( props.modelValue );
	items.forEach( ( item ) => selected ? chosen.add( item.id ) : chosen.delete( item.id ) );
	emit( 'update:modelValue', chosen );
}
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-bundle-preview {
	&__section:first-child {
		margin-top: @spacing-50;
	}

	&__section + &__section {
		margin-top: @spacing-150;
	}

	&__heading {
		margin: 0 0 @spacing-50;
		font-size: @font-size-medium;
	}

	&__group + &__group {
		margin-top: @spacing-100;
	}

	&__group-heading {
		margin: 0;
	}

	&__items {
		padding-inline-start: calc( @min-size-input-binary + @spacing-50 );

		&--unheaded {
			padding-inline-start: 0;
		}
	}

	&__item {
		margin-top: @spacing-25;
	}

	&__static-item {
		margin: 0;
	}

	&__decision {
		padding: @spacing-100 0;
		border-bottom: @border-subtle;
	}

	&__decision &__name {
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

	&__status {
		margin-inline-start: @spacing-50;
		color: @color-subtle;
	}

	&__note {
		display: block;
	}
}
</style>
