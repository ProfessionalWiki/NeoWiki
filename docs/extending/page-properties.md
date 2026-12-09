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
