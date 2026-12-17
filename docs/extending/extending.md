---
title: Extending NeoWiki
order: 1
---
# Extending NeoWiki

Other MediaWiki extensions can add Property Types and View Types, contribute page metadata and revision choices,
supply Subjects from outside this wiki, keep a graph store of their own in sync, and use NeoWiki's PHP services and
Vue components. The concepts used here — Subject, Schema, Property Type, Page Property — are defined in the
[Glossary](../glossary.md).

[RedHerb](https://github.com/ProfessionalWiki/NeoWiki/tree/master/tests/RedHerb) is a minimal example extension in the NeoWiki repository; the fastest start is to copy
the file it uses for your extension point and adapt it.

NeoWiki is pre-1.0. Every extension point may change without notice until 1.0.

## What you can build

Contribute to NeoWiki:

- [Property Types](property-types.md) — a new kind of value: its validation, search text, projection, and editing
  and display components.
- [View Types](view-types.md) — a new visual format for rendering a Subject.
- [Page Property Providers](page-properties.md) — key/value metadata on the Page node in the graph, refreshing it
  without an edit, and declaring each key's Property Type.
- [Revision policy](revision-policy.md) — which revision of a page NeoWiki publishes, when your extension decides
  what readers see.
- [Edit notices](edit-notices.md) — a message shown before a user edits a Subject.
- [Subject Sources](subject-sources.md) — Subjects and Schemas from somewhere other than this wiki's revision
  slots; they are read-only.
- [Graph Database Backends](graph-database-backends.md) — a store of your own that NeoWiki keeps in sync; it gets
  no query surface of its own yet.

Use NeoWiki from your own code:

- [Using NeoWiki from PHP](php.md) — Subjects and Cypher from hooks and special pages.
- [Using NeoWiki from JavaScript](javascript.md) — the public JS API, displaying values, mounting Vue features,
  TypeScript.

## Getting started

Declare the dependency in your `extension.json`:

```json
"requires": {
	"extensions": {
		"NeoWiki": "*"
	}
}
```

### Backend registration

Register backend extension points through the `NeoWikiRegistration` hook:

```json
"Hooks": {
	"NeoWikiRegistration": "ProfessionalWiki\\MyExt\\MyExtHooks::onNeoWikiRegistration"
}
```

```php
public static function onNeoWikiRegistration( NeoWikiRegistrar $registrar ): void {
	$registrar->addPropertyType( new ColorType() );
	$registrar->addPagePropertyProvider( new StaticPagePropertyProvider() );
}
```

Example: [`src/RedHerbHooks.php`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/src/RedHerbHooks.php). Registering a Property Type or View Type under a name
already in use — a built-in's or another extension's — replaces it: the later registration wins, in the backend
and frontend registries independently.

### Frontend module

Register frontend extension points from a ResourceLoader module that depends on `ext.neowiki`. The
`NeoWikiGetFrontendModules` hook loads it wherever NeoWiki's UI loads, which on a content page is only where the page
shows a View, its Main Subject in full or a `{{#create_subject}}` button, or the viewer may edit it. On pages of your
own, load it as any module.

```json
"ResourceModules": {
	"ext.myext": {
		"class": "MediaWiki\\ResourceLoader\\CodexModule",
		"dependencies": [ "vue", "ext.neowiki" ],
		"packageFiles": [ "init.js" ]
	}
}
```

```php
class MyExtFrontendModulesHook implements NeoWikiGetFrontendModulesHook {

	public function onNeoWikiGetFrontendModules( array &$modules, OutputPage $out, Skin $skin ): void {
		$modules[] = 'ext.myext';
	}

}
```

Example: [`src/RedHerbFrontendModulesHook.php`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/src/RedHerbFrontendModulesHook.php). The module is plain
JavaScript with no build step; [TypeScript](javascript.md#authoring-in-typescript) is optional.

NeoWiki's UI starts once the modules this hook names have loaded or failed to load, so what they register as they run
is in place before it reads any data, and a slow module delays it. It does not wait for a module you load yourself.

### Notices on Special:NeoWiki and Special:Schemas

In the `neowiki.registration` hook, `registrar.registerOverviewNotice( component, replacesFirstSteps )` shows the
component above the cards of Special:NeoWiki, and `registrar.registerSchemasNotice( component, replacesEmptyNote )`
above the Schemas of Special:Schemas. With `true`, the notice takes the place of the note that tells a new wiki how to
start, which also makes Create subject a secondary button, or of the note that the wiki has no Schemas. Load the
notice's module on those pages through the `NeoWikiGetFrontendModules` hook. Example:
[`modelBundles.ts`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/modelBundles/src/modelBundles.ts)
registers
[`ModelBundlesNotice.vue`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/modelBundles/src/components/ModelBundlesNotice.vue).

### Links on Special:NeoWiki

Special:NeoWiki offers a card for each page your `extension.json` lists under `OverviewLinks`, with your messages as
its label and description, to the users who have all the `rights` it names, if any. The cards come after the Subjects,
Schemas, Ontology mappings and Layouts cards, and before Graph stores and Settings:

```json
"attributes": {
	"NeoWiki": {
		"OverviewLinks": [
			{
				"page": "Special:MyPage",
				"label": "myext-overview-label",
				"description": "myext-overview-description",
				"rights": [ "myext-manage" ]
			}
		]
	}
}
```

In the `neowiki.registration` hook, `registrar.registerOverviewCardStatus( page, component )` shows the component in
that page's card, below its description. The card is a link, so give the component text, not links or buttons. Load
its module on Special:NeoWiki through the `NeoWikiGetFrontendModules` hook. Example:
[`modelBundles.ts`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/modelBundles/src/modelBundles.ts)
registers
[`DataModelCardStatus.vue`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/resources/ext.neowiki/modelBundles/src/components/DataModelCardStatus.vue).

## Internal surfaces

Not for extensions to build on, however reachable:

- **NeoWiki's rendered HTML.** The `.ext-neowiki-view` placeholders and `data-mw-neowiki-*` attributes are the
  private contract between NeoWiki's backend and frontend for mounting Views: do not select, scrape, restyle or
  replace them. To place a Subject rendering in page content use [`{{#view}}`](../authoring/parser-functions.md);
  for your own format register a [View Type](view-types.md); for fully custom UI fetch the data through the
  [REST API](../api/rest-api.md) or the [JS API](javascript.md) and render it yourself.
- **The internal Neo4j client.** `NeoWikiExtension::getInstance()->getNeo4jClient()` and `getReadOnlyNeo4jClient()`
  return the Laudis client NeoWiki itself uses ([ADR 13](../adr/013-restrict-neo4j-access.md)). Query through the
  [query service](php.md#running-cypher-queries), which rejects writes and enforces limits; anything written to the
  graph directly is overwritten by the next save or rebuild of the pages involved. Page-level metadata has a durable
  path in [Page Property Providers](page-properties.md); other nodes and relationships have none short of a
  [Graph Database Backend](graph-database-backends.md) of your own.
