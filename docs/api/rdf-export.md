---
title: RDF Export
order: 7
---
# RDF Export

NeoWiki projects its data to RDF in its own vocabulary — the **native projection**. Each wiki page becomes a named
graph holding its page metadata and its Subjects (one RDF resource each) with their Statements and Relations.

This page is the reference for what NeoWiki emits. Why the IRIs look as they do is in [ADR 36](../adr/036-rdf-iris.md).

For an end-to-end example comparing the native and ontology-mapped output, see the
[Person-to-EDM worked example](../guide/person-to-edm.md).

## Configuration

| Setting | Default | Purpose |
|---|---|---|
| `$wgNeoWikiRdfBaseUri` | the wiki's canonical URL (`$wgCanonicalServer`) | Base URI under which all NeoWiki IRIs are minted. |

## IRI scheme

All NeoWiki IRIs live under `$base` (`$wgNeoWikiRdfBaseUri`). Standard vocabulary (`rdf:`, `rdfs:`, `xsd:`, `owl:`,
`dcterms:`) is used for standard concepts.

| Prefix | Namespace | Used for |
|---|---|---|
| `neo:` | `$base/ontology/` | NeoWiki vocabulary terms (`neo:Page`, `neo:Relation`, `neo:hasSubject`, `neo:source`, …) |
| `neo-subj:` | `$base/entity/` | Subject IRIs (`neo-subj:s1demo8aaaaaab5`) |
| `neo-schema:` | `$base/schema/` | Schema classes (`neo-schema:Person`) and the [Schemas' RDFS description](#schemas-as-rdfs) |
| `{Schema}:` | `$base/prop/{Schema}/` | Property predicates of that Schema (`Person:Birth_date`) |
| `neo-rel:` | `$base/relation/` | Relation node IRIs (`neo-rel:r1demo8aaaaaaD6`) |
| `neo-page:` | `$base/page/` | Page resource IRIs (`neo-page:42`) — the subject of the page-metadata triples |

Each page's named-graph IRI is `$base/graph/{projection}/page/{id}`. The `{projection}` segment is `native` or a
Mapping page name (e.g. `EDM`), encoded like the names below — see [Mapping Format](../authoring/mapping-format.md). The page
*resource* IRI (`neo-page:42`)
stays projection-independent and appears inside the triples.

Nothing is written to the default graph. Stores that fold their named graphs into it answer unscoped queries anyway —
QLever always does, and Oxigraph does with `--union-default-graph` — and on a store that does not, a query reaches
page data only through `GRAPH`. Scope each pattern by the graph holding it rather than wrapping a whole query in one
`GRAPH` block: patterns sharing a block must match within a single page.

In IRIs, Property and Schema names have their spaces replaced by underscores (`Birth date` → `Person:Birth_date`), and
`/`, `#`, `?`, `[`, `]` and characters illegal in an IRI (`%`, `< > " { } | ^ \`, backtick, control characters)
percent-encoded. Non-ASCII Unicode is kept raw, except characters an IRI cannot hold, such as private-use ones, which
are percent-encoded. **Caveat:** the space→underscore step collides when a name already contains an
underscore — `Has author` and `Has_author` share the `Book:Has_author` IRI, which the native projection accepts. The
base URI is trusted admin config and is not encoded.

Turtle and TriG write a Schema's predicates with a prefix named after the Schema where they can
(`Annual_attendance:Year`), and in full otherwise.

A `url` value projects as an **IRI object** (`<https://…>`); a value that is not a valid absolute IRI falls back to
an `xsd:anyURI` literal. The other value types map to `xsd` datatypes: `text`/`select` →
`xsd:string`, `number` → `xsd:decimal` (or `xsd:integer` when fractionless), `boolean` → `xsd:boolean`, `date` →
`xsd:date`, `xsd:gYearMonth` or `xsd:gYear` by the value's precision, `dateTime` → `xsd:dateTime`. Oxigraph leaves
`xsd:gYear` and `xsd:gYearMonth` values out of a `<` or `>` comparison with an `xsd:date`; `YEAR()` covers all three
on Oxigraph and QLever. An `edtf` value projects as its raw string, with the Library of Congress datatype
`http://id.loc.gov/datatypes/edtf/EDTF`. A `monolingualText` value projects instead as one
**language-tagged literal** per part (`"Zinema"@eu`, datatype `rdf:langString`). Extensions map their own property
types via
[`addRdfValueMapper`](../extending/property-types.md#projection). A Statement whose property type has no
registered mapper — including an unregistered type — is omitted from the projection.

A Subject whose Schema cannot be loaded (for example, its Schema page was deleted) is omitted from the projection; a
warning is logged for each on the [`NeoWiki` channel](../operations/installation.md#logging). A triple is omitted
too, with a warning on the same channel, when NeoWiki cannot write one of its IRIs faithfully: for example, the `url`
value `rdfs:label`, whose scheme is one of the document's `@prefix` labels.

## Projected triples

A Subject becomes one RDF resource: its `rdf:type` is its Schema's `neo-schema:` class, and `rdfs:label` is always
emitted. A Subject with no label takes the page name when it is that page's Main Subject and its Schema
name otherwise ([ADR 31](../adr/031-optional-subject-labels.md)). Each Statement adds triples whose predicate is the
property's IRI under the Subject's Schema, one per part of a multi-part Value. The order of the parts is not kept.

A Relation is emitted twice, so that a simple query never has to navigate reification:

| Layer | Triples |
|---|---|
| Direct | `neo-subj:<source> <Schema>:<property> neo-subj:<target>` |
| Reified | `neo-rel:<relationId> a neo:Relation`, carrying `neo:source`, `neo:target`, and `neo:relationType <Schema>:<property>` |

A Relation targeting a Subject from another Source ([ADR 23](../adr/023-subject-sources.md)) names it with that
Source's base URI followed by the Subject's local ID, and is omitted when this wiki does not have that Source.

Page metadata describes the `neo-page:` resource, in the same named graph as the page's Subjects:

| Predicate | Emitted |
|---|---|
| `rdf:type neo:Page` | always |
| `neo:pageName` | when the name is not empty |
| `dcterms:created`, `dcterms:modified` | as `xsd:dateTime`, when the stored timestamp parses |
| `neo:lastEditor` | when not empty |
| `neo:category` | one per category |
| `neo:mainSubject` | when a Main Subject is set and is itself projected |
| `neo:hasSubject` | one per projected Subject, the Main Subject included |

That list is exhaustive. Page Properties contributed by extensions through
[`PagePropertyProvider`](../extending/page-properties.md) reach the Neo4j projection only, and
nothing carries a page's namespace or wiki id.

## Endpoint

Subject data is served as RDF per page or per Subject. Both take the same `projection` and `format` query
parameters. `projection` selects the vocabulary: `native` (the default, described here) or the name of a Mapping page
— see [Mapping Format](../authoring/mapping-format.md); an unknown projection returns `400`. `format` picks the
serialization, falling back to the `Accept` header, then to TriG; a value other than `trig` or `turtle` returns `400`:

| `format` | `Accept` | Content-Type | Named graph |
|---|---|---|---|
| `trig` (default) | `application/trig` | `application/trig; charset=utf-8` | yes |
| `turtle` | `text/turtle` | `text/turtle; charset=utf-8` | no (same triples, no graph wrapper) |

Responses carry `Content-Disposition: inline` with a filename of the page or Subject ID plus the format's
extension (`42.trig`, `42.ttl`). A response that the `Accept` header selected also carries `Vary: Accept`;
passing `format` fixes the serialization, and those responses do not vary.

Both endpoints and the concept-URI negotiator answer one indistinguishable `404` when the page or Subject does
not exist, the caller may not read it, or NeoWiki cannot describe it; a malformed Subject ID returns `400`.

### Page

`GET /rest.php/neowiki/v0/page/{pageId}/rdf`

Returns the page's projection: its page metadata and every Subject on it, in the page's named graph. Under the
native projection, a page holding no Subjects projects to its page metadata alone; an ontology projection emits
no page metadata at all, so the same page projects to an empty graph — a `200`, not a `404`.

```sh
curl 'https://wiki.example/rest.php/neowiki/v0/page/42/rdf?format=turtle'
```

### Subject

`GET /rest.php/neowiki/v0/subject/{subjectId}/rdf`

Returns one Subject's projection: exactly the triples the page export emits for that Subject — its description,
including the native relation reification — with none of the page-metadata triples, in the hosting page's
named graph. Inbound relations pointing at the Subject from elsewhere are not included.

A readable Subject whose Schema has no mapping for the requested ontology target projects to an empty graph —
a `200`, not a `404`.

```sh
curl 'https://wiki.example/rest.php/neowiki/v0/subject/s1demo8aaaaaab5/rdf?projection=EDM'
```

### Dereferencing subject IRIs

Every Subject's `neo-subj:` IRI — `$base/entity/{subjectId}` — is a dereferenceable concept URI. A `GET`
content-negotiates it and answers `303 See Other` with an absolute `Location`:

| `Accept` | Redirects to |
|---|---|
| `application/trig` | the Subject's TriG RDF (`.../subject/{id}/rdf?format=trig`) |
| `text/turtle` | the Subject's Turtle RDF (`.../subject/{id}/rdf?format=turtle`) |
| `text/html`, `*/*`, absent, anything else | the Subject's hosting page in a page-first wiki, `Special:Subject/{id}` in a subject-first one |

TriG wins when both RDF types are acceptable; the RDF redirects use the native projection.

The mode is the wiki operator's choice; see [Choosing page-first or subject-first](../operations/installation.md#choosing-page-first-or-subject-first).

The negotiator is always reachable at the REST path, which needs no server configuration:

```sh
curl -H 'Accept: text/turtle' 'https://wiki.example/rest.php/neowiki/v0/entity/s1demo8aaaaaab5'
```

To make the bare `neo-subj:` IRI dereference, route `/entity/{id}` to that REST path with an internal proxy — a plain
rewrite leaves the path unchanged, so MediaWiki's REST router never matches it. The dev image ships this on Apache
(`mod_proxy` + `mod_proxy_http`); its `/w/` is the dev image's `$wgScriptPath`, which a different install replaces with
its own `rest.php` path:

```apache
RewriteRule ^/?entity/(.+)$ http://127.0.0.1/w/rest.php/neowiki/v0/entity/$1 [P,L]
```

On nginx, add this `location` to the wiki's `server` block, replacing `/w` with the wiki's `$wgScriptPath`:

```nginx
location ~ ^/entity/(.+)$ {
    proxy_pass $scheme://127.0.0.1:$server_port/w/rest.php/neowiki/v0/entity/$1;
    proxy_set_header Host $host;
    proxy_ssl_server_name on;
    proxy_ssl_name $host;
}
```

This applies when `$wgNeoWikiRdfBaseUri` is the wiki's own host (the default); an external or institutional base URI is
the operator's own routing concern.

In a farm that separates its wikis by path, set each wiki's `$wgNeoWikiRdfBaseUri` to include its path, such as
`https://example.org/nl`, and route `/nl/entity/{id}` to that wiki's REST path.

### Finding these exports

Each Subject row on a page's Data tab (`action=subjects`), on Special:Subject and on a page showing its Main Subject
in full carries **JSON** and **RDF** buttons, and the Data tab carries **All as JSON** and **All as RDF** for the whole
page once it holds at least one Subject. The RDF buttons offer Turtle and TriG in `native`, and in the projection of
each Mapping that the viewing user may read and that maps the Schema of an exported Subject. A row's buttons target that
Subject's [JSON](../api/rest-api.md#subjects) and [RDF](#subject) endpoints; the page's buttons target its [Subjects
JSON](../api/rest-api.md#pages-and-subjects) and [RDF](#page). Each Subject row also shows that Subject's `neo-subj:`
IRI with a control that copies it.

Content pages that exist also emit `<link rel="alternate">` autodiscovery tags (Turtle and TriG, native
projection) in the HTML head, on a wiki with a graph database configured.

## Schemas as RDFS

`GET /rest.php/neowiki/v0/schemas/rdfs`

Returns an [RDF Schema](https://www.w3.org/TR/rdf-schema/) description of every Schema you may read, with the native
projection's [IRIs](#iri-scheme). `format` picks the serialization, falling back to the `Accept` header, then to
Turtle; Turtle wins when `Accept` names both, and another `format` value returns `400`:

| `format` | `Accept` | Content-Type |
|---|---|---|
| `turtle` (default) | `text/turtle` | `text/turtle; charset=utf-8` |
| `rdfxml` | `application/rdf+xml` | `application/rdf+xml; charset=utf-8` |

The description opens with an `owl:Ontology` named after the wiki (`$wgSitename`), under the licence `$wgRightsUrl`
names, and versioned by when the newest Schema revision it describes was saved (`owl:versionInfo`,
`dcterms:modified`). Descriptions, and the names of Schemas and properties without labels, are tagged with the wiki's
content language.

Each Schema's class (`neo-schema:Person`) is an `rdfs:Class`, with its description, when it has one, as `rdfs:comment`,
and one language-tagged `rdfs:label` per label of the Schema, or the Schema's name when it has none. Each of its
properties (`Person:Birth_date`) is an `rdf:Property`, with:

| Predicate | Value |
|---|---|
| `rdfs:label` | One language-tagged literal per label (`"Geburtsdatum"@de`), or the property's name when it has none |
| `rdfs:comment` | Its description, when it has one |
| `rdfs:domain` | Its Schema's class |
| `rdfs:range` | The datatype its values [project to](#iri-scheme), `xsd:decimal` for `number`, `rdfs:Resource` for `url`, and for a `relation` whose `targetSchemas` names one Schema of this wiki, that Schema's class |

A `date` property, any other `relation`, and a property of an extension's Property Type have no `rdfs:range`. Nothing
else a Schema holds appears, such as `required`, `multiple` or `options`.

```sh
curl 'https://wiki.example/rest.php/neowiki/v0/schemas/rdfs?format=rdfxml'
```

## Bulk dump

`maintenance/DumpRdf.php` streams the projection of **every** page on the wiki to stdout as TriG, one named graph
per page. Progress goes to stderr. It defaults to the native projection; `--projection=<name>` selects an ontology
projection by its Mapping page name (see [Ontology Mapping](../authoring/mapping-format.md)).

```sh
php maintenance/run.php NeoWiki:DumpRdf > dump.trig
php maintenance/run.php NeoWiki:DumpRdf --projection=EDM > dump-edm.trig
```

## Not covered here

- SPARQL store and live sync (the projection feeds them, but they are a separate concern).
- RDF import.
