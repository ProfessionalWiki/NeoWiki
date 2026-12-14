<template>
	<cdx-dialog
		:open="state.open"
		:title="dialogTitle"
		:primary-action="primaryAction"
		:default-action="defaultAction"
		@primary="onSave"
		@default="onClose"
		@update:open="onOpenChange"
	>
		<cdx-field>
			<template #label>
				{{ labelLabel }}
			</template>
			<cdx-text-input v-model="label"></cdx-text-input>
		</cdx-field>

		<subject-editor
			v-if="statements"
			ref="editorRef"
			:statements="statements"
			:schema="loadedSchema"
		></subject-editor>
	</cdx-dialog>
</template>

<script>
const vue = require( 'vue' );
const codex = require( './codex.js' );
const nw = require( 'ext.neowiki' );
const DIALOG_STATE_KEY = require( './constants.js' ).DIALOG_STATE_KEY;

// @vue/component
module.exports = exports = {
	components: {
		CdxDialog: codex.CdxDialog,
		CdxField: codex.CdxField,
		CdxTextInput: codex.CdxTextInput,
		SubjectEditor: nw.SubjectEditor
	},
	setup: function () {
		const state = vue.inject( DIALOG_STATE_KEY );
		const subjectStore = nw.useSubjectStore();
		const schemaRepo = nw.NeoWikiServices.getSchemaRepository();
		const subjectRepo = nw.NeoWikiServices.getSubjectRepository();

		const label = vue.ref( '' );
		const editorRef = vue.ref( null );
		const loadedSubject = vue.shallowRef( null );
		const loadedSchema = vue.shallowRef( null );

		function reset() {
			loadedSubject.value = null;
			loadedSchema.value = null;
			label.value = '';
		}

		function close() {
			state.open = false;
		}

		function loadSubjectAndSchema( subjectId ) {
			// Editing UIs read through the repositories rather than the stores
			// (NeoWiki ADR 30 / ADR 16), so the editor always opens on freshly
			// fetched data instead of the page-load payload the stores hold.
			// getSubjectForEditing, not getSubject: a save replaces the current
			// revision, not the published one.
			return subjectRepo.getSubjectForEditing( subjectId )
				.then( ( subject ) => {
					loadedSubject.value = subject;
					label.value = subject.getLabel() || '';
					return schemaRepo.getSchema( subject.getSchemaName() ).then( ( schema ) => {
						loadedSchema.value = schema;
					} );
				} );
		}

		function loadMainSubject() {
			// From the repository too: the Subject store's page listing can be another page's.
			subjectRepo.getPageSubjects( mw.config.get( 'wgArticleId' ) )
				.then( ( result ) => {
					const mainSubjectId = result.pageSubjects.getMainSubjectId();
					if ( mainSubjectId === null ) {
						mw.notify(
							mw.message( 'redherb-edit-main-subject-no-main' ).text(),
							{ type: 'warn' }
						);
						close();
						return null;
					}
					return loadSubjectAndSchema( mainSubjectId );
				} )
				.catch( ( err ) => {
					mw.log.error( err );
					mw.notify(
						err instanceof Error ? err.message : String( err ),
						{ type: 'error' }
					);
					close();
				} );
		}

		vue.watch( () => state.open, ( open ) => {
			if ( open ) {
				loadMainSubject();
			} else {
				reset();
			}
		} );

		const statements = vue.computed( () => {
			if ( loadedSchema.value === null || loadedSubject.value === null ) {
				return null;
			}
			return loadedSchema.value.statementsFrom( loadedSubject.value.getStatements() );
		} );

		function onClose() {
			close();
		}

		function onOpenChange( newOpen ) {
			if ( !newOpen ) {
				close();
			}
		}

		function onSave() {
			if ( editorRef.value === null || loadedSubject.value === null ) {
				return;
			}
			const blocker = editorRef.value.saveBlocker();
			if ( blocker !== null ) {
				// The field is already flagging this; name it so the user knows where to look.
				mw.notify( blocker.message, { title: blocker.propertyName, type: 'error' } );
				return;
			}
			const edit = loadedSubject.value.edit( {
				// A blank field stores no label, leaving the Subject to display its page name.
				label: nw.enteredSubjectLabel( label.value ),
				// The form shows the properties the Schema declares; the Subject's others are kept.
				statements: loadedSchema.value.statementsAfterEdit(
					loadedSubject.value.getStatements(),
					editorRef.value.getSubjectData().withNonEmptyValues()
				)
			} );

			subjectStore.updateSubject( edit, [] )
				.then( () => {
					mw.notify( mw.message( 'redherb-edit-main-subject-success' ).text() );
					close();
				} )
				.catch( ( err ) => {
					mw.log.error( err );
					mw.notify(
						err instanceof Error ? err.message : String( err ),
						{ type: 'error' }
					);
				} );
		}

		return {
			state: state,
			label: label,
			editorRef: editorRef,
			statements: statements,
			loadedSchema: loadedSchema,
			onSave: onSave,
			onClose: onClose,
			onOpenChange: onOpenChange,
			dialogTitle: mw.message( 'redherb-edit-main-subject-dialog-title' ).text(),
			labelLabel: mw.message( 'redherb-edit-main-subject-dialog-label' ).text(),
			primaryAction: {
				label: mw.message( 'redherb-edit-main-subject-dialog-save' ).text(),
				actionType: 'progressive'
			},
			defaultAction: {
				label: mw.message( 'redherb-edit-main-subject-dialog-cancel' ).text()
			}
		};
	}
};
</script>

<style lang="less">
.ext-redherb-edit-main-subject-mount {
	display: contents;
}
</style>
