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
						v-if="requiredByText( requiredBy, plan.bundleName ) !== null"
						class="ext-neowiki-bundle-plans__required"
					>{{ requiredByText( requiredBy, plan.bundleName ) }}</span>
				</div>
				<CdxMessage
					v-if="changesNothing( plan ) && !installsNothing( plan )"
					class="ext-neowiki-bundle-plans__message"
				>
					{{ $i18n( 'neowiki-bundle-up-to-date', plan.bundleName ).text() }}
				</CdxMessage>
				<CdxMessage
					v-if="installsNothing( plan )"
					class="ext-neowiki-bundle-plans__message"
					type="error"
				>
					{{ $i18n( 'neowiki-bundle-installs-nothing', plan.bundleName ).text() }}
				</CdxMessage>
				<BundlePreview
					:model-value="modelValue[ index ]"
					:decided="decided[ index ]"
					:plan="plan"
					:disabled="disabled"
					:heading-level="3"
					@update:model-value="setChosen( index, $event )"
					@update:decided="setDecided( index, $event )"
				/>
			</template>
		</section>
	</div>
</template>

<script setup lang="ts">
import { CdxMessage } from '@wikimedia/codex';
import { type InstallPlan, installsNothing } from '../application/installPlan.ts';
import { changesNothing, type InstallOutcome } from '../application/installRun.ts';
import { planVersion, requiredByText } from '../presentation/bundleItems.ts';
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

function versionText( plan: InstallPlan ): string {
	const version = planVersion( plan );
	return version === '' ? '' : ' ' + mw.msg( 'neowiki-bundle-version', version );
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

.ext-neowiki-bundle-plans {
	&__bundle + &__bundle {
		margin-top: @spacing-75;
	}

	&__required {
		margin-inline-start: @spacing-50;
		color: @color-subtle;
	}

	&__summary + .ext-neowiki-bundle-preview {
		margin-top: @spacing-75;
	}

	&__message {
		margin-bottom: @spacing-100;
	}
}
</style>
