---
title: Graph Model
order: 6
---
# Graph Model

NeoWiki projects its data into a Neo4j graph for querying ([ADR 3](../adr/003-neo4j-as-graph-database.md)). The graph
is a secondary store; the source of truth is the MediaWiki revision slots it is built from
([ADR 4](../adr/004-use-dedicated-slot.md)).

For definitions of domain terms like Subject, Statement, and Schema, see the [Glossary](../glossary.md).

## Overview

Two node types and two relationship categories:

```
(:Page)-[:HasSubject {isMain, isDependent}]->(:Subject:SchemaName)
(:Subject)-[:PropertyName {id}]->(:Subject)
```

![A Page node with HasSubject edges to a Museum Subject and an Attendance Subject, typed Relation edges from Attendance to Museum and from Museum to a City Subject and to a stub node, and Statement values as node properties](graph-model.svg)

## Page Nodes

Every page is projected as a `:Page` node when it is saved and by
[`RebuildGraphDatabases.php`](../operations/maintenance.md#rebuilding-the-graph), whether or not it holds Subjects. A
failed projection leaves the page with no node, or with one holding an earlier revision's data.

A graph shared by several wikis holds each wiki's pages side by side; see
[Several wikis on one graph](#several-wikis-on-one-graph).

| Property | Neo4j Type | Description |
|----------|------------|-------------|
| `wiki_id` | string | [MediaWiki Wiki ID](https://www.mediawiki.org/wiki/Manual:Wiki_ID) (database name + table prefix) of the owning wiki |
| `id` | integer | MediaWiki page ID (unique per wiki) |
| `name` | string | Full page title, including the namespace prefix (e.g. `Help:Installation`) |
| `namespaceId` | integer | MediaWiki namespace ID of the page (e.g. `0` for the main namespace, `12` for Help) |
| `dbKey` | string | Page title without the namespace prefix, with underscores for spaces (e.g. `Installation_guide` for `Help:Installation guide`) |
| `creationTime` | datetime | When the page was created |
| `lastUpdated` | datetime | When the page was last modified |
| `lastEditor` | string | Username of the last editor, empty where the wiki hides it |
| `categories` | string[] | MediaWiki categories the page belongs to |

## Subject Nodes

Each Subject stored on a page gets a `:Subject` node. Subject nodes carry two labels: `Subject` and the name of their
Schema (e.g. `:Subject:Person`, `:Subject:Company`). The Schema label changes if a Subject's type changes.

A Subject whose Schema cannot be loaded, for example because its Schema page was deleted, has no node, or only a
[stub](#stub-subject-nodes) while other Subjects relate to it, once its page is next saved or the graph
[rebuilt](../operations/maintenance.md#rebuilding-the-graph). A warning on the
[`NeoWiki` channel](../operations/installation.md#logging) names the Schema.

### Fixed properties

| Property | Neo4j Type | Description |
|----------|------------|-------------|
| `id` | string | ID of a Subject of this wiki, 15 characters starting with `s` (unique per wiki) |
| `name` | string | Subject label, where it has one (see below) |
| `wiki_id` | string | [MediaWiki Wiki ID](https://www.mediawiki.org/wiki/Manual:Wiki_ID) of the wiki that owns the Subject |

Only Subjects of this wiki are projected, so `id` is always the bare form, never the `sourceKey:localId` form of a
Subject from another Source ([ADR 23](../adr/023-subject-sources.md)). See [Subject format](subject-format.md#ids).

A Subject need not have a label ([ADR 31](../adr/031-optional-subject-labels.md)). One with no label carries `name`
only as its page's Main Subject, where the value is the prefixed page title and a page move keeps it current. A query
that must name every Subject can fall back to the Schema label:
`coalesce( s.name, head( [ l IN labels( s ) WHERE l <> 'Subject' ] ) )`.

### Dynamic properties

Each non-relation Statement becomes a node property keyed by its Property Name. A `number` Statement with Property
Name "Founded at" and value `2019` becomes the node property `Founded at: 2019`. A key that is not a valid Cypher
identifier must be backtick-escaped when read (`` s.`Founded at` ``).

The PropertyType determines the value's Neo4j type:

| PropertyType | Neo4j value |
|--------------|-------------|
| `text`, `url`, `select` | list of strings |
| `number` | integer or float |
| `boolean` | boolean |
| `date` | list of dates: the earliest day of each value |
| `dateTime` | list of datetimes |
| `edtf` | list of strings (raw EDTF values) |
| `monolingualText` | list of `text@language` strings (`['Zinema@eu']`); split on the last `@` |
| `relation` | stored as a [relationship](#typed-relations), not a node property |

A `date` Statement also writes `<Property Name>_latest`, the latest day of each value in the same order: `Born: 1984`
gives `Born: [1984-01-01]` and `Born_latest: [1984-12-31]`. An `edtf` Statement also writes `<Property Name>_earliest`
and `<Property Name>_latest`: the earliest and latest day of each value that has both, the two lists in the same order
but not aligned with the values. `Created: ['../1900', '1850~']` gives `Created_earliest: [1850-01-01]` and
`Created_latest: [1850-12-31]`. Open intervals and values reaching past the year ±999,999,999 get no days. Where the
Schema or the Subject has a Property of such a name, the key holds that Property instead.

A Property cannot be named after a fixed property: their names are [reserved](schema-format.md#property-names). Names
are case-sensitive, so `s.name` is the Subject's label and `s.Name` a Property named "Name".

Values a PropertyType cannot represent are dropped from the projection: a property whose type has no registered
PropertyType produces no node property, and non-ISO 8601 `date`/`dateTime` parts are omitted from the stored value.
The revision slot stays authoritative.

### Stub Subject nodes

A Subject node can exist as a *stub*: a node stripped down to only its `id` and `wiki_id` properties and the
`Subject` label — no `name`, no Schema label, and no Statement-derived properties. A stub keeps a Subject's identity
available for incoming relations while carrying none of its data. Identify a stub by its lack of a Schema label,
not by a missing `name`: a Subject with no label has none either.

Stubs arise in two ways:

- **Referenced but removed.** When a Subject is removed from its page (or its page is deleted, or its Schema
  [cannot be loaded](#subject-nodes)) but other Subjects still hold relations to it, its node is reduced to a stub
  rather than deleted, and its `HasSubject` and outgoing relationships are removed. This keeps the incoming references
  valid.
- **Referenced but not yet created.** When a Relation targets a Subject that does not exist yet, a stub target node
  is created so the relationship can be stored.

When the real Subject is later saved, its node is upgraded in place: the stub gains its properties and Schema label,
and no duplicate node is created.

A write that strips a stub of its last incoming relation deletes the stub, whether that write removes the referring
Subject, drops the Relation, or retargets it. Removing a set of Subjects referenced only by each other leaves none of
them behind.

## Relationships

### HasSubject

Connects a Page node to each of its Subject nodes.

| Property | Neo4j Type | Description |
|----------|------------|-------------|
| `isMain` | boolean | `true` for the Main Subject, `false` for the page's other Subjects |
| `isDependent` | boolean | `true` for a [Dependent Subject](../glossary.md#dependent-subject), `false` for any other Subject |

A page can have at most one Main Subject and any number of other Subjects
([ADR 7](../adr/007-multiple-subjects-per-page.md)).

### Typed Relations

Subject-to-Subject relationships represent Relations and connect Subjects of the same wiki. The relationship type in
Neo4j is the name of the property holding the Relation (e.g. `Authors`, `Birth place`). A type that is not a valid
Cypher identifier must be backtick-escaped when read (`` -[:`Birth place`]-> ``).

| Property | Neo4j Type | Description |
|----------|------------|-------------|
| `id` | string | Relation ID, 15 characters starting with `r` |

When a Subject is removed while other Subjects still reference it, its node is kept as a
[stub](#stub-subject-nodes) for as long as those references last.

Relation edges to Subjects from another Source ([ADR 23](../adr/023-subject-sources.md)) are not projected yet.

## Several wikis on one graph

A shared graph can hold the pages and Subjects of several wikis, as in a wiki farm; running one is covered in
[Several wikis on one graph](../operations/several-wikis-one-graph.md). A single-wiki install has just one
`wiki_id`.

Page ids and Subject ids are unique only within a wiki — a copied or imported wiki brings the same ids along — so
a node is identified by the `(wiki_id, id)` pair, not `id` alone
([ADR 22](../adr/022-multi-wiki-node-identity.md)). A match on `id` alone can return one node per wiki. Limit a
query to one wiki through `wiki_id` on every node it matches:

```cypher
MATCH (p:Page {wiki_id: 'wiki_a'})-[:HasSubject]->(s:Subject {wiki_id: 'wiki_a'})
RETURN p.name, s.id
```

Omit `wiki_id` to query across wikis, and return or group by it to tell the rows apart.

Relationships stay within a wiki: a `HasSubject` edge connects a page to its own Subjects, and a typed Relation
connects Subjects of the same wiki, so both ends of every relationship share a `wiki_id` and no traversal crosses
from one wiki to another. A Relation naming a Subject id that only another wiki holds connects to a
[stub](#stub-subject-nodes) in its own wiki, not to that wiki's Subject. Combining wikis in one result is a
matter of matching each wiki's nodes and joining on values, not of following edges between them.

Names are per wiki too. Each wiki edits its own Schemas, so the same Schema label or Property Name on two wikis
can stand for different definitions; a query across wikis that matches `:Person` alone mixes both. Pair the label
with `wiki_id`, or match each wiki separately, where the definitions differ.

Built-in namespaces have the same ID on every wiki, so `namespaceId` filters consistently across a shared graph.
Custom namespaces (`$wgExtraNamespaces`) get per-wiki IDs whose meaning can differ between wikis; pair
`namespaceId` with `wiki_id` to filter those unambiguously.

`wiki_id` scopes a query; it does not restrict who may read. A query that omits it reaches every wiki in the
graph, whoever runs it and whichever wiki it runs on.

## Constraints and indexes

Two node uniqueness constraints apply: `(wiki_id, id)` on `:Page` nodes
([ADR 22](../adr/022-multi-wiki-node-identity.md)) and on `:Subject` nodes. An index on `(namespaceId, dbKey)`
serves finding a `:Page` node by its title. All three are created by `update.php` and by `RebuildGraphDatabases.php`,
not by the incremental per-edit projection.

Relation (edge) `id` values carry no uniqueness constraint
([#351](https://github.com/ProfessionalWiki/NeoWiki/issues/351)).

## Related Documentation

- [ADR 3: Neo4j as Graph Database](../adr/003-neo4j-as-graph-database.md)
- [ADR 4: Use Dedicated Slot](../adr/004-use-dedicated-slot.md) — primary storage in MediaWiki revision slots
- [ADR 13: Restrict Neo4j Access](../adr/013-restrict-neo4j-access.md) — backend-only access to Neo4j
- [ADR 22: Multi-wiki Graph Node Identity](../adr/022-multi-wiki-node-identity.md) — per-wiki page identity in a shared graph
- [Subject Format](subject-format.md) — JSON format for Subject data in revision slots
- [Schema Format](schema-format.md) — JSON format for Schema definitions
