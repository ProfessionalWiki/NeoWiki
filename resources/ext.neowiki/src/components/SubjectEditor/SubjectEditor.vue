<template>
	<div class="ext-neowiki-ui ext-neowiki-subject-editor">
		<CdxField
			v-for="( field, index ) in fields"
			:key="field.propertyName.toString()"
		>
			<component
				:is="valueEditingComponent( field )"
				:ref="( el: any ) => { if ( el ) registerEditor( index, field, el ); }"
				:label="propertyDisplayName( props.schema.getPropertyDefinition( field.propertyName ) )"
				:model-value="field.value"
				:property="props.schema.getPropertyDefinition( field.propertyName )"
				:server-violations="violationsFor( field.propertyName.toString() )"
				@update:model-value="onValueChanged( field )"
				@clear-server-violation="emit( 'clear-server-violation', $event )"
				@edit-relation-target="emit( 'edit-relation-target', $event )"
				@dependent-subject-change="emit( 'dependent-subject-change', $event )"
			/>
			<template
				v-if="savedValues[ index ] !== null"
				#help-text
			>
				<span class="ext-neowiki-subject-editor__saved-value">
					{{ savedValues[ index ]?.note }}
					<button
						v-if="savedValues[ index ]?.enterable && takesText[ field.propertyName.toString() ]"
						type="button"
						class="ext-neowiki-subject-editor__saved-value-edit"
						:aria-label="savedValues[ index ]?.editLabel"
						@click="enterSavedValue( index, $event )"
					>
						{{ editText }}
					</button>
				</span>
			</template>
		</CdxField>
	</div>
</template>

<script lang="ts">
import { StatementList } from '@/domain/StatementList.ts';
import type { SaveBlocker } from '@/components/common/SaveBlocker.ts';
import type { Subject } from '@/domain/Subject.ts';

export interface SubjectEditorExposes {
	/**
	 * The statements as the fields currently hold them. A field showing text it
	 * cannot turn into a Value yields the last value it could read rather than
	 * that text — check saveBlocker() first and hold the save while it is non-null.
	 * A field whose Statement was written before the Schema changed the property's
	 * type yields that Statement unchanged until the user edits the field.
	 */
	getSubjectData(): StatementList;
	/**
	 * As their fields hold them, each followed by those inside it.
	 */
	getDependentSubjects(): Subject[];
	saveBlocker(): SaveBlocker | null;
	/**
	 * Whether a violation one of its Dependent Subjects shows would make the wiki refuse the save. The violations
	 * passed in are the caller's to judge.
	 */
	violationsBlockSaving(): boolean;
}
</script>

<script setup lang="ts">
import { computed, ref, nextTick, onBeforeUpdate, inject, type Component } from 'vue';
import { CdxField } from '@wikimedia/codex';
import { Statement } from '@/domain/Statement.ts';
import { NeoWikiServices } from '@/NeoWikiServices.ts';
import { RelationType, type RelationProperty } from '@/domain/propertyTypes/Relation.ts';
import { SelectType } from '@/domain/propertyTypes/Select.ts';
import { ValueInputExposes } from '@/components/Value/ValueInputContract.ts';
import { Schema } from '@/domain/Schema.ts';
import type { SubjectViolation } from '@/domain/SubjectViolation';
import type { SubjectId } from '@/domain/SubjectId';
import DependentSubjectsInput from '@/components/SubjectEditor/DependentSubjectsInput.vue';
import type { DependentSubjectsInputExposes } from '@/components/SubjectEditor/DependentSubjectsInput.vue';
import { DependentSubjectEditingKey } from '@/components/SubjectEditor/DependentSubjectEditing.ts';
import { focusFirstValueControl } from '@/components/common/valueControlFocus.ts';
import { propertyDisplayName } from '@/presentation/propertyDisplayName.ts';
import { valueText } from '@/presentation/valueText.ts';

const props = defineProps<{
	statements: StatementList;
	schema: Schema;
	serverViolations?: readonly SubjectViolation[];
}>();

const emit = defineEmits<{
	change: [];
	// Narrower than `change`: a listener can follow the edits that alter the Subject
	// graph without waking on every keystroke in a text field.
	'relation-change': [];
	// An edit inside a Dependent Subject, which changes no statement this editor holds.
	// True where it is to a relation.
	'dependent-subject-change': [ relationChanged: boolean ];
	'clear-server-violation': [ { propertyName: string; valuePartIndex: number | null } ];
	'edit-relation-target': [ SubjectId ];
}>();

const componentRegistry = NeoWikiServices.getComponentRegistry();
const propertyTypeRegistry = NeoWikiServices.getPropertyTypeRegistry();
const dependentSubjectEditing = inject( DependentSubjectEditingKey, undefined );

// A Statement written before the Schema changed its property's type holds a value only the old type reads, so its
// field starts empty.
const fields = computed( (): Statement[] => [ ...props.statements ].map( fieldOf ) );

function fieldOf( statement: Statement ): Statement {
	const propertyType = props.schema.getPropertyDefinition( statement.propertyName ).type;

	return statement.propertyType === propertyType ?
		statement :
		new Statement( statement.propertyName, propertyType, undefined );
}

interface SavedValue {
	readonly text: string;
	readonly note: string;
	readonly editLabel: string;
	readonly enterable: boolean;
}

