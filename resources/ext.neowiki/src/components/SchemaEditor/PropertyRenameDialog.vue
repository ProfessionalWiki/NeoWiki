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
		<CdxMessage
			v-if="breaking"
			class="ext-neowiki-property-rename-dialog__consequences"
			type="warning"
		>
			<p>{{ warning }}</p>
			<p>{{ $i18n( 'neowiki-property-rename-use-label' ).text() }}</p>
		</CdxMessage>
		<CdxMessage
			v-else
			class="ext-neowiki-property-rename-dialog__consequences"
		>
			{{ $i18n( restoresSavedName ? 'neowiki-property-rename-restores' : 'neowiki-property-rename-safe' ).text() }}
		</CdxMessage>

		<CdxField
			v-if="breaking"
			class="ext-neowiki-property-rename-dialog__confirmation"
		>
			<template #label>
				<I18nSlot message-key="neowiki-property-rename-confirm">
					<code>{{ confirmation }}</code>
				</I18nSlot>
			</template>
			<div class="ext-neowiki-property-rename-dialog__confirmation-input">
				<CdxTextInput
					v-model="typedConfirmation"
					input-type="text"
					autocomplete="off"
					@keydown.enter="renameOnEnter"
				/>
				<CdxButton @click="copyConfirmation">
					<CdxIcon :icon="cdxIconCopy" />
					{{ $i18n( 'neowiki-property-rename-copy' ).text() }}
				</CdxButton>
			</div>
		</CdxField>

		<p class="ext-neowiki-property-rename-dialog__on-save">
			{{ $i18n( 'neowiki-property-rename-on-save' ).text() }}
		</p>
	</CdxDialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import {
	CdxButton,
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

// After the dialog has focused the field, as it does when it opens.
onMounted( async () => {
	await nextTick();
	( nameInput.value?.$el as HTMLElement | undefined )?.querySelector( 'input' )?.select();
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

const warning = computed( (): string => subjectCount.value === null ?
	mw.message( 'neowiki-property-rename-breaking', props.property.savedName ).text() :
	mw.message(
		'neowiki-property-rename-breaking-count',
		mw.language.convertNumber( subjectCount.value ),
		props.property.savedName
	).text() );

const renameAllowed = computed( (): boolean => nameError.value === null &&
	newName.value !== props.property.currentName &&
	( !breaking.value || typedConfirmation.value === confirmation.value ) );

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

function copyConfirmation(): Promise<void> {
	return copyToClipboard(
		confirmation.value,
		mw.msg( 'neowiki-property-rename-copied', confirmation.value ),
		mw.msg( 'neowiki-property-rename-copy-error', confirmation.value )
	);
}
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-property-rename-dialog {
	&__consequences {
		margin-block-start: @spacing-100;

		p {
			margin: 0;

			& + p {
				margin-block-start: @spacing-50;
			}
		}
	}

	&__confirmation-input {
		display: flex;
		gap: @spacing-50;

		.cdx-text-input {
			flex: 1 1 auto;
			min-width: 0;
		}
	}

	&__on-save {
		margin: @spacing-100 0 0;
		color: @color-subtle;
	}
}
</style>
