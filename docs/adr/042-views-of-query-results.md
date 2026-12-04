# Views of Query Results

Date: 2026-12-01

Status: Draft

Amends [ADR 18](018-views.md): a View can also render a query result.

## Context

[ADR 18](018-views.md) defines three concepts for Subjects:

* **View**: an on-page rendering of a Subject.
* **View Type**: the visual format a View uses, such as an infobox.
* **Layout**: a saved configuration for the Subjects of one Schema: its View Type, the Display Rules that pick and
  order its properties, and its Settings.

Query results need on-page rendering too: galleries, tables, maps, charts and timelines
([#809](https://github.com/ProfessionalWiki/NeoWiki/issues/809), ECHOLOT
[FR2.7](https://github.com/ECHOLOT-ECCCH/echolot-T2.1-requirements/issues/23) and
[FR2.9](https://github.com/ECHOLOT-ECCCH/echolot-T2.1-requirements/issues/25)).
[PR #1971](https://github.com/ProfessionalWiki/NeoWiki/pull/1971) added a `{{#gallery}}` parser function outside the
View system. Rendering query results outside it has a few issues:

* It repeats ADR 18's concepts under new names: where a rendering is placed, the visual format it uses, and its saved
  configuration. Each of them then has two sets of terms and two implementations to maintain.
* Two names for one idea confuse the people who use, document and develop NeoWiki.
* Extension authors have to learn two registries to add one visual format.

## Decision

* **View**: renders either one Subject or a query result.
* **View Type**: declares what it renders: one Subject, a query result, or both. All View Types share one registry and
  one way to register.

## Consequences

* A View Type for query results can show rows that are Subjects through a View Type that renders one Subject, as a list
  of cards does. One that does not, such as a bar chart, renders the rows' values itself.
* The View Type contract gains a form for query results. Existing View Types render one Subject and keep working
  unchanged.

## Alternatives Considered

* **A separate system for query results**: result formats with their own registry, parameters and saved
  configuration, as SMW's and Cargo's `format=` work. Rejected for the issues in Context, and because a gallery of
  Subjects could not reuse a View Type that renders one Subject, such as a card.

## Related

* [ADR 18: Views and Layouts](018-views.md)
* [#809](https://github.com/ProfessionalWiki/NeoWiki/issues/809): visualization and result format mechanism
* [#925](https://github.com/ProfessionalWiki/NeoWiki/issues/925): renaming View Type to Layout Type
