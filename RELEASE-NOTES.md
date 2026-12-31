# Release notes

To move an install to a newer version, see [Upgrading](https://neowiki.ai/docs/operations/upgrading).

## NeoWiki 0.2.0

### Highlights

* Multilingual labels for Schemas and properties
* Redesigned Schema and Layout editors, with a live preview of the Layout
* Simultaneous edits to a Subject no longer overwrite each other
* [Controlled Subjects](https://neowiki.ai/docs/operations/installation#user-rights), for controlled vocabularies: by
  default, only administrators can change them
* Dates can be just a year, or a year and month, where the Schema allows it
* Faster page loads, with far less JavaScript
* [RDFS export](https://neowiki.ai/docs/api/rdf-export#schemas-as-rdfs) of Schemas
* Experimental: Model Bundles, to [share Data Models](https://neowiki.ai/docs/guide/share-a-data-model) between wikis
  ([turn them on](https://neowiki.ai/docs/operations/installation#_2-load-the-extension))
* Experimental: EDTF dates, such as "circa 1850" (by Lukas Günther;
  [turn them on](https://neowiki.ai/docs/operations/installation#optional-property-types))

Try NeoWiki at [neowiki.dev](https://neowiki.dev). If you turn on an experimental feature,
[tell us](https://github.com/ProfessionalWiki/NeoWiki/issues) how it goes.

### Upgrading to 0.2.0

Besides the [usual steps](https://neowiki.ai/docs/operations/upgrading), including the graph rebuild, check which of
these apply to you:

* If you use your wiki's RDF, such as in SPARQL queries, add the Schema to property IRIs: `…/prop/Birth_date` is now
  `…/prop/Person/Birth_date`.
* If you run the Docker demo,
  [refresh its content](https://neowiki.ai/docs/operations/upgrading#optional-refresh-the-demo-content): its queries
  use the old IRIs.
* If scripts change Subjects through the REST API, have them send
  [`baseRevisionId`](https://neowiki.ai/docs/api/subject-format#edit-conflicts), which is now required.
* If you use the [MediaWiki MCP Server](https://github.com/ProfessionalWiki/MediaWiki-MCP-Server), update it to 0.22.0
  or later.
* If another extension uses NeoWiki's [JavaScript API](https://neowiki.ai/docs/extending/javascript), make sure it
  supports 0.2.0: the API is smaller, and saving a Subject works differently.
* If you use CirrusSearch, or Lua modules that call `nw.getSchema`, run `php maintenance/run.php refreshLinks` once.
  Both now pick up Schema edits, and the run covers pages saved before the upgrade.
* If several wikis share a Neo4j graph, upgrade and rebuild all of them. Until then, Subjects can be missing or mixed
  up in the graph. Relations to another wiki's Subjects no longer connect in the graph, even after the rebuild.

Your users will notice:

* Edits that add validation errors (not warnings) are now blocked, also through the REST API; set
  `$wgNeoWikiEnforceValidation` to `false` to allow them
* Property names are locked in the Schema editor once Subjects use the Schema; administrators can still rename them
* Dates show in MediaWiki's date format, which
  [you can choose](https://neowiki.ai/docs/operations/installation#date-format)

### Also new

* New Subjects start with the initial values set in their Schema
* The Layout editor can set a property's Display Attributes, such as a number's precision
* [`{{#subject_label}}`](https://neowiki.ai/docs/authoring/parser-functions#subject-label) shows a Subject's label in
  wikitext
* `$wgNeoWikiInitialConstraintSeverity` sets whether new Constraints block edits or only warn
* The Date field accepts written dates, such as "15 June 1984"
* Lists in the editors can be reordered by drag and drop, menu or keyboard
* On subject-first wikis, history and other action pages show the Subject's label instead of its ID

### Fixed

* Saving a Subject no longer alters untouched Date & Time values
* NeoWiki's interface no longer stays blank on slow connections
* Values can be fixed after their property's type changes
* An optional Select value can be cleared
* URLs with `|`, an international domain name or an IPv6 address are accepted
* URLs with characters such as `[` no longer stop their page from updating in Oxigraph
* On wikis behind a CDN or file cache, edit controls no longer go missing for logged-out visitors

* In the Docker demo, `make upgrade version=latest` moves the demo to the newest release and upgrades it, and
  `version=0.2.0` to the release you name. On 0.1.0 and 0.1.1, `make upgrade` ignores `version`, so move to this
  release as [Upgrading](https://neowiki.ai/docs/operations/upgrading) describes
* In the Docker demo, your own MediaWiki settings go in `Docker/LocalSettings.local.php` in place of a
  `LocalSettings.php` mounted through `Docker/docker-compose.yml`, and upgrades keep them. If you mounted one, move
  your settings as [Upgrading](https://neowiki.ai/docs/operations/upgrading) describes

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
