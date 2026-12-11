<template>
	<CdxDialog
		:open="true"
		class="ext-neowiki-ui ext-neowiki-property-rename-dialog"
		:title="$i18n( 'neowiki-property-rename-title' ).text()"
		:primary-action="primaryAction"
		:default-action="defaultAction"
		@update:open="emit( 'close' )"
		@primary="rename"
		@default="emit( 'close' )"
	>
		<template #header>
			<DialogHeader
				:title="$i18n( 'neowiki-property-rename-title' ).text()"
				:use-close-button="true"
				@close="emit( 'close' )"
			/>
		</template>

		<!-- In a wrapper: Codex takes the top padding off the first child of a dialog's body. -->
		<div>
			<CdxMessage
				class="ext-neowiki-property-rename-dialog__consequences"
				type="warning"
			>
				<p>
					<strong>{{ $i18n( 'neowiki-property-rename-breaking-title' ).text() }}</strong>
				</p>
				<ul>
					<li>{{ subjectsWarning }}</li>
					<li>{{ $i18n( 'neowiki-property-rename-breaking-references' ).text() }}</li>
				</ul>
			</CdxMessage>
		</div>
		<p class="ext-neowiki-property-rename-dialog__use-label">
			{{ $i18n( 'neowiki-property-rename-use-label' ).text() }}
		</p>

		<!-- Not a CdxField: its label cannot hold the button that copies the text to type. -->
		<div class="ext-neowiki-property-rename-dialog__confirmation">
			<I18nSlot
				class="ext-neowiki-property-rename-dialog__confirmation-label"
				message-key="neowiki-property-rename-confirm"
			>
				<button
					type="button"
					class="ext-neowiki-property-rename-dialog__confirmation-text"
					:title="copyLabel"
					:aria-label="copyLabel"
					@click="copyConfirmation"
				>
					<code>{{ confirmation }}</code>
					<CdxIcon
						:icon="cdxIconCopy"
						size="small"
					/>
				</button>
			</I18nSlot>
			<CdxTextInput
				ref="confirmationInput"
				v-model="typedConfirmation"
				input-type="text"
				autocomplete="off"
				:aria-label="$i18n( 'neowiki-property-rename-confirm', confirmation ).text()"
				@keydown="enterPress.onKeydown"
				@keyup="enterPress.onKeyup"
			/>
		</div>

		<p class="ext-neowiki-property-rename-dialog__on-save">
			{{ $i18n( 'neowiki-property-rename-on-save' ).text() }}
		</p>
	</CdxDialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
	CdxDialog,
	CdxIcon,
	CdxMessage,
	CdxTextInput,
	type DialogAction,
	type PrimaryDialogAction
} from '@wikimedia/codex';
import { cdxIconCopy } from '@wikimedia/codex-icons';
import DialogHeader from '@/components/common/DialogHeader.vue';
import I18nSlot from '@/components/common/I18nSlot.vue';
import { useDialogStack } from '@/composables/useDialogStack.ts';
import { useKeyPress } from '@/composables/useKeyPress.ts';
import { useSubjectCounts } from '@/composables/useSubjectCounts.ts';
import { focusOnceDialogOpens } from '@/codex/dialogFirstFocus.ts';
import { copyToClipboard } from '@/presentation/copyToClipboard.ts';

const props = defineProps<{
	schemaName: string;
	/** The property's name in the saved Schema, under which Subjects hold its values. */
	savedName: string;
}>();

const emit = defineEmits<{
	rename: [];
	close: [];
}>();

// Mounted exactly while open, so it stands for itself in the stack: the save key of the dialog behind goes dead.
useDialogStack( true );

const confirmation = computed( (): string => `${ props.schemaName }/${ props.savedName }` );

const typedConfirmation = ref( '' );
const confirmationInput = ref<InstanceType<typeof CdxTextInput> | null>( null );

onMounted( () => {
	focusOnceDialogOpens( () => confirmationInput.value?.focus() );
} );

const { subjectCountOf, loadSubjectCounts } = useSubjectCounts();

loadSubjectCounts();

// A count lags behind the answer that Subjects use the Schema, so a count of none says nothing.
const subjectCount = computed( (): number | null => {
	const count = subjectCountOf( props.schemaName );
	return count === null || count === 0 ? null : count;
} );

const subjectsWarning = computed( (): string => subjectCount.value === null ?
	mw.message( 'neowiki-property-rename-breaking-subjects', props.savedName ).text() :
	mw.message(
		'neowiki-property-rename-breaking-subjects-count',
		mw.language.convertNumber( subjectCount.value ),
		props.savedName
	).text() );

const renameAllowed = computed( (): boolean => typedConfirmation.value.trim() === confirmation.value );

const primaryAction = computed( (): PrimaryDialogAction => ( {
	label: mw.msg( 'neowiki-property-rename-button' ),
	actionType: 'destructive',
	disabled: !renameAllowed.value
} ) );

const defaultAction: DialogAction = {
	label: mw.msg( 'cancel' )
};

function rename(): void {
	if ( renameAllowed.value ) {
		emit( 'rename' );
	}
}

const enterPress = useKeyPress( [ 'Enter' ], rename );

const copyLabel = computed( (): string => mw.msg( 'neowiki-property-rename-copy', confirmation.value ) );

async function copyConfirmation(): Promise<void> {
	await copyToClipboard(
		confirmation.value,
		mw.msg( 'neowiki-property-rename-copied', confirmation.value ),
		mw.msg( 'neowiki-property-rename-copy-error', confirmation.value )
	);

	confirmationInput.value?.focus();
}
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-property-rename-dialog {
	&__consequences {
		ul {
			margin: @spacing-25 0 0;
			padding-inline-start: @spacing-125;
			list-style: disc;
		}

		li {
			margin: 0;
		}
	}

	&__use-label {
		margin: @spacing-50 0 0;
	}

	&__confirmation {
		margin-block-start: @spacing-100;
	}

	&__confirmation-label {
		display: block;
		padding-block-end: @spacing-25;
		font-weight: @font-weight-bold;
	}

	&__confirmation-text {
		display: inline-flex;
		align-items: center;
		gap: @spacing-25;
		appearance: none;
		border: 0;
		padding: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		cursor: pointer;

		&:hover code {
			background-color: @background-color-interactive;
		}
	}

	&__on-save {
		margin: @spacing-100 0 0;
		color: @color-subtle;
	}
}
</style>
