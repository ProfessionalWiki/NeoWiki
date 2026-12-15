# Access Control in the API, Not the Parser

Date: 2026-12-15

Status: Draft

Amends [ADR 27](027-access-control.md): replaces its decision on parse-time reads.

## Context

ADR 27 made parse-time reads (parser functions and Lua) follow the reader's `read` permission. This has two costs:

- **Cache fragmentation.** MediaWiki's parser cache holds one output per page and set of parser options, so output
  that depends on the reader needs a copy per access class, or no cache: wikis whose permission hooks decide per
  account run without one. Every permission shape meets this limit.
- **Access control MediaWiki does not attempt.** MediaWiki's own wikitext ignores read restrictions at parse time: a
  transcluded page shows to every reader of the page that includes it. ADR 27's access classes, their cache key and
  the rules for whom a parse runs as give parse-time NeoWiki data a protection that wikitext does not have.

These costs compound as more rendering moves into the parse. Query result visualization
([#809](https://github.com/ProfessionalWiki/NeoWiki/issues/809)) and a scriptable View Type
([#796](https://github.com/ProfessionalWiki/NeoWiki/issues/796)) would both render there, so each page that uses them
would hold a copy per access class, parsed again whenever what it shows changes. On a wiki without a parser cache, all
of it would be parsed on every view.

Query results also cost more in the parser cache than other content, whoever reads them:

- **Graph writes drop whole pages.** Unless NeoWiki tracks which writes affect which query, every graph write drops
  every page that shows one, including writes that leave its results unchanged. However precise the tracking, each
  drop costs a full parse of the page on its next view, rerunning all its queries, so how soon readers see fresh
  results depends on everything else the page renders.
- **Nothing is shared between pages.** The parser cache keeps whole pages, so pages that run the same query each run
  it and hold its results.
- **Derived data lags.** Dropping a page refreshes only its HTML. Categories and links that query results add wait
  for the page's next edit or links update, since updating them on every write would reparse every query page at once.

Views ([ADR 18](018-views.md)) already take the other route: they render in the browser from the REST API, where every
request knows its reader.

## Decision

- **Parse-time reads do not depend on the reader.** The parser functions and the Lua library read NeoWiki data as
  transclusion reads pages, without the reader's permissions, so parse output is the same for every reader. Data on
  another page in a non-includable namespace (`$wgNonincludableNamespaces`) reads as absent, as that page cannot be
  transcluded, and raw queries run only where the anonymous user holds `neowiki-query`.
- **Data that depends on the reader, and query result visualizations, stay out of the parse output** and reach the
  page per request, as Views do through the REST API.
- **The API caches data in a form that does not depend on the reader, and checks the reader's permissions on what it
  takes from that cache.** Its checked responses may be cached at the edge for logged-out readers, as logged-out page
  views are.

ADR 27 rejected caching a shared copy and trimming it per reader, because categories, page properties and Lua
branches derived from the copy leak past any trim. Data in the API's cache has no such consumers: it leaves the
server only after the reader's checks.

## Consequences

- Categories, page properties and links derived from parse-time reads are the same in every parse, including on wikis
  the anonymous user may not read ([#1378](https://github.com/ProfessionalWiki/NeoWiki/issues/1378)).
- A query's results can be cached once for every page and reader that runs it, and expired by a graph write without
  reparsing any page.
- A page that reads a restricted Subject shows it to all its readers, and any editor can see it in a preview, as with
  a transcluded page. Making a restricted namespace non-includable keeps its Subjects out; restrictions by page or
  through per-account hooks do not.
- Subjects in non-includable namespaces, and raw queries on a wiki that narrows `neowiki-query`, are absent from every
  parse, even for readers allowed them. Wikitext and Lua that work on them have no route through the API.
- Narrowing a page's access neither reparses the pages that show its data nor purges responses cached for logged-out
  readers; both keep the data until refreshed. Every other API response follows the change on the next request.

## Alternatives Considered

- **Keep the per-class cache, narrowed to pages that read restricted content**: fewer copies on public wikis, but
  wikis with restricted content keep every cost above.
- **A fixed reader for parse-time reads**: the anonymous user where it may read the page, otherwise a designated
  account with only the `user` group's rights, with the page's own Subjects read in full. It protects restricted
  Subjects without configuration, but the wiki must keep that account to the `user` group's rights, and Subjects the
  fixed reader may not read come out empty at parse time even for readers who may read them.
- **Parse-time reads as the revision's author**: an editor could only show what they may read, but a page's output
  would change with whoever saved it last, so a small fix by an editor with less access empties values for every
  reader.
- **Parse-time reads of the page's own Subjects only**, everything else through the API: safe without configuration,
  but every wiki loses `{{#neowiki_value}}` and `{{#subject_label}}` on other pages, the Lua functions that read
  other pages or run queries, the raw query parser functions, and any View or query result rendered at parse time.
- **No parser cache on wikis with restricted content**: every view pays a full parse of the page, on top of the View
  requests it makes anyway, and nothing detects a wiki that needs this but runs with the cache on
  ([ADR 27](027-access-control.md)).
- **Reject cached output per reader on lookup** ([#1405](https://github.com/ProfessionalWiki/NeoWiki/issues/1405)):
  readers whose access differs evict each other's entries, and old-revision views fire no hook to reject them.

## Related

- [ADR 27: Access Control](027-access-control.md)
- [ADR 18: Views and Layouts](018-views.md)
- [#785](https://github.com/ProfessionalWiki/NeoWiki/issues/785) (server-side rendering of Views)
- [#1059](https://github.com/ProfessionalWiki/NeoWiki/issues/1059) (permission checks at parse time)
