---
title: Several wikis on one graph
order: 6
---

# Running several wikis on one graph

Several wikis, as in a wiki farm, can project into one graph store so their data can be queried together. Point
each wiki at the same store: the same Neo4j URLs, or a `$wgNeoWikiSparqlStores` entry for the same endpoint, in
each wiki's `LocalSettings.php` ([Installation](installation.md#optional-connect-a-graph-store)). What the shared
graph holds, and how a query limits itself to one wiki, is in the
[Graph Model](../api/graph-model.md#several-wikis-on-one-graph).

## Give each wiki its own identity

Each wiki needs its own [MediaWiki Wiki ID](https://www.mediawiki.org/wiki/Manual:Wiki_ID) — its database name
plus table prefix. Neo4j nodes carry that ID as `wiki_id`, and it is all that tells one wiki's nodes from
another's, so two wikis with the same Wiki ID overwrite each other's pages and Subjects there. A wiki copied
from another at database level keeps the original's database name and prefix until you change them; give the
copy its own before it writes to the shared graph.

Wikis that share a host also need their own `$wgNeoWikiRdfBaseUri`. It defaults to the wiki's canonical server,
which wikis on one host share, and every RDF IRI a wiki mints lives under it: with the same base URI, the wikis'
IRIs and per-page named graphs collide in a SPARQL store ([RDF Export](../api/rdf-export.md#iri-scheme)). Set a
distinct base URI per wiki, for example one under each wiki's own path:

```php
$wgNeoWikiRdfBaseUri = 'https://example.org/wiki-a';
```

Choose it before the wiki's data is shared or queried by IRI: changing it later changes every IRI the wiki mints.

## Rebuild each wiki separately

[Rebuilding the graph](maintenance.md#rebuilding-the-graph) covers the wiki it runs on and leaves the other
wikis' data in the shared graph alone. Run `update.php` and the rebuild on each wiki when it joins the graph,
after an upgrade that asks for them, and after restoring a wiki from a backup.

Copying a wiki at database level puts nothing of the copy in the graph: the graph holds the original wiki's
projection, under the original's Wiki ID, and the copy enters it only through a rebuild run on the copy — apart
from pages saved on the copy since, which project as they are saved. Pages that arrive by import rather than by
an edit likewise wait for a rebuild.

Emptying the store for a guaranteed-clean rebuild ([Maintenance](maintenance.md#rebuilding-the-graph)) empties
it for every wiki sharing it. Each wiki is then out of the graph until its own rebuild runs, so plan a wipe as
farm-wide work, not as part of rebuilding one wiki.

## Sharing is not access control

A query against the shared graph reaches every wiki in it. Limiting a query to one wiki is the query author's
choice, through `wiki_id` in Neo4j or the wiki's base URI in SPARQL; nothing scopes a query to the wiki it runs
on, and `neowiki-query` is a whole-store read ([Restricted content](restricted-content.md)). Do not put wikis
with different readerships on one graph unless every reader who may query one may see the others' data.
