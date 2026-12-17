---
title: Subject Format
order: 3
---
# Subject JSON Format

Subject data is [stored as JSON](../adr/002-store-data-as-json.md). The REST API returns and accepts the same
shapes; the fields each endpoint adds or ignores are under [REST API](#rest-api).

For Subject, Statement, and Value, see the [Glossary](../glossary.md).

## Top-level structure

A page holds one optional main Subject and zero or more other Subjects
([ADR 007](../adr/007-multiple-subjects-per-page.md)), all in one `subjects` map with `mainSubject` pointing at
the main one.

```json
{
  "mainSubject": "<subject-id>",
  "subjects": {
    "<subject-id>": { ... }
  }
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `mainSubject` | string | No | ID of the page's main Subject. Omitted or `null` when the page has none. |
| `subjects` | object | No | Map of Subject ID to [Subject object](#subject-object). Omitted or empty when the page has no Subjects. |

## Subject object

```json
{
  "label": "Professional Wiki GmbH",
  "schema": "Company",
  "statements": {
    "<property-name>": { ... }
  }
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `label` | string | No | Human-readable label for the Subject. Omitted when the Subject has none. |
| `schema` | string or object | Yes | [Reference](schema-format.md#schema-references) to the Schema the Subject follows. A string for a Schema of this wiki: its page title in the Schema namespace. |
| `statements` | object | No | Map of property name to [Statement object](#statement-object). Omitted when the Subject has none. |

A property mapped to `null` instead of a Statement object is skipped when the JSON is read.

## Statement object

```json
{
  "propertyType": "number",
  "value": 2019
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `propertyType` | string | Yes | The property's type when the value was written — the writer's schema ([ADR 011](../adr/011-include-writers-schema.md)). |
| `value` | varies | Yes | The value, shaped by `propertyType`. See [Value formats](#value-formats). |

## Value formats

`propertyType` holds the property type name, which fixes the `value` shape:

| `propertyType` | `value` |
|----------------|---------|
| `text`, `url`, `select`, `date`, `dateTime`, `edtf` | Array of strings, one per value part. |
| `number` | A single number (integer or float). |
| `boolean` | A single boolean. |
| `relation` | Array of [relation objects](#relations). |
| `monolingualText` | Array of [texts with their language](#text-with-language). |

A multi-part `text` value:

```json
{ "propertyType": "text", "value": [ "First value", "Second value" ] }
```

Every registered PropertyType uses one of these five `value` shapes. A `propertyType` whose PropertyType is not
registered — its extension disabled — keeps the raw value that was stored
([`unregistered-type`](validation-codes.md#unregistered-type)).

### Relations

Each `relation` value is an array of objects pointing at other Subjects:

```json
{
  "propertyType": "relation",
  "value": [
    { "id": "r1demo5rrrrrrr1", "target": "s1demo4sssssss1" }
  ]
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | ID of this relation. |
| `target` | string | Yes | ID of the target Subject. |

### Text with language

Each `monolingualText` value is an array of objects, one per value part:

```json
{
  "propertyType": "monolingualText",
  "value": [
    { "text": "Zinema", "language": "eu" },
    { "text": "Cine", "language": "es" }
  ]
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `text` | string | Yes | The text. Stored trimmed; a part whose text is empty is dropped. |
| `language` | string | Yes | BCP-47-shaped language tag (`^[A-Za-z]{1,8}(-[A-Za-z0-9]{1,8})*$`, e.g. `eu`, `pt-BR`). Stored lowercase. |

The same language may appear more than once; a repeat can draw a
[`single-value-per-language`](validation-codes.md#single-value-per-language) violation. A `language` that does not
match the pattern is rejected with `400`.

## IDs

Subject and Relation IDs are 15-character nanoid-style strings, lexicographically sortable by creation time.
Subject IDs start with `s` (`s1demo5sssssss1`), Relation IDs with `r` (`r1demo5rrrrrrr1`). See
[ADR 014](../adr/014-improved-id-format.md).

A Subject from another Source ([ADR 023](../adr/023-subject-sources.md)) is identified by `sourceKey:localId`, split
at the first colon — `wikibase:Q42`, `otherwiki:s1demo5sssssss1`. The source key is a letter followed by up to 63
letters, digits, underscores or hyphens. The local ID is whatever that Source calls the Subject, up to 256 characters
of `A-Z a-z 0-9` and `. _ ~ - : @ ! $ ( ) * + , ; =` — further colons included. A Subject of this wiki is always
written bare, never `thisWikiId:s1demo5sssssss1`, and the two forms name the same Subject wherever both are accepted.

The keys of a page's `subjects` map are these bare local IDs: a Subject from another Source is fetched from that
Source and is never stored in a page's content. An entry keyed otherwise is skipped when the page is read.

The 15-character grammar, and the creation-time sorting that comes with it, hold for this wiki's Subjects only.

## REST API

### Reading Subjects

`GET /rest.php/neowiki/v0/subject/{subjectId}` returns a top-level `requestedId` and a `subjects` map; each
Subject gains an `id` and a `displayName`, and carries `label` as `null` where the stored JSON omits it. Every
endpoint that returns a Subject object serves this shape.

`displayName` is the name to show, never null: the label where there is one, otherwise the page name for a main
Subject and the Schema name for any other Subject, or for a main Subject whose page is titled with the id of a Subject
stored on it ([ADR 31](../adr/031-optional-subject-labels.md)). `displayNameIsGenerated` is true wherever that Schema
name is used.

`schemaLabels` holds the [labels](schema-format.md#top-level-structure) of the Subject's Schema, keyed by language
tag, where the Schema has any and the reader may read it. Show the Schema, and names composed from it, by its label in
the reader's language, or by `schema` where it has none.

A [Dependent Subject](#dependent-subjects) also carries `hostSubject`: name it after its Schema and its Host Subject,
as in "Birth of Pablo Picasso", rather than by `displayName`. `hostSubject` holds the Host Subject's `id`, `schema`,
`schemaLabels`, `displayName` and `displayNameIsGenerated`, plus its own `hostSubject`, named the same way, where the
Host Subject is a Dependent Subject too. The rows of the Subject lists carry `schemaLabels` and `hostSubject` as well.

- `?expand=page` adds `pageId`, `pageTitle`, and `pageNamespaceId` to each Subject. `pageTitle` is the full page
  title with namespace prefix (e.g. `Help:Installation`); `pageNamespaceId` is the canonical MediaWiki namespace
  ID (e.g. `0` for the main namespace, `12` for Help).
- `?expand=relations` embeds the Subjects this one's relations target, and in turn those that the relations of its
  Dependent Subjects target; see [REST API](rest-api.md#the-expand-parameter) for the shape.
- `?revisionId=` returns the Subject as of that MediaWiki revision; an unknown or unreadable revision returns `404`.
- `?latest=1` returns the Subject as of the hosting page's current revision rather than the one the wiki publishes,
  for editing, when the viewer may see that revision, and that revision's id as a top-level `revisionId`. Combined
  with `revisionId` or `expand=relations` it returns `400`.

### Referencing Subjects

`GET /rest.php/neowiki/v0/subject/{subjectId}/referencingSubjects` returns
`{referencingSubjects: [{subject, propertyNames}], truncated}`: the Subjects whose relations point at the given one,
itself excluded, ordered by name, generated names last, each `subject` carrying its page fields. `truncated` means more
were left out; `false` does not promise there are none. `?limit=` caps the list, 10 by default.

### Creating Subjects

`POST /rest.php/neowiki/v0/page/{pageId}/mainSubject` and `.../{pageId}/subjects` create a Subject on a page, and
`POST /rest.php/neowiki/v0/subjects` creates one together with a page of its own. The body takes `schema` and
[`statements`](#statement-object), both required, plus an optional `label`, an optional `comment` edit summary, and
optional [`dependentSubjects`](#dependent-subjects). Omitting `label`, or passing only whitespace, creates a Subject
with no label.

The server mints the Subject ID unless you pass one:

| Field | Required | Notes |
|-------|----------|-------|
| `id` | No | Subject ID to assign. Well-formed (`400` otherwise) and unused (`409` otherwise). Pre-mint a batch with `POST /rest.php/neowiki/v0/subject-ids` to wire relations before their targets exist. |

`POST /rest.php/neowiki/v0/subjects` also takes an optional `pageTitle`. A page-first wiki titles the new page by
`pageTitle`, else by the label, else by the Subject's ID when there is no label or the label cannot be a
main-namespace title. A subject-first wiki titles it by the Subject's ID, in the `Subject` namespace
[by default](../operations/installation.md#choosing-page-first-or-subject-first), and answers `400` to any
`pageTitle`. A `pageTitle` that cannot be a main-namespace title also answers `400`; a title already taken answers
`409` carrying `pageTitle`; an `id` in use answers `409` without it.

### Writing Subjects

`PUT /rest.php/neowiki/v0/subject/{subjectId}` replaces the Subject's label and statements:

```json
{
  "label": "Updated Label",
  "statements": {
    "Founded at": {
      "propertyType": "number",
      "value": 2019
    }
  },
  "baseRevisionId": 1234,
  "comment": "Optional edit summary"
}
```

| Field | Required | Notes |
|-------|----------|-------|
| `label` | No | Replaces the stored label. Omitted or whitespace-only clears any label the Subject has. |
| `statements` | Yes | Map of property name to Statement; omitted names are deleted. Pass `{}` to clear all. |
| `baseRevisionId` | Yes | The `revisionId` of the `?latest=1` read or the write response the change was made from, not one looked up just before writing. See [Edit conflicts](#edit-conflicts). |
| `dependentSubjects` | No | See [Dependent Subjects](#dependent-subjects). |
| `comment` | No | Edit summary. |

Every endpoint that takes `statements` handles its entries this way:

| Entry | Result |
|-------|--------|
| A property mapped to `null` | Dropped without error |
| A Statement whose value is empty for its type | Dropped without error |
| Anything else that is not a [Statement object](#statement-object) | Rejected with `400` |
| A value whose shape does not match its `propertyType` (see [Value formats](#value-formats)) | Rejected with `400` |
| A key that breaks a [property name rule](schema-format.md#property-names) | Rejected with `400` |

Statement keys are not checked for near-duplicates. For schema/value validation outcomes see
[Validation Codes](validation-codes.md).

A relation may omit `id`; the server generates one. A body that sends the Subject's `id`, `schema` or page fields is
refused with `400`: the first two never change, and the page a Subject is on changes only through
[the move endpoint](rest-api.md).

### Writing one Statement

`PUT /rest.php/neowiki/v0/subject/{subjectId}/statements/{propertyName}` sets a single Statement, leaving the
Subject's label and its other Statements as they are:

```json
{
  "statement": {
    "propertyType": "url",
    "value": ["https://example.com"]
  },
  "baseRevisionId": 1234,
  "comment": "Optional edit summary"
}
```

| Field | Required | Notes |
|-------|----------|-------|
| `statement` | Yes | A [Statement object](#statement-object) carrying a `value`. `propertyType` may be omitted, and then takes the type the Subject's Schema currently gives the property; a property the Schema does not define is rejected with `400`. A value that is empty for its type removes the Statement. |
| `baseRevisionId` | Yes | As for [writing Subjects](#writing-subjects). |
| `comment` | No | Edit summary. |

`DELETE` on the same path removes the Statement and takes only the required `baseRevisionId` and an optional `comment`.
Removing a Statement the Subject does not have succeeds and changes nothing.

Violations in the response cover the whole Subject, not only the property written.

`{propertyName}` is the name, URL-encoded: `Founded at` is `Founded%20at`, not `Founded_at`. `PUT` holds it to the
same rules as a Statement key. A property name containing `/` is not addressable this way on servers that reject
`%2F` in paths; write those Statements with `PUT /subject/{subjectId}`.

### Edit conflicts

A write that takes `baseRevisionId` answers:

| When | Answer |
|------|--------|
| Nothing the write would overwrite changed, though other Subjects on the page may have | `200`, written |
| `PUT /subject/{subjectId}`: the write and the changes since `baseRevisionId` touch different labels, Statements or [Dependent Subjects](#dependent-subjects) | `200`, written, with those changes kept |
| `PUT /subject/{subjectId}`: both set a label or Statement, of the Subject or a Dependent Subject, to different values, or one removed a Dependent Subject the other changed | `409`, nothing written |
| Statement write: the Statement, or a Dependent Subject it reaches, changed | `409`, nothing written |
| `baseRevisionId` is not a revision of the Subject's page | `409`, nothing written |

These `409` bodies carry `revisionId`, which the `409` for a Dependent Subject `id` in use does not:

```json
{
  "status": "error",
  "message": "The Subject changed after the base revision",
  "revisionId": 1240,
  "subject": { "id": "s1demo5sssssss1", "label": "Changed elsewhere", "statements": {} }
}
```

- `subject` is the Subject at `revisionId`, as a write response serves it, without its Dependent Subjects. It is left
  out if you may not read that revision.
- To retry, apply your change to `subject` and send it with `revisionId` as `baseRevisionId`. Resending your original
  change with only `baseRevisionId` updated overwrites the newer edit.

### Dependent Subjects

A Subject whose Schema [declares its Subjects dependent](schema-format.md#top-level-structure) is a
[Dependent Subject](../glossary.md#dependent-subject); any other Subject is standalone. A Dependent Subject has no
label, is never a page's main Subject, and exactly one relation points at it: from its Host Subject on the same page,
through a property whose target Schemas declare their Subjects dependent. Such a property points only at Subjects on
the page of the Subject holding it. A write that breaks any of this is refused with `422` and
[these codes](validation-codes.md#rules-for-dependent-subjects).

The [create](#creating-subjects) and [replace](#writing-subjects) endpoints take an optional `dependentSubjects` list,
written in the same revision as the Subject they create or replace:

```json
{
  "label": "Pablo Picasso",
  "schema": "Person",
  "statements": {
    "Birth": { "propertyType": "relation", "value": [ { "target": "s1demo6sssssss1" } ] }
  },
  "dependentSubjects": [
    { "id": "s1demo6sssssss1", "schema": "Birth", "statements": { ... } }
  ]
}
```

Each item has an `id`, a `schema` that declares its Subjects dependent (`400` otherwise), and
[`statements`](#statement-object). An unused `id`, such as one from `POST /rest.php/neowiki/v0/subject-ids`, creates a
Subject. When replacing a Subject, the `id` of a Dependent Subject of the same Schema that it points at, directly or
through other Dependent Subjects, replaces that Dependent Subject. Any other `id` in use answers `409`. A relation to
another Subject of the same request does not report
[`relation-target-not-found`](validation-codes.md#relation-target-not-found). The response's `subject`, `schema` and
`violations` cover only the Subject the request creates or replaces; violations of a Dependent Subject appear only in a
`422` body.

Every write removes the Dependent Subjects it leaves unreached: those that a standalone Subject on the page pointed at
before the write, directly or through other Dependent Subjects, and none does after it. Dropping the relation to a
Dependent Subject removes it, and deleting a Subject removes its Dependent Subjects; a write that leaves one of its own
`dependentSubjects` unreached is refused instead. These rules never refuse a deletion, and deleting a Dependent Subject
removes the relation to it.

### Write responses

Creating a Subject, writing one, and writing one of its Statements all answer with the Subject as persisted and
the Schema it instantiates, so a client does not have to re-read after a write:

```json
{
  "status": "updated",
  "subjectId": "s1demo5sssssss1",
  "revisionId": 1235,
  "violations": [],
  "subject": { "id": "s1demo5sssssss1", "label": "Updated Label", "displayName": "Updated Label",
               "displayNameIsGenerated": false, "schema": "Company", "pageId": 42,
               "pageTitle": "Help:Installation", "pageNamespaceId": 12, "statements": {} },
  "schema": { "description": "A company", "propertyDefinitions": {} }
}
```

`subject` is the same shape `GET /subject/{subjectId}?expand=page` serves, so it reflects any normalisation the
write applied. Its page fields are omitted when the server cannot resolve the Subject's page. `revisionId` is the
revision the Subject is at after the write, also when the write made no revision. In that case, replacing a Subject
answers `"status": "unchanged"`.

`schema` carries no name of its own — that is the Subject's `schema` field — and is absent when the Schema does
not exist or its page is unreadable. It is the Schema as of the write, which may define properties the client's
copy does not.

## Complete example

A page about Berlin with a main Subject and another Subject for population data:

```json
{
  "mainSubject": "s1demo2sssssss1",
  "subjects": {
    "s1demo2sssssss1": {
      "label": "Berlin",
      "schema": "City",
      "statements": {
        "Country": {
          "propertyType": "text",
          "value": ["Germany"]
        }
      }
    },
    "s1demo2sssssss2": {
      "label": "Latest",
      "schema": "Population",
      "statements": {
        "Population": {
          "propertyType": "number",
          "value": 3677472
        },
        "Date": {
          "propertyType": "text",
          "value": ["2020-12-31"]
        },
        "References": {
          "propertyType": "url",
          "value": ["https://example.com/Pop2020"]
        }
      }
    }
  }
}
```