const savedValues = computed( (): ( SavedValue | null )[] => [ ...props.statements ].map( savedValueOf ) );

// The value reads as the type it was saved as, whose attributes left the Schema with that type. An option's text is a
// stand-in once its label is gone, so it is not entered.
function savedValueOf( stored: Statement ): SavedValue | null {
	const property = props.schema.getPropertyDefinition( stored.propertyName );

	if (
		stored.propertyType === property.type ||
		stored.value === undefined ||
		!propertyTypeRegistry.hasType( stored.propertyType )
	) {
		return null;
	}

	const text = valueText(
		propertyTypeRegistry.getType( stored.propertyType ).createPropertyDefinition( { ...property, type: stored.propertyType } ),
		stored.value
	);

	return text === null ? null : {
		text,
		note: mw.message( 'neowiki-subject-editor-saved-value', text ).text(),
		editLabel: mw.message( 'neowiki-subject-editor-saved-value-edit-label', propertyDisplayName( property ) ).text(),
		enterable: stored.propertyType !== SelectType.typeName
	};
}

const editText = mw.message( 'neowiki-subject-editor-saved-value-edit' ).text();

// Filled as the fields mount, by property name.
const takesText = ref<Record<string, boolean>>( {} );

function registerEditor( index: number, field: Statement, editor: ValueInputExposes | DependentSubjectsInputExposes ): void {
	valueEditors.value[ index ] = editor;

	const name = field.propertyName.toString();
	const takes = 'enterText' in editor;

	if ( takesText.value[ name ] !== takes ) {
		takesText.value[ name ] = takes;
	}
}

async function enterSavedValue( index: number, event: MouseEvent ): Promise<void> {
	const container = ( event.currentTarget as HTMLElement ).closest<HTMLElement>( '.cdx-field' );

	( valueEditors.value[ index ] as ValueInputExposes ).enterText?.( savedValues.value[ index ]?.text ?? '' );
	await nextTick();

	if ( container !== null ) {
		focusFirstValueControl( container );
	}
}

function valueEditingComponent( field: Statement ): Component {
	const property = props.schema.getPropertyDefinition( field.propertyName );

	if (
		property.type === RelationType.typeName &&
		dependentSubjectEditing?.targetsDependentSubjects( property as RelationProperty ) === true
	) {
		return DependentSubjectsInput;
	}

	return componentRegistry.getValueEditingComponent( property.type );
}

// Keyed by the stored Statement, which outlives a change to the Schema while the editor is open. An edit counts only
// for the type it was made as.
const editedAs = new WeakMap<Statement, string>();

function onValueChanged( field: Statement ): void {
	editedAs.set( props.statements.get( field.propertyName ), field.propertyType );
	emit( 'change' );

	if ( field.propertyType === RelationType.typeName ) {
		emit( 'relation-change' );
	}
}

function violationsFor( propertyName: string ): readonly SubjectViolation[] {
	if ( !props.serverViolations ) {
		return [];
	}
	return props.serverViolations.filter( ( v ) => v.propertyName === propertyName );
}

onBeforeUpdate( () => {
	valueEditors.value = [];
} );

const valueEditors = ref<( ValueInputExposes | DependentSubjectsInputExposes )[]>( [] );

const getSubjectData = (): StatementList => new StatementList(
	fields.value.map( ( field, index ) =>
		keepsStoredStatement( field ) ?
			props.statements.get( field.propertyName ) :
			field.withValue( valueEditors.value[ index ]?.getCurrentValue?.() )
	)
);

function keepsStoredStatement( field: Statement ): boolean {
	const stored = props.statements.get( field.propertyName );

	return stored.propertyType !== field.propertyType && editedAs.get( stored ) !== field.propertyType;
}

const getDependentSubjects = (): Subject[] => {
	const subjects: Subject[] = [];

	valueEditors.value
		.filter( ( editor ): editor is DependentSubjectsInputExposes => editor !== undefined && 'dependentSubjects' in editor )
		.forEach( ( editor ) => subjects.push( ...editor.dependentSubjects() ) );

	return subjects;
};

/**
 * The first field showing the user text it cannot turn into a Value, so
 * getSubjectData() would silently drop it — named by its property and carrying
 * the message that field is showing. Null when every field can be read.
 * Callers hold the save while this is non-null and surface the message.
 */
const saveBlocker = (): SaveBlocker | null => {
	for ( const [ index, statement ] of [ ...props.statements ].entries() ) {
		const message = valueEditors.value[ index ]?.unparseableInputMessage?.() ?? null;

		if ( message !== null ) {
			return { propertyName: statement.propertyName.toString(), message };
		}
	}

	return null;
};

const violationsBlockSaving = (): boolean => valueEditors.value.some(
	( editor ) => editor !== undefined && 'violationsBlockSaving' in editor && editor.violationsBlockSaving()
);

defineExpose<SubjectEditorExposes>( { getSubjectData, getDependentSubjects, saveBlocker, violationsBlockSaving } );

</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';
@import ( reference ) '@/assets/mixins.less';

.ext-neowiki-subject-editor__saved-value {
	display: flex;
	flex-wrap: wrap;
	align-items: baseline;
	gap: @spacing-50;

	&-edit {
		.ext-neowiki-link-button();
	}
}
</style>
