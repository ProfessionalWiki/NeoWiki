---
title: Glossary
order: 1
outline: deep
---
# Glossary

Definitions of NeoWiki terms. Concepts are capitalized. Used in the code and UI
([Ubiquitous Language](https://softwaresystemdesign.com/domain-driven-design/ubiquitous-language/)).

## Core concepts

### Subject

Data about one thing. Similar to an Item in Wikibase or a Page/SubObject in SMW.

![A Subject as Special:Subject shows it; callouts name its Label, Schema, ID and Statements](subject.svg)

Subjects have

- A `schema`: reference to a Schema by name. Example: Person, Company, Product, etc.
- An optional `label`: the name of the subject. Example: "John Doe". This is a string, not a reference to a page.
  Without one, the Subject is shown under its page name when it is the page's Main Subject, and otherwise under its
  Schema name — which the UI replaces with the Subject's id in brackets, such as `(s1ab2cd3ef4gh5i)`, to say nobody
  chose it. A page titled with the id of a Subject stored on it names nothing, so its Main Subject is shown the same
  way ([ADR 31](adr/031-optional-subject-labels.md))
- `statements`: a list of Statements
- An `id`: persistent identifier. Subject IDs start with `s` and are always 15 characters long ([ADR 14](adr/014-improved-id-format.md))

*Avoid using these terms as synonyms: "object", "entity", "item"*

#### Statement

A property of a Subject together with its value: one row wherever the Subject is shown.

Statements have

- A `propertyName`. Refers to the Property Definition with the same name in the Subject's Schema.
- A `propertyType`: the type the referenced property had when the Statement was last changed — "the writer's schema".
- A `value` of type Value

Example: Property Name "age" with Value `42` and Property Type `number`.

NeoWiki Statements are not equivalent to Wikibase Statements. The latter have a rank, qualifiers, references, and an ID. For similar modeling, NeoWiki uses Subjects (multiple per page). See [Qualifiers and References](qualifiers-and-references.md) for how to model these.

#### Value

Values have a type, for instance, `string`. This is called the **Value Type**. NeoWiki has a predefined list of
these Value Types; each Property Type stores its values as one of them — a `url` property's value is a StringValue.

String, Relation and MonolingualText Values can hold multiple **parts**. For instance, a `url` property's value could
be `["https://pro.wiki", "https://professional.wiki"]`.

Value Types:

- StringValue, identified with `string`. A collection of strings
- NumberValue, identified with `number`. A single number
- BooleanValue, identified with `boolean`. A single boolean
- RelationValue, identified with `relation`. A collection of Relations
- MonolingualTextValue, identified with `monolingualText`. A collection of texts, each with the BCP 47 tag of the
  language it is in ([ADR 34](adr/034-monolingual-text-value-type.md))
- UnregisteredTypeValue, identified with `unregisteredType`. Holds a Statement's value unchanged while its
  Property Type is not registered on the wiki

Each Relation has

- An `id`: persistent identifier. Relation IDs start with `r` and are always 15 characters long
- A `target`: Subject ID of the referenced Subject

#### Dependent Subject

A Subject that is handled together with its **Host Subject**.

![A Person's editor and its row on the Data tab, both showing its Birth's fields inline, and the Birth on its own on Special:Subject; callouts name the Host Subject, the Dependent Subject and a standalone Subject](adr/035-dependent-subjects.svg)

Schemas define whether their Subjects are Dependent or not ([ADR 35](adr/035-dependent-subjects.md)).

Dependent Subjects are referenced exactly once, always by their Host Subject. They are created, edited, and displayed
with their Host Subject, stored on its page, and deleted with it. They have no label and can never be Main Subject of a page.

Example: Book -> Chapter -> Section

In this example Chapter and Section are Dependent Subjects. Book and Chapter are Host Subjects.

#### Controlled Subject

A Subject whose Schema declares its Subjects controlled. Only users with the right to edit Controlled Subjects can add,
change or remove such Subjects, and make a Schema's Subjects controlled or not. Everyone else can still choose them as
the target of a Relation.

A Schema's Controlled Subjects form a controlled vocabulary, such as a list of materials, each with a label and a URL
property for its authority URI. The options of a Select property are a closed list too, but they are strings stored in
one Schema, editable by whoever may edit that Schema, while relation properties in any Schema can point at Controlled
Subjects.

### Schema

A Schema ([ADR 6](adr/006-schemas.md)) defines a type of Subject. Examples: Person, Company, Product, etc.

![A Schema as its page shows it; callouts name its name, description and Property Definitions, and a Property Definition's property name and Property Type](schema.svg)

Schemas have a name, optional **labels**, a description, and a list of Property Definitions, and declare whether their
Subjects are [Dependent Subjects](#dependent-subject) and whether they are [Controlled Subjects](#controlled-subject).
Labels are what the UI calls the Schema, one per language, as for a Property Definition; references to the Schema use
its name.

#### Property Definition

A Property Definition has:

- A **name**. Example: "Website".
- Optional **labels**: what the UI calls the property, one per language. Example: "Webseite" in German. References
  to the property use its name.
- A **type**: a Property Type. Example: "url".
- Whether a value is **required**.
- An optional **description**.
- An optional **default** Value.
- **Constraints**: validation and data rules specific to the Property Type. Example: `"minimum": 42`. Each carries a
  severity of `error` or `warning` (default `warning`) that decides whether violating it can block a write — see
  [Constraint severity](api/schema-format.md#constraint-severity). Not overridable in Layouts.
- **Display Attributes**: presentation configuration specific to the Property Type. Example: `"precision": 2`,
  `"color": "blue"`. These serve as defaults that can be overridden per-Layout via Display Rules.

#### Property Type

The kind of data a Property Definition holds, and how it is edited and displayed. Examples: "text", "url",
"number", "relation". Extensions can define additional Property Types ([Extending NeoWiki](extending/extending.md)).
Each Property Type stores its values as one of the Value Types.

*Avoid: "Value Format", "format" — former names of this concept.*

#### Violation

A Violation is a single validation finding: a value that does not satisfy one of its Property Definition's
Constraints ([ADR 26](adr/026-validation-severity-levels.md)). Validating a Subject against its Schema yields
Violations; the possible kinds are cataloged in [Validation codes](api/validation-codes.md).

Each Violation carries the **Severity** of the violated Constraint: `warning` Violations inform but never
block, while `error` Violations can block saving, depending on the wiki's validation **Enforcement** setting.

## Pages and display

### Page

A page is an article with a title, as on Wikipedia: the place for free text and for showing Subjects.

![Page with a Main Subject shown as an infobox and a second Subject; callouts name the parts](page-with-subjects.svg)

Pages have

* A **title**: shown in the URL and as the page heading, can be changed by "moving" the page.
* **Content**: the page's text, written in wikitext. Subjects are stored alongside it, not in it
  ([ADR 4](adr/004-use-dedicated-slot.md)).
* **Subjects**: list of Subjects, can be empty ([ADR 7](adr/007-multiple-subjects-per-page.md))
* **Main Subject**: optional identifier of a Subject in the page's Subjects list. Indicates which Subject represents the same entity as the page itself.

### Page-first and subject-first wikis

A wiki-level setting decides which comes first ([ADR 33](adr/033-page-first-and-subject-first-wikis.md)).

**Page-first**: a page is about one thing, and its Subjects hold data about it. A new Subject goes on the page you
create it from. This is the default.

**Subject-first**: each new Subject gets a page of its own, which shows it.

See [how they differ](subject-first-wikis.md).

### View

A View is an on-page rendering of a Subject. Views are placed on wiki pages via the `{{#view}}` parser function, or
automatically for a page's Main Subject where the page does not show it in full. Each View renders a Subject using a
View Type.

A View can optionally reference a Layout to customize which properties are shown and how. Without a Layout, all
properties are shown in Schema-defined order, except those whose values are Dependent Subjects.

#### View Type

The visual format used to render a View. Examples: "infobox", "card", "table". View Types can be defined by extensions.

### Layout

A Layout ([ADR 18](adr/018-views.md)) references a Schema and allows customized display of Subjects that use that
Schema. The link is one-directional: Layouts reference Schemas, Schemas do not reference their Layouts.

Example: A company Schema has many properties. You want to display only some of them in your "Finances" page section.
You create a finances Layout for that company Schema that shows only Revenue, Profit, and Assets.

Layouts have:

- A **name**: the title of the Layout's page, used to reference it ([ADR 17](adr/017-names-as-identifiers.md))
- A **Schema** reference
- A **View Type**
- **Display Rules**: an ordered list that specifies which properties to show and how (see below)
- **Settings**: Layout-level configuration specific to the View Type (e.g., `borderColor` for infobox)
- Optional **description**

*Avoid: "View" — the former name of this concept. A View is now the on-page rendering.*

#### Display Rule

A Display Rule is an entry in a Layout's ordered allowlist: it references a property by name and optionally
overrides its Display Attributes; unspecified ones are inherited from the Property Definition. Unlisted
properties are hidden.

## Query and export

### Graph Store

A Graph Store is a database that NeoWiki projects wiki data into so it can be queried, such as Neo4j or SPARQL-capable
stores. A wiki can have several Graph Stores, each identified by name. Each holds one or more Projections.

*Avoid: "graph database", "graph backend", "triple store" (as names for this concept).*

### Projection

A Projection is a derived, query-optimized copy of the wiki's data in a Graph Store
([ADR 19](adr/019-graph-database-architecture.md)). Page content remains the source of truth; a Projection can
be rebuilt from it at any time. Every Projection is one of two kinds: the built-in **native projection**,
which uses NeoWiki's own vocabulary, or an **ontology projection**, defined by a Mapping. Export and query
surfaces select a Projection by name.

*Avoid: "base mapping", "target ontology" — former names for the native and ontology projections.*

### Mapping

A Mapping defines how Subjects that follow native Schemas are expressed in an established ontology such as EDM
or CIDOC-CRM ([Mapping Format](authoring/mapping-format.md)). Each Mapping is a page in the `Mapping:` namespace
and defines one ontology projection; the Mapping page's title is the projection name.

### Page Property

A key-value pair stored on the Page node in graph Projections. Page Properties are metadata about the wiki page
itself, as opposed to Subject Statements, which are structured data about the entities described on the page.

Built-in Page Properties include `name`, `namespaceId`, `dbKey`, `creationTime`, `lastUpdated`, `categories`, and
`lastEditor`. Extensions can contribute additional Page Properties (see [Extending NeoWiki](extending/extending.md)).

## Sharing a Data Model

### Data Model

A wiki's Schemas, Layouts and Mappings, and the Subjects that belong to the model rather than to the data, such as the
terms of a controlled vocabulary. Special:DataModel lists the Model Bundles it came from, each with its own page.

### Model Bundle

A named set of Schemas, Layouts, Mappings and Subjects in one file, with an optional version, which wikis install and
later update ([ADR 41](adr/041-model-bundles.md)). An update keeps what a wiki changed in the bundle's items unless an
admin chooses to replace it. See [Share a Data Model](guide/share-a-data-model.md).

### Catalog

A published list of Model Bundles a wiki can install, each entry a model or a destination
([Catalogs](api/model-bundles.md#catalogs)).

## Extending

### Source

Where a Subject comes from ([ADR 23](adr/023-subject-sources.md)). A Source produces Subjects and resolves the Schemas
they use. The wiki itself is the default Source, and the one Subjects are created in; extensions register others, each
under a source key that prefixes the Subject IDs from it.

Subjects from another Source are read-only.

## Flagged ambiguities

These terms are current but contested; expect them to change:

- **View Type** may be renamed to "Layout Type"
  ([#925](https://github.com/ProfessionalWiki/NeoWiki/issues/925)).
- "Allow multiple values", the `multiple` schema field, and multi-part Values name one concept three ways
  ([#712](https://github.com/ProfessionalWiki/NeoWiki/issues/712)).
- Subjects have a `label` while Schemas, Layouts, and Mappings have a `name`, and a Subject without a label is shown
  under a computed `displayName` ([#1283](https://github.com/ProfessionalWiki/NeoWiki/issues/1283)).
