---
title: Page Property Providers
order: 4
---
# Page Property Providers

Page Property Providers contribute key/value metadata to the Page node in the Neo4j graph. Providers run for every
page that is saved or rebuilt, whether or not it holds Subjects. Implement `PagePropertyProvider`:

```php
class StaticPagePropertyProvider implements PagePropertyProvider {

	public function getProperties( PagePropertyProviderContext $context ): array {
		return [ 'myext_reviewState' => 'approved' ];
	}

}
```

Register with `NeoWikiRegistrar::addPagePropertyProvider()`. Keys from all providers merge into one map, the
last-registered provider winning a collision, so prefix keys with your extension's name. Example:
[`src/StaticPagePropertyProvider.php`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/src/StaticPagePropertyProvider.php).

## Declaring a Page Property

In your `NeoWikiRegistration` handler, you can declare each Page Property your provider returns, so other extensions
can show its label and pick an input for its Property Type:

```php
$registrar->addPagePropertyDeclaration( new PagePropertyDeclaration(
	key: 'myext_reviewState',
	propertyType: 'text',
	multiple: false,
	labelMessageKey: 'myext-page-property-reviewstate'
) );
```

Example: [`src/RedHerbHooks.php`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/tests/RedHerb/src/RedHerbHooks.php).
`propertyType` names any Property Type a Schema can use. Set `multiple: true` when your provider returns a list of
values for the key, and return a `dateTime` value as a `PageDateTime`, such as `new PageDateTime( '20250615143000' )`.
NeoWiki checks neither that the wiki has the declared Property Type nor that your values match it.

NeoWiki declares its built-in Page Properties:

| `key`          | `propertyType` | `multiple` |
|----------------|----------------|------------|
| `name`         | `text`         | `false`    |
| `namespaceId`  | `number`       | `false`    |
| `dbKey`        | `text`         | `false`    |
| `creationTime` | `dateTime`     | `false`    |
| `lastUpdated`  | `dateTime`     | `false`    |
| `categories`   | `text`         | `true`     |
| `lastEditor`   | `text`         | `false`    |

Declaring a key again replaces its declaration, a built-in one included: if your extension registers a Property Type for
users, you can declare `lastEditor` with it.

Read all declarations, keyed by Page Property key:

```php
$declarations = NeoWikiExtension::getInstance()->getPagePropertyDeclarations();
```

## Context

[`PagePropertyProviderContext`](https://github.com/ProfessionalWiki/NeoWiki/blob/master/src/Domain/Page/PagePropertyProviderContext.php) exposes the page id, title,
DB key and namespace, creation and modification times, `categories`, `lastEditor`, and `parserProperties`: the
MediaWiki page properties recorded during parsing, such as those a parser hook sets via
`ParserOutput::setPageProperty`. `parserProperties` are an input from MediaWiki's parse, not the Page Properties the
provider returns. The raw main-slot `content` and its `contentModel` are exposed for content models the parse
products do not cover.

## Refreshing a page's data without an edit

NeoWiki writes a page's graph data:

- on edit
- on a [graph rebuild](../operations/maintenance.md#rebuilding-the-graph)
- when the page's `categories` or `parserProperties` change without an edit to the page, such as when a template or
  module it uses is edited

When data your provider reads changes outside these — a value in your extension's own database table — trigger a
refresh:

```php
$outcome = NeoWikiExtension::getInstance()
	->newPageRebuilder()
	->rebuild( $title );
```

NeoWiki re-runs every provider for the page, re-reads its subject slot, and synchronously updates the Page node and
what the Subject list, suggestions, counts and "Referenced by" read; no revision is created. `rebuild()` returns a
`PageRefreshOutcome`:

- `Refreshed` — the page's data was updated.
- `Unpublished` — the [revision policy](revision-policy.md) publishes no revision of the page, so the call withdrew
  it from the graph stores, the Subject list, suggestions, counts and "Referenced by".
- `SkippedMissingRevision` — the page has no current revision.
- `SkippedUnreadableSubjects` — the page's subject slot holds content NeoWiki cannot read as Subjects.
- `SkippedUnreadablePageProperties` — the page's properties could not be built, for instance because a provider or
  the page's own parse threw.

A graph store whose write fails is logged and skipped, exactly as on a normal page save; only request timeouts and
wiki-database errors throw.
