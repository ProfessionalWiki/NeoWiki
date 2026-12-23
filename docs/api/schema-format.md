---
title: Schema Format
order: 2
---
# Schema JSON Format

Schemas are stored as the JSON content of pages in the Schema namespace (7474), and returned and accepted by the
[Schema REST endpoints](rest-api.md#schemas). For terms like Schema and Property Definition, see the
[Glossary](../glossary.md). A machine-readable JSON Schema for this format is at
[`schemaContentSchema.json`](../../src/Persistence/MediaWiki/schemaContentSchema.json); it checks structure only.
Per-type value constraints (`options`, ranges, string formats, `uniqueItems`) are enforced server-side and reported as
[validation codes](validation-codes.md).

## Top-Level Structure

```json
{
  "description": "Optional description of the schema",
  "propertyDefinitions": {
    "<property-name>": { ... },
    "<property-name>": { ... }
  }
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `description` | string | No | Human-readable description of the schema |
| `labels` | object | No | What the UI calls the Schema, keyed by [language tag](subject-format.md#text-with-language), such as `{ "de": "Unternehmen" }`. Everything else refers to the Schema by its name. |
| `subjectsAreDependent` | boolean | No | Whether the Schema's Subjects are [Dependent Subjects](subject-format.md#dependent-subjects). Set when the Schema is created: a save that changes it is refused. Omitted when `false`. |
| `subjectsAreControlled` | boolean | No | Whether the Schema's Subjects are [Controlled Subjects](../glossary.md#controlled-subject). Creating, deleting or restoring a Schema with it `true`, or a save that changes it, needs the `neowiki-controlled-subject-edit` right. Cannot be `true` together with `subjectsAreDependent`. Omitted when `false`. |
| `propertyDefinitions` | object | Yes | Map of [property names](#property-names) to property definition objects |

## Property names

Property names, the keys of `propertyDefinitions`, match exactly wherever they are used: case, spaces and underscores
count. A save is refused, naming each offending name, when a name:

- is not in canonical form: without Unicode white space (`White_Space`) at either end, with each run of it inside as
  one space (U+0020), in Unicode NFC, and without U+00AD, U+061C, U+115F, U+1160, U+200B, U+200E, U+200F,
  U+202A–U+202E, U+2060–U+2064, U+2066–U+206F, U+3164, U+FEFF, U+FFA0, U+FFF9–U+FFFB, U+1D173–U+1D17A and U+E0001
- is empty
- holds a control character (Unicode `Cc`), a noncharacter, U+FFFD, or one of `# < > [ ] | { }`
- consists of ASCII digits, optionally after `-`, such as `2024`, `-1` or `007`, or is `.` or `..`
- is longer than 255 bytes in UTF-8
- is `id`, `name`, `wiki_id` or `__proto__`; `Name` and `ID` are allowed
- is a near-duplicate of another name of the Schema: the two are equal after NFKC, lowercasing, replacing `ς` with
  `σ`, removing default-ignorable code points (Unicode `Default_Ignorable_Code_Point`), replacing each run of `_` and
  white space with one space, trimming, and NFKC again

`Birth date` and `Birth_date` cannot share a Schema; `Straße` and `STRASSE` can. The rules apply when a Schema is
saved; reading returns names as stored.

## Schema references

Wherever a Schema is named — a Subject's [`schema`](subject-format.md#subject-object) field, an entry of a relation
property's `targetSchemas` — the value is a reference.

A string names a Schema of this wiki by its page title in the Schema namespace, without the namespace prefix. Any
spelling of that title is stored as the title itself — `person` as `Person`, `Person_name` as `Person name` — so a
reference read back can differ from the one written.

A Schema from another Source ([ADR 023](../adr/023-subject-sources.md)) is an object instead:

```json
{ "source": "otherwiki", "name": "Company" }
```

`source` is a source key, written as for a [Subject ID](subject-format.md#ids). Naming this wiki's own Source is the
same reference as the bare name, and is stored as the bare name.

A reference to a Source this wiki does not have resolves to no Schema, reported as
[`schema-not-found`](validation-codes.md#schema-not-found).

## Property Definition

Every property definition carries the common fields below plus the type-specific fields for its `type`.

### Common Fields

| Field | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `type` | string | Yes | - | The property type. See [Property Types](#property-types). |
| `description` | string | No | `""` | Human-readable description of the property |
| `labels` | object | No | `{}` | What the UI calls the property, keyed by [language tag](subject-format.md#text-with-language), such as `{ "de": "Geburtsdatum" }`. Everything else refers to the property by its name. |
| `required` | boolean or object | No | `false` | Whether a value is required. Accepts a [severity](#constraint-severity). |
| `default` | varies | No | `null` | Initial value the Subject editor gives a new Subject. Not applied to Subjects created through the API. |

## Constraint severity

Every Constraint carries a severity of `error` or `warning`, which decides whether violating it can
block a write. Write a Constraint either as the bare value, which keeps the default `warning`, or as
an object carrying the severity:

```json
{
  "type": "number",
  "required": { "severity": "error" },
  "minimum": 0,
  "maximum": { "value": 100, "severity": "error" }
}
```

Boolean Constraints (`required`, `uniqueItems`, `uniqueLanguages`) take no `value` in the object form — writing the
object at all implies `true`. `multiple` constrains when it is `false`, so its object form carries
`"value": false`. Every other Constraint carries its value under `value`, including `options`, whose
`value` is the options array.

The Constraints that accept a severity are `required`, `multiple`, `minimum`, `maximum`, `minPrecision`,
`minLength`, `maxLength`, `uniqueItems`, `uniqueLanguages`, and `options`. Only `select`, `relation` and
`monolingualText` check `multiple`, so a severity on it is inert elsewhere. Severity is a Constraint concept,
so it does not apply to Display Attributes such as `precision`, where it is discarded, nor to the
shape-declaring fields `type` and `targetSchemas`, where it is rejected when the Schema is saved.

Canonical output emits the bare form whenever the severity is the default, so a Schema that sets no
severities round-trips unchanged. Which violation each Constraint produces, and the fixed severities
of the codes no Constraint backs, are covered in
[Validation codes](validation-codes.md#severity-blocking-and-enforcement).

## Property Types

### Text (`text`)

Plain text values.

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `multiple` | boolean or object | `false` | Allow multiple values |
| `uniqueItems` | boolean or object | `false` | Reject duplicate values (only with `multiple`) |
| `minLength` | integer | `null` | Minimum trimmed length of each value |
| `maxLength` | integer | `null` | Maximum trimmed length of each value |

```json
{
  "type": "text",
  "multiple": true,
  "uniqueItems": true,
  "maxLength": 50
}
```

### Text with language (`monolingualText`)

Text values that each carry the language they are in ([ADR 34](../adr/034-monolingual-text-value-type.md)).

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `multiple` | boolean or object | `false` | Allow multiple values |
| `uniqueLanguages` | boolean or object | `false` | At most one value per language (only with `multiple`) |
| `minLength` | integer | `null` | Minimum trimmed length of each text |
| `maxLength` | integer | `null` | Maximum trimmed length of each text |

```json
{
  "type": "monolingualText",
  "multiple": true,
  "uniqueLanguages": true
}
```

### URL (`url`)

URL values.

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `multiple` | boolean or object | `false` | Allow multiple values |
| `uniqueItems` | boolean or object | `false` | Reject duplicate values (only with `multiple`) |

### Number (`number`)

Numeric values (integer or float).

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `precision` | number | `null` | Number of decimal places for display |
| `minimum` | number | `null` | Minimum allowed value (inclusive) |
| `maximum` | number | `null` | Maximum allowed value (inclusive) |

```json
{
  "type": "number",
  "minimum": 0,
  "maximum": 100,
  "precision": 2
}
```

### Select (`select`)

A fixed set of options the user picks from.

```json
{
  "type": "select",
  "options": [
    { "id": "opt_draft",    "label": "Draft" },
    { "id": "opt_review",   "label": "Review" },
    { "id": "opt_approved", "label": "Approved" }
  ]
}
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `options` | `SelectOption[]` | `[]` | The allowed options to choose from |
| `multiple` | boolean or object | `false` | Allow selecting more than one |

Each `SelectOption`:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | Stable identifier, unique within the property. |
| `label` | string | Yes | Display text, unique (case-insensitive, trimmed) within the property. |

A Statement value holds option `id`s; map labels to and from `id`s with the property's `options`. A part that is not
an option `id` is left as sent and reported as [`invalid-option`](validation-codes.md#invalid-option).

### Relation (`relation`)

References to other Subjects.

| Field | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `targetSchemas` | array | Yes | - | One or more distinct [references](#schema-references) to the Schemas a target Subject may follow |
| `multiple` | boolean or object | No | `false` | Allow multiple relations |

```json
{
  "type": "relation",
  "targetSchemas": [ "Person", "Group" ],
  "multiple": true
}
```

Either all target Schemas of a relation property declare their Subjects dependent or none does; a save that mixes
them is refused. Target Schemas that do not exist, or that you may not read, do not count.

### Boolean (`boolean`)

A true/false value. No type-specific fields; `default` may be `true`, `false`, or `null` (no default).

```json
{
  "type": "boolean",
  "default": false
}
```

### Date (`date`)

A calendar date of year, month or day precision: `YYYY`, `YYYY-MM` or `YYYY-MM-DD`, as in XML Schema's `xsd:gYear`,
`xsd:gYearMonth` and `xsd:date`, with no time or timezone (see [`invalid-date`](validation-codes.md#invalid-date)).
`minimum`, `maximum`, and any `default` use the same format.

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `minimum` | string | `null` | Earliest allowed date |
| `maximum` | string | `null` | Latest allowed date |
| `minPrecision` | `"year"` \| `"month"` \| `"day"` | `"day"` | Least precise date allowed |

A date of year or month precision stands for every day in it. It violates `minimum` only when all of those days fall
before the bound, and `maximum` only when all of them fall after it: `1984` satisfies a `minimum` of `1984-06-01`.
A bound of year or month precision covers its whole span, so a `maximum` of `1990` allows `1990-12-31`.

### DateTime (`dateTime`)

A date and time, stored as a strict ISO 8601 / `xsd:dateTime` string with an explicit timezone offset or `Z`
(e.g. `2025-06-15T14:30:00Z`; see [`invalid-datetime`](validation-codes.md#invalid-datetime)). `minimum`, `maximum`,
and any `default` use the same format.

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `minimum` | string | `null` | Earliest allowed datetime |
| `maximum` | string | `null` | Latest allowed datetime |

### EDTF (`edtf`)

A date in Extended Date/Time Format, levels 0, 1 and 2 (e.g. `1985-04-12` or `15XX-12-25`; see [`invalid-edtf`](validation-codes.md#invalid-edtf)). Experimental: a wiki has it only when its administrator turns it on, through either [setting](../operations/installation.md#optional-property-types).

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `showAs` | `"words"` \| `"edtf"` \| `"edtfAndWords"` | `"words"` | How the date shows: in words, as its EDTF, or as both |

## REST API

`GET /neowiki/v0/schema/{schemaName}` wraps this format as `{ "schema": ... }`, or `{ "schema": null }` when the Schema
does not exist or you may not [read](rest-api.md#permissions) it.

`PUT /neowiki/v0/schema/{schemaName}` replaces the whole Schema without checking for changes made since you read it.
It takes the Schema and an optional `comment`, used as the edit summary:

```json
{ "schema": { "description": "...", "propertyDefinitions": { ... } }, "comment": "Add a Website property" }
```

It answers with `{ "schema": ... }`, the saved Schema in the same form as GET. An invalid `schema` is rejected with
`400`, the reason in `messageTranslations`.

## Complete Example

A "Company" schema with various property types:

```json
{
  "description": "A business entity",
  "propertyDefinitions": {
    "Founded at": {
      "type": "number",
      "description": "Year the company was founded"
    },
    "Websites": {
      "type": "url",
      "multiple": true
    },
    "Main product": {
      "type": "relation",
      "targetSchemas": [ "Product" ]
    },
    "Products": {
      "type": "relation",
      "targetSchemas": [ "Product" ],
      "multiple": true
    },
    "Status": {
      "type": "select",
      "options": [
        { "id": "opt_active",    "label": "Active" },
        { "id": "opt_inactive",  "label": "Inactive" },
        { "id": "opt_acquired",  "label": "Acquired" },
        { "id": "opt_dissolved", "label": "Dissolved" }
      ],
      "required": true
    },
    "World domination progress": {
      "type": "number",
      "minimum": 0,
      "maximum": 100,
      "default": 0
    }
  }
}
```

## Related Documentation

- [Subject Format](subject-format.md) — format for the Subject data that follows Schemas.
