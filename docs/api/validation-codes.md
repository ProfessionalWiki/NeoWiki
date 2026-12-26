---
title: Validation Codes
order: 4
---
# Validation Codes

Constraint violations returned by NeoWiki's validation API use stable `code` strings. This document is
the reference for those codes.

Violations are returned by:

- `POST /neowiki/v0/subject/validate` — dry-run validation of a proposed create-shape body.
- `POST /neowiki/v0/subject/{subjectId}/validate` — dry-run validation of a proposed update-shape
  body against an existing Subject's Schema.
- `POST /neowiki/v0/schema/validate` — dry-run validation of a Schema's initial values. Properties without one are not
  reported, not even as `required`.
- `POST /neowiki/v0/subject` and `PUT /neowiki/v0/subject/{subjectId}` — the write endpoints include
  the resulting `violations` array in their `201`/`200` success body. Whether a write with violations
  is rejected is covered under
  [Severity, blocking, and enforcement](#severity-blocking-and-enforcement).
- Every endpoint that writes a page's Subjects, in the `422` body of a write that breaks the
  [rules for Dependent Subjects](#rules-for-dependent-subjects).

The `/validate` endpoints return `200 OK` with a `{violations: [...]}` body whenever the request is
well-formed; violations in the body do not change the HTTP status. `400` is reserved for malformed
input, `403` for a missing right (Schema dry-run), `404` for a missing Subject (update dry-run). A missing Schema is
reported differently per endpoint — see [`schema-not-found`](#schema-not-found). `POST /subject` returns `409` when
the page already has the requested Subject (the create did not run, so the body carries no `violations`).

Each violation in the response has this shape:

```json
{
  "propertyName": "Website",
  "code": "invalid-url",
  "args": [],
  "severity": "error",
  "valuePartIndex": 0
}
```

- `propertyName` is the property name as a string, or `null` for Subject-level violations.
- `code` is one of the stable strings documented below.
- `args` is always present; `[]` when there is nothing to interpolate.
- `severity` is always present and is either `error` or `warning`. See
  [Severity, blocking, and enforcement](#severity-blocking-and-enforcement).
- `valuePartIndex` is the zero-based index of the offending part of a multi-part value. Only the
  codes that document it set it; the key is omitted from the JSON otherwise.
- `subjectId` is the ID of the Subject the violation is on. The
  [codes for Dependent Subjects](#rules-for-dependent-subjects) always set it, as do the violations of
  a [`dependentSubjects`](subject-format.md#dependent-subjects) item. Without it, the violation is on
  the Subject the request creates, replaces or validates, or in a Schema dry-run on the property's initial value.
- `introduced`, in `/subject` dry-run responses only, is `true` when the proposed write adds the violation and
  `false` when the stored Subject already has it. For a new Subject it is always `true`. See
  [Severity, blocking, and enforcement](#severity-blocking-and-enforcement).

## Severity, blocking, and enforcement

Severity decides whether a write can be rejected: warnings never block, errors can. Each code in the
reference below documents its own severity.

Where a violation is backed by a Constraint the schema author writes — `required`, `multiple`, `minimum`,
`maximum`, `minPrecision`, `minLength`, `maxLength`, `uniqueItems`, `uniqueLanguages`, `options` — that author
sets its severity in the Schema, per Constraint, and the default is `warning`. See
[Constraint severity](schema-format.md#constraint-severity) for the JSON. Every other code reports a system condition
rather than a user-correctable Constraint, so its severity is fixed.

Enforcement (`$wgNeoWikiEnforceValidation`, or `enforceValidation` on
[`MediaWiki:NeoWiki`](../operations/installation.md#on-wiki-settings)) is on by default. Under enforcement, a write that
introduces *new* `error` violations is rejected with `422 Unprocessable Entity` and an `{ status, message, violations }`
body, where `violations` carries the full proposed list, not just the newly-introduced ones. Violations already present
on the stored Subject never block, so an already-invalid Subject stays editable, and raising a Constraint's severity
does not make an existing violation count as newly introduced. With enforcement off, a write persists unless it breaks
the [rules for Dependent Subjects](#rules-for-dependent-subjects). See [ADR 21](../adr/021-add-backend-validation.md)
and [ADR 26](../adr/026-validation-severity-levels.md).

## Code reference

### `required`

A property declared `required: true` has no usable value. Fires when the Subject body has no
Statement for the property, and when a Statement is present but its value is empty for its type:
only whitespace (`text`, `date`, `dateTime`, `edtf`), no parts (`url`, `select`, `monolingualText`), no
targets (`relation`), or no value at all (`number`, `boolean`).

`args`: `[]`. `severity`: set by the `required` Constraint (default `warning`).

### `type-mismatch`

The type recorded on the Statement when it was written (ADR 11) no longer matches the type the
Schema currently declares for the property — for example, a Statement written while the property was
a `url`, after the Schema changed the property to `number`. When this fires, it is the only
violation reported for that property: per-type checks and `required` are suppressed.

`args`: `[writerType, currentType]`. `severity`: `error` (fixed).

### `invalid-url`

On `url` properties. A part is not a web address, which consists of `http://`, `https://` or no scheme;
a dotted domain name, IPv4 address, IPv6 address in square brackets or `localhost`; an optional port; and
any path, query and fragment without spaces, ASCII control characters, `<`, `>`, `"` or `\`.

`args`: `[]`. `valuePartIndex`: the offending part. `severity`: `error` (fixed).

### `unique`

On `text` and `url` properties with `uniqueItems` enabled: the value contains duplicate parts.

`args`: `[]`. `severity`: set by the `uniqueItems` Constraint (default `warning`).

### `min-length` / `max-length`

On `text` and `monolingualText` properties. A part's trimmed length — its text's, for
`monolingualText` — is below `minLength` or above `maxLength`. Parts with no text are not
length-checked.

`args`: `[minLength]` / `[maxLength]`. `valuePartIndex`: the offending part. `severity`: set by the
`minLength` / `maxLength` Constraint (default `warning`).

### `min-value` / `max-value`

On `number`, `date`, and `dateTime` properties. The value is below the property's inclusive
`minimum` or above its inclusive `maximum`. A `date` of year or month precision is compared as
[the days it stands for](schema-format.md#date-date).

`args`: `[minimum]` / `[maximum]` — a number for `number` properties, the declared ISO 8601 string
for `date` and `dateTime`. `severity`: set by the `minimum` / `maximum` Constraint (default
`warning`).

### `invalid-option`

On `select` properties. A part is not the `id` of one of the property's `options`.

`args`: `[offendingPart]`. `valuePartIndex`: the offending part. `severity`: set by the `options`
Constraint (default `warning`).

### `single-value-only`

On single-valued (`multiple: false`) `select`, `relation` and `monolingualText` properties: more than
one part (`select`, `monolingualText`) or relation target (`relation`) was supplied.

`args`: `[]`. `severity`: set by the `multiple` Constraint (default `warning`).

### `single-value-per-language`

On multi-valued (`multiple: true`) `monolingualText` properties with `uniqueLanguages` enabled: a part
repeats the language of an earlier part. Tags compare in full: `en-gb` does not repeat `en`.

`args`: `[]`. `valuePartIndex`: the offending part. `severity`: set by the `uniqueLanguages` Constraint
(default `warning`).

### `invalid-datetime`

On `dateTime` properties. The value is not a strict ISO 8601 / `xsd:dateTime` string with an
explicit timezone offset or `Z`. Includes calendar-overflow cases like `2025-02-30T00:00:00Z`,
partial dates (`2025`, `2025-06`, `2025-06-15`), and missing offsets.

`args`: `[]`. `severity`: `error` (fixed).

### `invalid-date`

On `date` properties. The value is not a date of year, month or day precision (`YYYY`,
`YYYY-MM`, `YYYY-MM-DD`). Time or timezone components, calendar overflows like `2025-02-30`, and
other forms such as `1984~` or `1984/1985` are rejected.

`args`: `[]`. `severity`: `error` (fixed).

### `min-precision-month` / `min-precision-day`

On `date` properties. The value is less precise than the property's `minPrecision`, which is
`"day"` when left out: a year alone under `"month"`, or a year or year and month under `"day"`.

`args`: `[]`. `severity`: set by the `minPrecision` Constraint (default `warning`).

### `invalid-edtf`

On `edtf` properties. The value is not valid Extended Date/Time Format (EDTF) at levels 0, 1 or 2.

`args`: `[]`. `severity`: `error` (fixed).

### `unregistered-type`

The property's type has no registered PropertyType — typically the extension providing the type is
disabled. The value cannot be interpreted, so it is preserved verbatim and no other checks run for
the property. A required property of an unregistered type reports this code instead of `required`,
so the Subject stays saveable.

`args`: `[propertyType]`. `severity`: `warning` (fixed).

### `schema-not-found`

The Subject's Schema cannot be loaded — usually deleted or renamed since the Subject
was created, or the Subject was created or imported referencing a Schema that does not (yet) exist. A
[reference](schema-format.md#schema-references) to a Source this wiki does not have reports the same.
The write proceeds and reports the violation; creating or renaming the Schema page, or registering the
missing Source, resolves it.
Subject-level: `propertyName` is `null`.

Returned by the update dry-run and both write endpoints. The create dry-run
(`POST /subject/validate`) instead returns `404`, because there the Schema is the addressed
resource.

`args`: `[schemaName]`. `severity`: `warning` (fixed).

### `relation-target-schema-mismatch`

On `relation` properties. The relation targets a Subject that exists but whose own Schema is none of
the property's `targetSchemas`. A target that cannot be resolved is reported as
[`relation-target-not-found`](#relation-target-not-found) instead.

`args`: `[actualSchema]`. `valuePartIndex`: the offending target. `severity`: `error` (fixed).

### `relation-target-not-found`

On `relation` properties. The relation targets a Subject ID that resolves to no Subject you may
read: either none exists, or the one that does is on a page you cannot read. Deliberately a warning:
pointing at a not-yet-created Subject is wiki-native red-link behavior, and an import may
legitimately mint the target later.

`args`: `[targetId]`. `valuePartIndex`: the offending target. `severity`: `warning` (fixed).

### `relation-target-unresolvable-source`

On `relation` properties. The relation targets a [Subject ID](subject-format.md#ids) whose source key
names a Source this wiki has not registered, so the target cannot be reached at all. Reported instead of
[`relation-target-not-found`](#relation-target-not-found), which is about a Source that could answer and
did not.

Only a violation the edit introduces blocks it, so a Subject that already carries such a target stays
editable.

It is also not Schema-scoped: it is reported for every relation value on the
Subject, including a Statement the Schema does not declare and a Subject whose Schema cannot be
loaded at all. Such a target would be unreadable from the moment it is written, which no later
Schema change fixes.

`args`: `[targetId]`. `valuePartIndex`: the offending target. `severity`: `error` (fixed).

## Rules for Dependent Subjects

A write through any endpoint that breaks a
[rule for Dependent Subjects](subject-format.md#dependent-subjects) is refused with `422`, whatever
the enforcement setting, and its body lists the codes below with the request's other violations.
Only a violation the write introduces refuses it, so a page that already breaks a rule stays
editable. The `/validate` endpoints do not check these rules.

### `dependent-subject-referenced-twice`

A Dependent Subject is the target of more than one relation on its page.

`args`: `[]`. `subjectId`: the Dependent Subject. `severity`: `error` (fixed).

### `dependent-target-not-on-page`

On `relation` properties whose target Schemas declare their Subjects dependent. The relation's
target is not on the page of the Subject holding it, or does not exist. Write a new target in the
same request, in [`dependentSubjects`](subject-format.md#dependent-subjects).

`args`: `[targetId]`. `valuePartIndex`: the offending target. `subjectId`: the Subject holding the
relation. `severity`: `error` (fixed).

### `relation-to-dependent-subject`

On `relation` properties. The relation points at a Dependent Subject from a property whose target
Schemas do not declare their Subjects dependent, or from a property the Schema does not declare.

`args`: `[targetId]`. `valuePartIndex`: the offending target. `subjectId`: the Subject holding the
relation. `severity`: `error` (fixed).

### `dependent-subject-is-main`

A Dependent Subject is its page's main Subject.

`args`: `[]`. `subjectId`: the Dependent Subject. `severity`: `error` (fixed).

### `dependent-subject-has-label`

A Dependent Subject has a label.

`args`: `[]`. `subjectId`: the Dependent Subject. `severity`: `error` (fixed).

### `dependent-subject-without-host`

The write creates a Dependent Subject, or supplies one in
[`dependentSubjects`](subject-format.md#dependent-subjects), that no standalone Subject on its page
points at, directly or through other Dependent Subjects; or it moves a Dependent Subject on its own.
Write a Dependent Subject in the same request as the relation to it; to move one, move its Host
Subject.

`args`: `[]`. `subjectId`: the Dependent Subject. `severity`: `error` (fixed).

## Out-of-schema Statements

A Statement whose property is not declared on the current Schema is ignored — no violation. This is
schema-drift tolerance: a property may have been removed from the Schema while Subjects still carry
old Statements. The exceptions are
[`relation-target-unresolvable-source`](#relation-target-unresolvable-source) and
[`relation-to-dependent-subject`](#relation-to-dependent-subject), reported even for Statements the
Schema does not declare.

## Adding a new validation code

If you're a plugin author (e.g. registering a custom PropertyType) and want to surface a new
violation code:

1. Return a `Violation` from your `PropertyType::validate()` method. Leave `propertyName` as
   `null` — `SubjectValidator` attaches it.
2. Use a short kebab-case code that describes the violated rule, not the implementation
   (`invalid-postcode`, not `regex-failed-1`).
3. Set `args` to the values you'd want interpolated into a user-facing message — the same
   convention as the codes above.
4. If the violation points at a specific part of a multi-part Value, set `valuePartIndex` to
   that part's zero-based index.
5. Set the severity. A `Violation` defaults to `warning`, which never blocks a write. If your code
   is backed by a Constraint the schema author writes, take the configured value with
   `$definition->severityOf( 'yourConstraintKey' )` so authors can make it blocking; if it reports a
   fixed system condition, pass `Severity::Error` or `Severity::Warning` explicitly. Severity applies
   to Constraints only — a severity written on one of your Display Attributes is discarded.
6. Document your new code in your extension's documentation.

RedHerb's `ColorType` (`tests/RedHerb/src/ColorType.php`) is a worked example, including its own
`invalid-color` code.
