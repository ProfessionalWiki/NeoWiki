---
title: View Types
order: 3
---
# View Types

A View Type renders a Subject in a particular visual format. `infobox` is built in, and so is `lua`, which renders
through a wiki's own [Lua module](../authoring/lua-api.md#lua-views) when the page is parsed. Other View Types are
frontend-only: register a Vue component through the `neowiki.registration` hook from your
[frontend module](extending.md#frontend-module):

```javascript
const nw = require( 'ext.neowiki' );
const RedHerbCard = require( './RedHerbCard.vue' );

mw.hook( 'neowiki.registration' ).add( ( registrar ) => {
	registrar.registerViewType( {
		typeName: 'redherb-card',
		component: RedHerbCard
	} );
} );
```

The registration object's shape is defined by [`ViewTypeRegistration.ts`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/src/domain/ViewTypeRegistration.ts).
The component conforms to the `ViewProps` prop shape ([`ViewContract.ts`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/src/components/Views/ViewContract.ts)):
the `subjectId` to render, a `canEditSubject` flag saying whether to offer editing, and an optional `layoutName`,
or a `layout` to render with in its place, as the Layout editor's preview passes the unsaved one.
The Subject, its Schema and a named Layout are read from the stores (`nw.useSubjectStore()`, `useSchemaStore()`,
`useLayoutStore()`); a Layout's Settings are free-form JSON your component reads through `layout.getSettings()`,
as the card reads `fullWidthProperties`. Give the element that shows each property a `data-mw-neowiki-property`
attribute holding the property's name: the preview selects and marks properties through it. Once registered, the
`typeName` is selectable as a Layout's View Type, and a `{{#view}}` or Main Subject placeholder that references it
renders through your component instead of the built-in infobox.

The `redherb-card` example renders each value through the [value display components](javascript.md#displaying-values).

## Editing from a View

The card opens the shared `nw.SubjectEditorDialog` when `canEditSubject` is true. Build its state in `setup()`:

```javascript
const { editingSubject, editingSchema, editorOpen, openEditor } = nw.useSubjectEditor(
	nw.NeoWikiServices.getSubjectRepository(),
	nw.NeoWikiServices.getSchemaRepository()
);
```

Bind the three refs to the dialog, call `openEditor( subjectId )` from your edit control, and pass an `onSave` that
writes through the Subject store and resolves to false when the write changed nothing:
`( subject, dependentSubjects, comment ) => subjectStore.updateSubject( subject, dependentSubjects, comment )`.
`openEditor` reads the Subject and its Schema fresh, and reports a failed read instead of opening.

Relation fields offer creating the target Subject in place only when you pass the dialog an `onCreate` handler
alongside `onSave`, which decides the page the new Subject goes to; the handler types are in
[`SubjectEditorDialog.vue`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/src/components/SubjectEditor/SubjectEditorDialog.vue).

Full example: [`resources/init.js`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/resources/init.js) with [`RedHerbCard.vue`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/resources/RedHerbCard.vue).
