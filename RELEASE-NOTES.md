# Release notes

To move an install to a newer version, see [Upgrading](https://neowiki.ai/docs/operations/upgrading).

## NeoWiki 0.2.0

### Highlights

* Labels per language for Schemas and properties
* Redesigned Schema and Layout editors, with live previews
* Edit conflict handling for Subjects
* Controlled Subjects, which only some users can change
* More flexible dates: just a year or a year and month, and optional EDTF dates
  ([turn it on](https://neowiki.ai/docs/operations/installation#optional-property-types))
* RDFS export of Schemas
* Much less JavaScript on every page
* Experimental: Model Bundles, to share data models between wikis
  ([turn it on](https://neowiki.ai/docs/operations/installation#_2-load-the-extension),
  [guide](https://neowiki.ai/docs/guide/share-a-data-model),
  [give feedback](https://github.com/ProfessionalWiki/NeoWiki/issues))

Try them at [neowiki.dev](https://neowiki.dev).

### Upgrading to 0.2.0

After the [usual steps](https://neowiki.ai/docs/operations/upgrading), including the graph database rebuild:

* Run `php maintenance/run.php refreshLinks` once.
* Add the Schema to property IRIs in your SPARQL queries: `…/prop/Birth_date` is now `…/prop/Person/Birth_date`. In the
  Docker demo, `make import-demo-data` updates the demo's queries and overwrites your edits to the demo pages.
* If several wikis share a Neo4j graph, upgrade and rebuild all of them. Until then, Subjects can be missing or mixed
  up in the graph. Relations to another wiki's Subjects no longer connect in the graph, even after the rebuild.
* If a Mapping's name contains `/`, `#` or `?`, drop its old graph from your SPARQL store after the rebuild.

### Full changelog

#### Changed

* Edits that add validation errors are now blocked; set `$wgNeoWikiEnforceValidation` to `false` to allow them
* Property IRIs in RDF include the Schema
* Dates show in MediaWiki's date format
* Property names are locked in the Schema editor once Subjects use the Schema; administrators can still rename them
* Wikis that share a Neo4j graph each have their own node for a Subject
* Schemas with invalid values can no longer be saved

#### Added

* Labels per language for Schemas and properties, also found by the Schema search
* Edit conflict handling for Subjects
* Live previews in the Schema and Layout editors
* Display settings per Layout, such as a number's precision
* Undo for removed properties in the Schema editor
* Controlled Subjects, which only users with the `neowiki-controlled-subject-edit` right can change
* Dates of just a year, or a year and month
* Initial values for new Subjects
* `$wgNeoWikiInitialConstraintSeverity`, the default severity of new Constraints
* `{{#subject_label}}` parser function
* RDFS export of Schemas
* EDTF dates, off by default
* Model Bundles, experimental and off by default

#### Improved

* The Date field accepts written dates, such as "June 1984"
* Lists can be reordered by drag and drop, menu or keyboard
* More consistent keyboard navigation in the editors
* Clearer Property Type icons, and a better ordered Type selector
* The Schema editor marks the properties that have an error
* The Subject editor disables Save while the edit cannot be saved
* History and other action pages show the Subject's label instead of its ID
* The Docker stack's `server` profile sends pages compressed

#### Fixed

* Schema edits reach the pages, Lua modules and search results that use the Schema
* NeoWiki's interface no longer stays blank on pages that load slowly
* URLs with `|`, an international domain name or an IPv6 address are accepted
* Invalid IRIs in URL values no longer keep a page out of Oxigraph
* Values can be fixed after their property's type changes
* An optional Select value can be cleared
* Saving a Subject no longer alters untouched Date & Time values
* "Recently edited subjects" no longer lists a Subject more than once
* Special:Layouts and Special:Mappings report loading errors
* Edit controls no longer go missing for logged-out visitors behind a CDN or file cache
* Invalid NeoWiki settings are refused on MediaWiki 1.47 too

#### Security

* Reading a Subject at an old revision no longer reaches hidden revisions of other pages

#### For developers

* Breaking: REST writes that change a Subject need `baseRevisionId`
* Breaking: smaller [JavaScript API](https://neowiki.ai/docs/extending/javascript) for extensions
* Extensions can declare the type and label of their Page Properties

## NeoWiki 0.1.1

* On MediaWiki 1.47, pages that place their Main Subject with `{{#main_subject}}` no longer show it twice
* The Subject editor lists each Subject you are editing, with its Schema, and stays still as you switch between them
* The Data tab opens with the page's Main Subject expanded, and hides the empty "Other Subjects on this Page" heading
  from users who cannot edit
* Special:NeoWiki no longer says "No subjects yet." on a wiki that has Subjects
* Values of Property Types from other extensions no longer sometimes show as blank or as "not available on this wiki"
* The interface is available in German (by Klaus Feldmann)
* A SPARQL store that stops responding now delays a save by at most 10 seconds instead of 25
* In the Docker demo, if QLever cannot read its data and fails to start, `make upgrade` rebuilds the data from the wiki
* The Docker demo remembers the extras you last started, such as Neo4j and HTTPS for sharing, even after `make down`,
  until you pass different ones to `make up` or `make upgrade`; if you ran `make down` before this upgrade, see below

### If you ran `make down` before upgrading the Docker demo

A plain `make upgrade` then starts only the default services. If your demo ran more, add it once:

* Neo4j, for Cypher queries: `make upgrade services=qlever,neo`
* Sharing it with others over HTTPS: `COMPOSE_PROFILES=server make upgrade`
* Both: `COMPOSE_PROFILES=server make upgrade services=qlever,neo`

From then on, a plain `make upgrade` keeps them. If you already upgraded without them, run the upgrade again this way.

## NeoWiki 0.1.0

The first release, a beta. Highlights:

* Structured data on wiki pages: Subjects, edited in forms generated from their Schema and versioned with the page
* Schemas with nine Property Types, including relations between Subjects, dates and language-tagged text, and
  constraints that block a save or only warn
* Infoboxes, with Layouts that choose which properties they show and how
* Cypher queries on Neo4j, SPARQL queries on SPARQL 1.1 stores, and RDF export, with Subjects mapped to ontologies such
  as EDM and CIDOC-CRM
* Parser functions, a Lua library, a REST API, and extension points for new Property Types, View Types and graph stores
* A Docker stack with demo data, to try NeoWiki in one command

Try NeoWiki at [neowiki.dev](https://neowiki.dev), or start with
[Installation](https://neowiki.ai/docs/operations/installation). [Capabilities](https://neowiki.ai/capabilities) tours
NeoWiki in depth.

### Docker stacks from before 0.1.0

The Docker stack no longer runs Neo4j, which Cypher queries need, unless you name it in `services=` each time you start
the stack, as in `make upgrade services=qlever,neo`. QLever, its SPARQL store, runs as before.

* Unless you keep Neo4j, run `make down` before `make upgrade`, or its container keeps running unused.
* Existing demo pages query Neo4j. `make import-demo-data` replaces them with pages that query QLever. Pages
  rendered before the import keep their old errors until MediaWiki runs the jobs it queues;
  `php maintenance/run.php runJobs` in `make bash` runs them at once.
