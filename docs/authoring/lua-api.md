---
title: Lua API
order: 2
---
# Lua API

NeoWiki provides a Scribunto library at `mw.neowiki` for accessing structured data from Lua
modules. Use Lua when you need to render multiple properties, iterate over collections, or build
custom output. For simple inline values, the [parser functions](parser-functions.md) are usually
enough.

| If you want to... | Use |
|-------------------|-----|
| Read one value from a property | [`nw.getValue`](#nwgetvaluepropertyname-options) |
| Read every value from a multi-valued property | [`nw.getAll`](#nwgetallpropertyname-options) |
| Get a page's Main Subject (label, schema, all properties) | [`nw.getMainSubject`](#nwgetmainsubjectpagename) |
| Get a Subject by its ID, regardless of which page it's on | [`nw.getSubject`](#nwgetsubjectsubjectid) |
| List every Subject on a page | [`nw.getSubjects`](#nwgetsubjectspagename) |
| Run a read-only Cypher query | [`nw.query`](#nwquerycypher-params) |
| Run a read-only SPARQL query | [`nw.sparqlQuery`](#nwsparqlquerysparql) |
| Inspect a Schema | [`nw.getSchema`](#nwgetschemaname) |
| Read what a View shows, as text | [`nw.getViewStatements`](#nwgetviewstatementssubjectid-layoutname) |
| Render the Views of a Layout | [Lua Views](#lua-views) |

For definitions of terms like Subject, Schema, and Statement, see the [Glossary](../glossary.md).

## Loading the library

```lua
local nw = require('mw.neowiki')
```

`require` fails on a wiki where the library is [removed](../operations/restricted-content.md#removing-the-lua-library).

## Functions

### `nw.getValue(propertyName, options)`

Returns a single scalar value for a property. For multi-valued properties, returns the **first**
value. Use [`nw.getAll()`](#nwgetallpropertyname-options) when you need every value.

| Parameter | Type | Description |
|-----------|------|-------------|
| `propertyName` | string | Required. The name of the property. |
| `options` | table | Optional. `{ page = '...' }` or `{ subject = '...' }`. If both are passed, `subject` takes precedence. |

The current-page (no options) and `{ page = '...' }` forms read the page's **Main Subject**; a property
that lives only on another Subject is not found. Use `{ subject = '...' }` to address a specific Subject
(including one that is not the Main Subject) by ID.

#### Returns

The first value of the property, type-converted for Lua:

| Property type | Returned type |
|---------------|---------------|
| `text`, `url`, `date`, `dateTime`, `edtf` | string |
| `select` | string (the option's label, or the stored value when the option cannot be looked up) |
| `number` | number |
| `boolean` | boolean |
| `relation` | string (the target Subject's display name, or its Subject ID when the target cannot be looked up) |
| `monolingualText` | string (the text, without its language) |

Returns `nil` when the Subject does not exist or its page is not readable (see
[Permissions](#permissions)), has no value for the property, or the value is empty.

#### Examples

```lua
nw.getValue('Founded at')                              --> 2005
nw.getValue('Status')                                  --> "Active"
nw.getValue('Process owner')                           --> "Sarah Naumann"
nw.getValue('Status', { page = 'ACME Inc' })           --> "Active"
nw.getValue('City', { subject = 's1abc5def6ghi78' })   --> "Berlin"
```

### `nw.getAll(propertyName, options)`

Returns every value for a property as a 1-indexed Lua table. Even single-valued properties are
wrapped in a 1-element table.

Same parameters and resolution rules as [`nw.getValue()`](#nwgetvaluepropertyname-options).

#### Returns

A 1-indexed Lua table of values, in the order they are stored on the Subject, type-converted as in
`getValue`. For relations, each entry is the target Subject's display name.

Returns `nil` under the same conditions as `getValue`.

#### Examples

```lua
nw.getAll('Websites')
--> { [1] = "https://acme.com", [2] = "https://acme.org" }

nw.getAll('Products')
--> { [1] = "Foo", [2] = "Bar", [3] = "Baz" }

local websites = nw.getAll('Websites')
if websites then
    for _, url in ipairs(websites) do
        mw.log(url)
    end
end
```

### `nw.getMainSubject(pageName)`

Returns the full data of a page's Main Subject as a Lua table.

| Parameter | Type | Description |
|-----------|------|-------------|
| `pageName` | string | Optional. Defaults to the current page. |

#### Returns

A Subject table (see [Subject table format](#subject-table-format)) or `nil` if the page does not
exist, is not readable (see [Permissions](#permissions)), or has no Main Subject.

#### Examples

```lua
local subject = nw.getMainSubject()
if subject then
    mw.log(subject.label)         --> "ACME Inc."
    mw.log(subject.schema)        --> "Company"
end

local other = nw.getMainSubject('Berlin')
```

### `nw.getSubject(subjectId)`

Returns the full data of any Subject by its ID, regardless of which page it lives on.

| Parameter | Type | Description |
|-----------|------|-------------|
| `subjectId` | string | Required. A Subject ID: 15 characters starting with `s` for a Subject of this wiki, or `sourceKey:localId` for one from another [Source](../api/subject-format.md#ids). |

#### Returns

A Subject table (see [Subject table format](#subject-table-format)) or `nil` if no Subject exists
with that ID, the ID is malformed, or its page is not readable (see [Permissions](#permissions)).

#### Examples

```lua
local subject = nw.getSubject('s1abc5def6ghi78')
local sourced = nw.getSubject('otherwiki:s1abc5def6ghi78')
```

### `nw.getSubjects(pageName)`

Returns every Subject on a page, the Main Subject first where the page has one.

| Parameter | Type | Description |
|-----------|------|-------------|
| `pageName` | string | Optional. Defaults to the current page. |

#### Returns

A 1-indexed Lua table of Subject tables (see [Subject table format](#subject-table-format)).
Returns an empty table `{}` (not `nil`) if the page holds no Subjects or is not readable (see
[Permissions](#permissions)), so it's safe to iterate the result directly with `ipairs`.

#### Examples

```lua
for _, subject in ipairs(nw.getSubjects()) do
    if subject.isMainSubject then
        mw.log(subject.label .. ' (main)')
    else
        mw.log(subject.label)
    end
end
```

### `nw.query(cypher, params)`

Runs a read-only Cypher query against the graph database and returns each row as a Lua table. It
is available only when a Neo4j graph backend is configured; on a wiki without one,
`mw.neowiki.query` is nil.

| Parameter | Type | Description |
|-----------|------|-------------|
| `cypher` | string | Required. A Cypher query. Must be read-only (no `CREATE`, `SET`, `DELETE`, etc.). |
| `params` | table | Optional. Parameter name → value. Use `$name` in the query to reference them. |

#### Returns

A 1-indexed Lua table of rows. Each row is a string-keyed table where the keys are the Cypher
`RETURN` aliases. A query with no rows returns `{}`, and so does any query run without the `neowiki-query` right
(see [Permissions](#permissions)), even one that always returns a row, such as a count. Iterating with `ipairs` needs
no `nil` check; reading `rows[1]` does.

Scalar values come back as strings, numbers, booleans, or `nil`. Nested Cypher lists become
1-indexed tables; Cypher maps become string-keyed tables. Graph types convert as follows:

| Cypher type | Lua shape |
|-------------|-----------|
| Node | `{ id, labels, properties }` |
| Relationship | `{ id, type, startNodeId, endNodeId, properties }` |
| Path | `{ nodes, relationships }` |
| `date` | ISO 8601 date string, e.g. `"2023-10-01"` |
| `datetime` / zoned `time` | ISO 8601 string with offset, e.g. `"2023-09-13T14:22:23+00:00"` / `"14:22:23+02:00"` |
| `localdatetime` / `localtime` | ISO 8601 string without offset, e.g. `"2023-09-13T14:22:23"` / `"09:30:00"` |
| `duration` | `{ months, days, seconds, nanoseconds }` |
| `point` | `{ x, y, crs, srid }` (plus `z` for 3D points) |

#### Errors

With the `neowiki-query` right, always throws on failure; wrap in `pcall` if you need graceful degradation.

- Empty or whitespace-only `cypher`.
- Write or non-read-only queries.
- Cypher syntax errors, missing parameters, or database errors.

#### Expensive

Every call counts as an expensive parser function.

#### Examples

```lua
local rows = nw.query( 'MATCH (s:Subject) RETURN s.name LIMIT 5' )

for _, row in ipairs( rows ) do
    mw.log( row['s.name'] )
end
```

```lua
-- Prefer parameterized queries over concatenating values into queries.
local rows = nw.query(
    'MATCH (s:Subject:`ISMS Document`) WHERE $valid IN s.`Valid` RETURN s.name AS name, s.`Expiry date`[0] AS expiry',
    { valid = 'Yes' }
)
```

Integer comparisons need an explicit cast in the query — e.g. `WHERE s.year = toInteger($year)`.

### `nw.sparqlQuery(sparql)`

Runs a read-only SPARQL query against the first configured
[SPARQL store](../operations/installation.md#optional-sparql-graph-stores) and returns the results as a Lua table.
The SPARQL counterpart of `nw.query`. It is available only when a SPARQL store is configured; on a wiki
without one, `mw.neowiki.sparqlQuery` is nil.

| Parameter | Type | Description |
|-----------|------|-------------|
| `sparql` | string | Required. A SPARQL `SELECT` or `ASK` query. Read-only by protocol. `CONSTRUCT` and `DESCRIBE` are not supported. |

#### Returns

The W3C [`application/sparql-results+json`](https://www.w3.org/TR/sparql11-results-json/) document as a
Lua table, preserving its standard structure: `head.vars` and `results.bindings` for a `SELECT`, or
`boolean` for an `ASK`. Every JSON array (`head.vars`, `results.bindings`) is a 1-indexed Lua sequence;
each binding is a string-keyed table of RDF terms (`{ type, value, datatype?, ['xml:lang']? }`). Without the
`neowiki-query` right (see [Permissions](#permissions)), every query returns empty `head.vars` and `results.bindings`
and no `boolean`.

#### Errors

With the `neowiki-query` right, always throws on failure; wrap in `pcall` if you need graceful degradation.

- Empty or whitespace-only `sparql`.
- A query the store rejects (e.g. a SPARQL syntax error), or the store being unavailable.

#### Expensive

Every call counts as an expensive parser function.

#### Named graphs

Pages are projected into named graphs, so which of them an unscoped query reaches depends on the store — see
[RDF Export](../api/rdf-export.md#iri-scheme).

#### Examples

```lua
local results = nw.sparqlQuery(
    'SELECT ?label WHERE { ?s <http://www.w3.org/2000/01/rdf-schema#label> ?label } LIMIT 5'
)

for _, binding in ipairs( results.results.bindings ) do
    mw.log( binding.label.value )
end
```

### `nw.getSchema(name)`

Returns a Schema as a Lua table so a module can inspect it at runtime.

| Parameter | Type | Description |
|-----------|------|-------------|
| `name` | string or table | Required. A Schema name (e.g. `'Company'`), or a Subject's `schema` field, which is a table for a Schema from another Source. |

#### Returns

A Schema table, or `nil` if no Schema with that name exists or its page is not readable (see
[Permissions](#permissions)). An empty or whitespace-only `name`, a table that is not a Schema
reference, a reference to a Source this wiki does not have, and the reserved names `page` and
`subject` all return `nil`. Guard with `if schema then`.

Top-level fields:

| Field | Type | Description |
|-------|------|-------------|
| `name` | string | The Schema name. |
| `description` | string | The Schema description. Omitted when empty. |
| `properties` | table | 1-indexed list of properties, in Schema-defined order. |

Every property entry has `name`, `type`, and `required`, plus `description` and `default` when
those are set. Beyond that core, the fields depend on `type`:

| Property type | Always present | Present only when set |
|---------------|----------------|------------------------|
| `text` | `multiple`, `uniqueItems` | `minLength`, `maxLength` |
| `monolingualText` | `multiple`, `uniqueLanguages` | `minLength`, `maxLength` |
| `url` | `multiple`, `uniqueItems` | — |
| `number` | — | `precision`, `minimum`, `maximum` |
| `date` | — | `minimum`, `maximum`, `minPrecision` (absent means `"day"`) |
| `dateTime` | — | `minimum`, `maximum` |
| `edtf` | — | `showAs` (absent means `"words"`) |
| `select` | `multiple`, `options` (1-indexed list of `{ id, label }` entries) | — |
| `relation` | `multiple`, `targetSchemas` (1-indexed list, each entry like a Subject's [`schema`](#subject-table-format)) | — |
| `boolean` | — | — |

Optional fields are **omitted entirely** when unset, so check with `if prop.description then …`.
`required` is always present, and `multiple`/`uniqueItems`/`uniqueLanguages` are present for the types the table
marks under **Always present**; where present, these boolean flags are emitted even when `false`,
so read them directly rather than testing truthiness. A flag the table does not list for a type is
absent (`nil`), not `false`.

#### Errors

Raises a Lua error only when `name` is missing or not a string. Wrap a computed or possibly-`nil`
name in `pcall`.

#### Expensive

Every call counts as an expensive parser function.

#### Examples

```lua
-- Fetch a Schema and read its first property.
local schema = nw.getSchema( 'Company' )
if schema then
    mw.log( schema.name )                --> "Company"
    mw.log( schema.properties[1].name )  --> first property's name
end
```

```lua
-- Render a property overview for the current page's Main Subject.
local subject = nw.getMainSubject()
local schema = subject and nw.getSchema( subject.schema )

if schema then
    for _, prop in ipairs( schema.properties ) do
        local tag = prop.required and ' (required)' or ''
        mw.log( prop.name .. ' — ' .. prop.type .. tag )
    end
end
```

```lua
-- Read optional fields only after checking they're set.
for _, prop in ipairs( schema.properties ) do
    if prop.type == 'number' and prop.minimum then
        mw.log( prop.name .. ' min: ' .. prop.minimum )
    end
end
```

### `nw.getViewStatements(subjectId, layoutName)`

Returns the Statements a [View](../glossary.md#view) of a Subject shows with a Layout, their values as text the way the
View shows them.

| Parameter | Type | Description |
|-----------|------|-------------|
| `subjectId` | string | Required. A Subject ID, as for [`nw.getSubject`](#nwgetsubjectsubjectid). |
| `layoutName` | string | Optional. A Layout name. Without one, and for a Layout that does not exist or is not readable, the View shows every Statement with a value. |

#### Returns

A 1-indexed list of `{ property, propertyType, values }` entries, in the order the View shows them, with `values` a
1-indexed list of plain text. Returns `nil` if the Subject does not exist, or it or its Schema is not readable (see
[Permissions](#permissions)).

The View shows the Statements the Layout's Display Rules name, in their order, where the Layout is for the Subject's
Schema; otherwise every Statement with a value, in Schema order, except relations to
[Dependent Subjects](../glossary.md#dependent-subject). Each value reads with the Display Attributes the Layout sets
for its property, and with the Schema's where it sets none:

| Property type | Text |
|---------------|------|
| `number` | With as many decimals as `precision` sets, as entered without it |
| `select` | The option's label, or the stored value when the option cannot be looked up |
| `relation` | The target Subject's display name |
| `boolean` | "Yes" or "No", in the page's language |
| `date` | In the page's language, to the date's precision, e.g. `Jun 15, 2025` |
| `dateTime` | In the page's language, in UTC |
| `edtf` | In words, as written, or both, as `showAs` sets |
| `monolingualText` | The text, without its language |
| Types from other extensions | As the extension's Property Type writes them |

The text is not wikitext: wrap it in `mw.text.nowiki()` before returning it in wikitext.

#### Errors

Raises a Lua error only when `subjectId` is missing or not a string.

#### Expensive

Every call counts as an expensive parser function.

## Lua Views

A Layout with the View Type `lua` renders its Views through a Lua module. Its `module` setting names the module,
as `{{#invoke}}` does:

```json
{
	"schema": "Company",
	"type": "lua",
	"displayRules": [ { "property": "Founded at" }, { "property": "Products" } ],
	"settings": { "module": "CompanyCard" }
}
```

[`{{#view}}`](parser-functions.md#view) with that Layout calls the module's `view` function and shows what it
returns, as `{{#invoke:CompanyCard|view|subject=…|layout=…}}` would. The function gets the Subject ID in
`frame.args.subject` and the Layout name in `frame.args.layout`:

```lua
local nw = require( 'mw.neowiki' )
local p = {}

function p.view( frame )
    local subject = nw.getSubject( frame.args.subject )
    local statements = nw.getViewStatements( frame.args.subject, frame.args.layout )
    if not subject or not statements then
        return ''
    end

    local lines = { "'''" .. mw.text.nowiki( subject.label ) .. "'''" }
    for _, statement in ipairs( statements ) do
        local values = table.concat( statement.values, ', ' )
        table.insert( lines, '* ' .. mw.text.nowiki( statement.property ) .. ': ' .. mw.text.nowiki( values ) )
    end
    return table.concat( lines, '\n' )
end

return p
```

The module runs when the page is parsed, reading under the same [permissions](#permissions) as any module, so
the View shows without JavaScript. On a wiki where the library is
[removed](../operations/restricted-content.md#removing-the-lua-library), the Layout shows as an infobox instead.

## Subject table format

Subject tables returned by `getMainSubject`, `getSubject`, and `getSubjects` have this
structure:

```lua
{
    id = 's1abc5def6ghi78',
    label = 'ACME Inc.',
    storedLabel = 'ACME Inc.',
    schema = 'Company',
    isMainSubject = true,
    statements = {
        ['Headquarters'] = { propertyType = 'text',     values = { [1] = 'Berlin' } },
        ['Founded at']   = { propertyType = 'number',   values = { [1] = 2005 } },
        ['Status']       = { propertyType = 'select',   values = { [1] = 'Active' } },
        ['Websites']     = { propertyType = 'url',      values = { [1] = 'https://acme.com', [2] = 'https://acme.org' } },
        ['Active']       = { propertyType = 'boolean',  values = { [1] = true } },
        ['Motto']        = {
            propertyType = 'monolingualText',
            values = {
                [1] = { text = 'Onwards', language = 'en' },
                [2] = { text = 'Vorwärts', language = 'de' },
            },
        },
        ['Products']     = {
            propertyType = 'relation',
            values = {
                [1] = { id = 'r1...', target = 's1...', label = 'Foo' },
                [2] = { id = 'r1...', target = 's1...', label = 'Bar' },
            },
        },
    },
}
```

Notes:

- `label` is the display name and is never `nil`: a Subject without a stored label takes its page
  name when it is the page's Main Subject, and its Schema name otherwise. `storedLabel` carries the
  stored value and is `nil` when the Subject has none. The REST API splits these the other way:
  `label` is the stored value, `displayName` the display name.
- `isMainSubject` says whether the Subject is the Main Subject of the page it was read from.
- A Subject fetched with [`nw.getSubject`](#nwgetsubjectsubjectid) comes without its page: its
  `isMainSubject` key is absent rather than `false`, and a label-less Main Subject is named after its
  Schema there.
- `schema` is a Schema name for a Schema of this wiki, and a table `{ source = ..., name = ... }` for
  one from another Source. [`nw.getSchema`](#nwgetschemaname) takes either, so
  `nw.getSchema( subject.schema )` works whichever it is.
- `statements` is keyed by property name. `values` within each statement is 1-indexed.
- `propertyType` is the property type at the time the Subject was last edited. If the Schema has
  changed since (e.g. a property was changed from `text` to `select`), older Subjects keep their
  original type until they are re-saved.
- A relation's `label` is the target's display name, and falls back to the target Subject ID when
  the target cannot be looked up at all (e.g. a broken reference).
- A `select` value is the option's label, and falls back to the stored value when the option cannot be looked up.
- A `monolingualText` value keeps its languages here; `nw.getValue` and `nw.getAll` give the text alone.

## Permissions

The [parser function rules](parser-functions.md#permissions) apply: every function reads as the user
the page is parsed for. In Lua, Subjects and Schemas that user cannot read come back as `nil` or an
empty table, a relation to such a Subject shows the Subject ID as its label, and `nw.query` and
`nw.sparqlQuery` return no results without the `neowiki-query` right.

## Performance

Each of these counts as an expensive parser function (against the page's expensive function limit): `nw.query`,
`nw.sparqlQuery`, `nw.getSchema`, `nw.getViewStatements`, and `nw.getSubject` on every call;
`nw.getValue`, `nw.getAll`, `nw.getMainSubject`, and `nw.getSubjects` only when passed a `page`/`subject` option or
page name. Reads of the current page do not count.

## Related Documentation

- [Parser Functions](parser-functions.md) — Wikitext interface to the same data
- [Glossary](../glossary.md) — Definitions of Subject, Schema, Statement, etc.
- [Schema Format](../api/schema-format.md) — How Schemas and properties are defined
- [Subject Format](../api/subject-format.md) — How Subject data is stored
- [Graph Model](../api/graph-model.md) — Neo4j node and relationship structure
