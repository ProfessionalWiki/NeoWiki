<template>
	<CdxDialog
		:open="true"
		class="ext-neowiki-ui ext-neowiki-property-rename-dialog"
		:title="$i18n( 'neowiki-property-rename-title' ).text()"
		:primary-action="primaryAction"
		:default-action="defaultAction"
		@update:open="onUpdateOpen"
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

		<CdxField
			:status="nameError === null ? 'default' : 'error'"
			:messages="nameError === null ? {} : { error: nameError }"
		>
			<template #label>
				{{ $i18n( 'neowiki-property-rename-new-name' ).text() }}
			</template>
			<CdxTextInput
				ref="nameInput"
				v-model="nameText"
				input-type="text"
				@keydown.enter="renameOnEnter"
			/>
		</CdxField>

		<!-- Below the name, so that what typing the name changes here does not move the field being typed in. -->
		<template v-if="breaking">
			<CdxMessage
				class="ext-neowiki-property-rename-dialog__consequences"
				type="warning"
			>
				<strong>{{ $i18n( 'neowiki-property-rename-breaking-title' ).text() }}</strong>
				<ul>
					<li>{{ subjectsWarning }}</li>
					<li>{{ $i18n( 'neowiki-property-rename-breaking-references' ).text() }}</li>
				</ul>
			</CdxMessage>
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
					@keydown.enter="renameOnEnter"
				/>
			</div>
		</template>
		<CdxMessage
			v-else
			class="ext-neowiki-property-rename-dialog__consequences"
		>
			{{ $i18n( subjectsMayUseSchema ? 'neowiki-property-rename-restores' : 'neowiki-property-rename-safe' ).text() }}
		</CdxMessage>

		<p class="ext-neowiki-property-rename-dialog__on-save">
			{{ $i18n( 'neowiki-property-rename-on-save' ).text() }}
		</p>
	</CdxDialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
	CdxDialog,
	CdxField,
	CdxIcon,
	CdxMessage,
	CdxTextInput,
	type DialogAction,
	type PrimaryDialogAction
} from '@wikimedia/codex';
import { cdxIconCopy } from '@wikimedia/codex-icons';
import DialogHeader from '@/components/common/DialogHeader.vue';
import I18nSlot from '@/components/common/I18nSlot.vue';
import type { PropertyToRename } from '@/components/SchemaEditor/PropertyRenaming.ts';
import { typedPropertyNameError } from '@/components/SchemaEditor/typedPropertyNameError.ts';
import { canonicalPropertyName } from '@/domain/propertyNameRules.ts';
import { useDialogStack } from '@/composables/useDialogStack.ts';
import { useSubjectCounts } from '@/composables/useSubjectCounts.ts';
import { copyToClipboard } from '@/presentation/copyToClipboard.ts';

const props = defineProps<{
	schemaName: string;
	property: PropertyToRename;
	/** True until the wiki says no Subject uses the Schema: the rename may then hide their values. */
	subjectsMayUseSchema: boolean;
}>();

const emit = defineEmits<{
	rename: [ name: string ];
	close: [];
}>();

// Mounted exactly while open, so it stands for itself in the stack: the save key of the dialog behind goes dead.
useDialogStack( true );

const nameText = ref( props.property.currentName );
const nameInput = ref<InstanceType<typeof CdxTextInput> | null>( null );

// A task later: from Codex 2.5 the dialog records, two ticks after opening, the element to give the focus back to on
// close, which would otherwise be this field.
onMounted( () => {
	setTimeout( () => ( nameInput.value?.$el as HTMLElement | undefined )?.querySelector( 'input' )?.select() );
} );

const nameError = computed( (): string | null =>
	typedPropertyNameError( nameText.value, props.property.currentName, props.property.otherPropertyNames ) );

const newName = computed( (): string => canonicalPropertyName( nameText.value ) );

const restoresSavedName = computed( (): boolean =>
	newName.value === props.property.savedName && newName.value !== props.property.currentName );

const breaking = computed( (): boolean => props.subjectsMayUseSchema && !restoresSavedName.value );

const confirmation = computed( (): string => `${ props.schemaName }/${ props.property.savedName }` );

const typedConfirmation = ref( '' );

const { subjectCountOf, loadSubjectCounts } = useSubjectCounts();

if ( props.subjectsMayUseSchema ) {
	loadSubjectCounts();
}

// A count lags behind the answer that Subjects use the Schema, so a count of none says nothing.
const subjectCount = computed( (): number | null => {
	const count = subjectCountOf( props.schemaName );
	return count === null || count === 0 ? null : count;
} );

const subjectsWarning = computed( (): string => subjectCount.value === null ?
	mw.message( 'neowiki-property-rename-breaking-subjects', props.property.savedName ).text() :
	mw.message(
		'neowiki-property-rename-breaking-subjects-count',
		mw.language.convertNumber( subjectCount.value ),
		props.property.savedName
	).text() );

const renameAllowed = computed( (): boolean => nameError.value === null &&
	newName.value !== props.property.currentName &&
	( !breaking.value || typedConfirmation.value.trim() === confirmation.value ) );

const primaryAction = computed( (): PrimaryDialogAction => ( {
	label: mw.msg( 'neowiki-property-rename-button' ),
	actionType: breaking.value ? 'destructive' : 'progressive',
	disabled: !renameAllowed.value
} ) );

const defaultAction: DialogAction = {
	label: mw.msg( 'cancel' )
};

function rename(): void {
	if ( renameAllowed.value ) {
		emit( 'rename', newName.value );
	}
}

// Not the Enter that confirms an IME composition, nor the autorepeat of one held down. Kept from the browser, which
// would otherwise press with it the Rename button that the focus returns to as this dialog closes, opening it again.
function renameOnEnter( event: KeyboardEvent ): void {
	if ( !event.isComposing && !event.repeat ) {
		event.preventDefault();
		rename();
	}
}

function onUpdateOpen( open: boolean ): void {
	if ( !open ) {
		emit( 'close' );
	}
}

const copyLabel = computed( (): string => mw.msg( 'neowiki-property-rename-copy', confirmation.value ) );

const confirmationInput = ref<InstanceType<typeof CdxTextInput> | null>( null );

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
		margin-block-start: @spacing-100;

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
