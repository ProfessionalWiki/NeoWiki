---
title: Using NeoWiki from JavaScript
order: 10
---
# Using NeoWiki from JavaScript

`require( 'ext.neowiki' )` from your [frontend module](extending.md#frontend-module) returns NeoWiki's public API
barrel; its exports are listed in
[`public-api.ts`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/src/public-api.ts). Any
other name it returns is internal to NeoWiki's build and can change in any release. `nw.NeoWikiServices` is the service
locator a component's `setup()` reads: the repositories (`getSubjectRepository()`, `getSchemaRepository()`,
`getLayoutRepository()`) and the component registry; [install it](#mounting-standalone-vue-features) in a Vue app of
your own. The value model and factories (`newStringValue`, `newNumberValue`) live in
[`domain/Value.ts`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/src/domain/Value.ts).

## Displaying values

Render each value through its Property Type's display component; rendering by hand loses Display Attributes and
custom types. `resolveDisplayProperties()` picks the properties a View shows: those its Layout names, or without one
every non-empty property except relation properties that point at
[Dependent Subjects](../glossary.md#dependent-subject):

```javascript
const nw = require( 'ext.neowiki' );
const registry = nw.NeoWikiServices.getComponentRegistry();

// [ { propertyDefinition, value }, ... ]
const resolvedProperties = nw.resolveDisplayProperties( schema, subject, layout, nw.useSubjectStore().findSubject );
```

```html
<component
	v-for="resolved in resolvedProperties"
	:key="resolved.propertyDefinition.name.toString()"
	:is="registry.getValueDisplayComponent( resolved.propertyDefinition.type )"
	:value="resolved.value"
	:property="resolved.propertyDefinition"
></component>
```

Inside a View the stores hold the Subject, its Schema and a Layout the View names (`nw.useSubjectStore()`,
`useSchemaStore()`, `useLayoutStore()`; a View can be handed its Layout instead, see [View Types](view-types.md));
elsewhere, `nw.useSubjectStore().loadSubjects( subjectIds )` puts the Subjects with those `nw.SubjectId`s and their
Schemas there and resolves to the ids whose Subject and Schema loaded; or fetch them through the repositories. The props are typed in
[`ValueDisplayContract.ts`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/src/components/Value/ValueDisplayContract.ts);
`subjectDisplayName( subject )`, `schemaDisplayName( schema )` and `propertyDisplayName( property )` name a Subject,
a Schema and a property the way NeoWiki does. Example: [`RedHerbCard.vue`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/resources/RedHerbCard.vue).

## Mounting standalone Vue features

Install `nw.NeoWikiServices` in a Vue app of your own. It gives the app NeoWiki's services and shared Pinia stores,
which NeoWiki's components need:

```javascript
const nw = require( 'ext.neowiki' );
const app = Vue.createMwApp( MyComponent );

app.use( nw.NeoWikiServices );
app.mount( '#my-mount-point' );
```

To mount on a page where NeoWiki's UI starts too, mount in `nw.onUiStart( initialize )`. It calls `initialize` once
the modules the `NeoWikiGetFrontendModules` hook names have registered their types and the page's HTML has been
parsed, or at once if the UI has already started, so every Property Type is registered before your app reads a value.

Examples: [`resources/createSubject/`](https://github.com/ProfessionalWiki/NeoWiki/tree/master/tests/RedHerb/resources/createSubject),
[`resources/editMainSubject/`](https://github.com/ProfessionalWiki/NeoWiki/tree/master/tests/RedHerb/resources/editMainSubject), and
[`resources/subjectFinder/`](https://github.com/ProfessionalWiki/NeoWiki/tree/master/tests/RedHerb/resources/subjectFinder).

`nw.SubjectEditor` and `nw.SubjectEditorDialog` load their code when one first renders, so render one only once it is
needed, as [`RedHerbCard.vue`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/resources/RedHerbCard.vue)
does. Render it in a template of your own and read its template ref when the viewer acts, such as on save, not in
`onMounted()`: the ref is null until the editor has rendered.

If you mount `nw.SubjectEditor` yourself, call `saveBlocker()` before `getSubjectData()` and hold the save while
it is non-null. It gives the first reason not to save, as a property name and the message to show. Today that is
always a field holding text the widget cannot turn into a Value, which `getSubjectData()` returns as a statement
without a value, so the text would be lost on save. `nw.SubjectEditorDialog` does this for you.

Save what the editor holds through the Subject store as an edit:

```javascript
const subjectRepo = nw.NeoWikiServices.getSubjectRepository(); // In setup(), where the services are injected.

// Not a Subject read for display, which carries no revision to base the edit on.
const subject = await subjectRepo.getSubjectForEditing( subjectId );

subjectStore.updateSubject( subject.edit( {
	label,
	// Keeps the Subject's properties the Schema does not declare, which the editor does not show.
	statements: schema.statementsAfterEdit( subject.getStatements(), editor.getSubjectData().withNonEmptyValues() )
} ), [] );
```

`updateSubject` takes a `SubjectEdit`, the fields of the REST API's update request; `subject.edit()` builds one.
[Edit conflicts](../api/subject-format.md#edit-conflicts) says how a change made since the Subject was read is handled.

## Authoring in TypeScript

NeoWiki ships no types package ([ADR 24](../adr/024-frontend-extension-mechanism.md)); a published one is deferred
until a consumer needs types without a NeoWiki checkout. Point your `tsconfig.json` `paths` at the barrel source,
which assumes NeoWiki is installed beside your extension as `extensions/NeoWiki`:

```json
"paths": {
	"ext.neowiki": [ "../NeoWiki/resources/ext.neowiki/src/public-api" ]
}
```

The runtime specifier then carries types too: `import { ValueType, type PropertyTypeRegistration } from 'ext.neowiki';`.
Mark the modules NeoWiki already provides as external in your bundler, so you do not ship a second copy and break
the shared store: `ext.neowiki`, `vue`, `@wikimedia/codex`, `@wikimedia/codex-icons` and `pinia`.
