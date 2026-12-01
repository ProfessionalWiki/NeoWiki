# AGENTS.md

Conventions for authoring demo wiki content under `DemoData/`. `maintenance/ImportDemoData.php`
imports this directory into a running NeoWiki demo wiki to showcase NeoWiki to ECHOLOT/GLAM
partners, knowledge managers, MediaWiki ecosystem evaluators, and live-demo audiences.

## File layout

| Directory | Purpose | Wiki destination |
|---|---|---|
| `Schema/<Name>.json` | Schemas (Subject types, property definitions) | `Schema:<Name>` |
| `Subject/<Name>.json` | The Subjects of one page: `{ "mainSubject": "<id>", "subjects": { "<id>": { "schema", "label", "statements" } } }`. `label` is optional. Optional paired `<Name>.wikitext` for prose. | Main namespace, `<Name>` |
| `Layout/<Name>.json` | Layouts (curated displays for a Schema) | `Layout:<Name>` |
| `Mapping/<Name>.json` | Ontology mappings, one page per target ontology | `Mapping:<Name>` |
| `Page/<Name>.wikitext` | Free-form wiki pages (hubs, references) | Main namespace, `<Name>` |
| `SparqlPage/<Name>.wikitext` | Pages demoing the SPARQL surfaces in the native vocabulary. Imported only when the queried store holds the `native` projection (elsewhere `{{#sparql_raw}}` is unregistered or the queries return no rows). | Main namespace, `<Name>` |
| `EdmSparqlPage/<Name>.wikitext` | Pages demoing SPARQL over the EDM ontology projection, including joins with the native one. Imported only when the queried store holds both projections. | Main namespace, `<Name>` |
| `Module/<Name>.lua` | Scribunto modules | `Module:<Name>` |
| `Template/<Name>.wikitext` | Templates, such as `Gallery`, documented with TemplateData for the visual editor | `Template:<Name>` |
| `MediaWiki/<Name>.wikitext` | Interface pages, such as `Sidebar` (the main menu) | `MediaWiki:<Name>` |
| `MediaWiki/<Name>.css` | Site CSS, per skin (`Vector-2022.css`) or for every skin (`Common.css`) | `MediaWiki:<Name>.css` |

`ImportDemoData.php` reseeds the demo set: it creates and updates pages from these directories, and
deletes pages a previous import created whose source file is now gone. So renaming or removing a
file and re-importing is enough — no database reset needed. Only pages the import itself created
are pruned; a page someone else created — like `Main_Page`, which the installer creates and the
import merely overwrites — is never deleted, even if its source file is removed.

To change `subjectsAreDependent` in an existing Schema, add the Schema under a new name and remove
the old file, whose page the import then deletes. Wikis seeded earlier refuse the change in place.

## Filename and ID conventions

- **Filenames must match the entity's label exactly**, including UTF-8 accents and apostrophes.
  Examples: `Diego_Velázquez.json`, `Musée_d'Orsay.json`, `Starry_Night_Over_the_Rhône.json`.
  Otherwise auto-linked query results and wikilinks dead-end.
- Underscores in filenames render as spaces in page titles.
- **Avoid colons in labels.** MediaWiki interprets a colon in a page title as a namespace prefix.
  Rephrase, e.g. "Lessons from MARC to RDF migration" rather than "MARC to RDF: Lessons learned".

Subject, relation, and option IDs:

- 15 characters total, starting with `s` / `r` / `o` respectively.
- Remaining 14 characters use a 58-character alphabet that excludes look-alikes: no `0`, `O`, `l`, `I`
  (lowercase `o` and `i` are allowed; see `SubjectId`/`RelationId`).
- Existing conventions:
  - Museum corpus uses random ids (e.g. `sEpfwJLnxyQy6vR`).
  - Older corpora group by prefix (`s1demo1...` ACME, `s1demo7...` ACME structural,
    `s1demo8...` research). Pick a fresh group prefix for new corpora.
- The only hard requirement is uniqueness across the dataset.

## Wikitext gotchas

1. **Leading whitespace = `<pre>` block.** Never start a continuation line with whitespace. MediaWiki
   renders any line starting with a space as preformatted. Keep long bullets on a single source line.
2. **`[[Page?action=edit|Label]]` does NOT work.** Internal-link syntax does not accept query
   strings, so the question mark becomes part of the page title. Use external-link syntax with `fullurl`:

   ```wikitext
   [{{fullurl:{{FULLPAGENAME}}|action=edit}} Edit this page]
   [{{fullurl:Some Other Page|action=edit}} Edit some other page]
   ```

3. **Subject pages auto-render their Main Subject infobox** at the top of the page, emitted by
   `NeoWikiHooks::handleContentPage` (`BeforePageDisplay`). Don't `{{#view}}` the same subject in
   the page's wikitext, or you get two infoboxes. Use `{{#view}}` only on plain `Page/` hubs (which
   have no Main Subject) or to embed a different subject.
4. **`{{#view}}` takes one positional Subject ID plus named args.** Write
   `{{#view:id|layout=LayoutName}}` or `{{#view:subject=id|layout=LayoutName}}`. The old
   positional form `{{#view:id|LayoutName}}` is gone and now renders a visible parser error.
5. **Link a conditionally-imported page through `{{#ifexist:}}`.** A plain link to a page from
   `SparqlPage/` or `EdmSparqlPage/` renders as a redlink wherever the import skipped it. Keep the
   whole sentence inside `{{#ifexist:Target|...}}` so it disappears with its target, and keep the space
   between two such sentences outside the braces — ParserFunctions trims its arguments.
6. **Sidebar labels double as element ids.** In `MediaWiki/Sidebar.wikitext` the second field becomes
   the link's `n-<field>` id, which is what carries MediaWiki's accesskey and tooltip. Write
   `recentchanges-url|recentchanges`, not `Special:RecentChanges|Recent changes`, or the keyboard
   shortcut disappears with no other visible change. A sidebar line is transformed before it is split
   on the pipe, so `{{#ifexist:}}` works there too — write the pipe as `{{!}}`, and an entry whose
   target is missing drops out of the menu entirely.
7. **`{{#create_subject}}` on a hub takes `page=new`.** Without `page=`, the creator starts from a
   new page but lets the visitor switch to "This page", which would put their record on the hub;
   `page=new` fixes the choice. Buttons render for everyone; a visitor without edit rights gets a
   permission dialog on click, so a hub needs no sign-in note. Two buttons side by side need a flex
   `<div>` wrapper, since each renders as a block.

## SPARQL gotchas

- Schema and property names become IRIs with their spaces as underscores. Each Schema has its own property
  predicates, prefixed with its name. A relation is a triple straight to the target Subject:

  ```sparql
  SELECT DISTINCT ?Museum ?City WHERE { ?m a neo-schema:Museum ; rdfs:label ?Museum ; Museum:City ?c . ?c rdfs:label ?City }
  ```

- Select `DISTINCT`: on Oxigraph, a Subject whose Schema has an EDM mapping has its `rdfs:label` in both
  projections, so a query that joins on it returns each row twice.
- In a query passed to a module, MediaWiki takes an `=` for a named argument and `}}` for the end of
  the call. Pass a query that needs `=` as `1=<query>`, and write `}}` as `} }`.
- The graph stores can lag after edits. If a query returns 0 rows when you expect data, run
  `make rebuild-graph-databases` from the repo root, then reload.

## Reusable modules

| Module | Purpose | Example invocation |
|---|---|---|
| `Module:NeoWikiDemo` `query` | Renders SPARQL results as a wikitable, a column per selected variable, an underscore in its name shown as a space. The query may use the `rdfs:`, `neo:`, `neo-subj:` and `neo-schema:` prefixes, and a capitalized Schema name as the prefix of its properties, without declaring them. `linkColumns=Col1` wraps the cells of the columns it names, as headed, in `[[...]]`. | `{{#invoke:NeoWikiDemo\|query\|SELECT DISTINCT ?Museum ?Founded WHERE { ?m a neo-schema:Museum ; rdfs:label ?Museum ; Museum:Founded ?Founded }\|linkColumns=Museum}}` |
| `Module:NeoWikiDemo` `gallery` | Shows the images a SPARQL query finds through `{{#gallery}}`, the query taking the same undeclared prefixes as `query`. Optional `size=` sets the thumbnail width. `Template:Gallery` wraps it for the visual editor. | `{{#invoke:NeoWikiDemo\|gallery\|query=SELECT ?title ?image WHERE { ?a Artwork:Image ?image ; rdfs:label ?title }\|size=180}}` |
| `Module:NeoWikiDemo` `subjectTable` | Builds a wikitable from the current page's Subjects (via `mw.neowiki.getSubjects`). Avoids a query when the data is page-local. Optional `schema=` filter, `sortBy=`/`sortDir=` (default `desc`), `numberColumns=` for thousand-separator formatting, `labelColumn=` for a first column, headed by its value, with each Subject's label. | `{{#invoke:NeoWikiDemo\|subjectTable\|schema=Annual attendance\|columns=Year, Visitors\|sortBy=Year\|numberColumns=Visitors}}` |
| `Module:SubjectRow` | Renders a row of Subject views in a centered, scrollable container. Optional `layout=` named arg sets a row default. Append `@LayoutName` to a subject ID to override per view. | `{{#invoke:SubjectRow\|render\|<id1>\|<id2>@LayoutName}}` |
| `Module:Card` | Renders a row of styled cards (used by `Main_Page`). | `{{#invoke:Card\|cards\|card1_title=...\|card1_link=...}}` |
| `Module:LuaExample` | Educational example for the Developers hub showing direct `mw.neowiki` use. | `{{#invoke:LuaExample\|foundedYear\|Rijksmuseum}}` |

## Hub skeleton

Use-case hub pages follow a six-section pattern:

1. **Scenario**. One short paragraph framing who the dataset is for and what story it tells.
2. **Featured**. `{{#invoke:SubjectRow|render|<id>|<id>}}` showing 2 representative subjects.
   **Skip this section on Subject-as-page hubs** (e.g. `ACME_Inc`). The auto-rendered infobox at
   the top already serves as the featured view.
3. **Question Answered**. A natural-language question heading followed by a SPARQL result table.
4. **Browse**. A curated table of subjects in the dataset.
5. **Add your own**. `{{#create_subject: schema=<Schema> | page=new}}` for the hub's central Schema,
   optionally with one sentence on what the form will ask for (relation fields, say).
6. **How this is built**. Links to schemas and layouts, a `Special:Subject/<id>` link for a featured
   Subject whose incoming relations make the point, and an "Edit this page" link.

Use `linkColumns=` on hub-page query tables so subject names render as wikilinks.

## Codex CSS

Always pick design values from [Codex 1.14.0](https://doc.wikimedia.org/codex/v1.14.0/design-tokens/overview.html)
tokens. Don't invent arbitrary colors, spacings, or sizes. MediaWiki 1.43 ships this version.

The Vector skin exposes color and border-color tokens as CSS custom properties at `:root`, without
the `--cdx-` prefix. Spacing, border-radius, font-size, font-weight, and line-height tokens are not
exposed as variables.

For colors and borders, use the CSS variable with a hex fallback so the design degrades gracefully
where Codex isn't loaded:

```css
background: var(--background-color-interactive-subtle, #eaecf0);
border: 1px solid var(--border-color-subtle, #c8ccd1);
color: var(--color-subtle, #54595d);
```

For sizes, spacing, radii, and weights, use the Codex token's value as a numeric literal so the
result still aligns with the design system.

## Subject prose conventions

Prose `.wikitext` files paired with subjects follow Wikipedia conventions:

- **Bold the first mention** of the page's title: `'''Subject Name''' is...`.
- **Wikilink other demo-wiki subjects** on first mention: `[[Page Name]]`, or `[[Page Name|short
  label]]` if the displayed text differs. Link the first occurrence only.
- Don't link the page's own title (Wikipedia self-link rule).
- 1-2 short factual paragraphs. No headings, no markup beyond plain prose.
- Match the existing `Subject/Claude_Monet.wikitext` style.

Reserve prose for subjects visitors are likely to land on (museums, artists, featured publications,
ACME entities). Reference data such as attendance records doesn't need prose; the auto-infobox is
the content.

## Verifying changes

From the repo root:

```sh
# Reseeds the demo set: creates/updates pages and deletes ones the import previously created
# whose source files are gone. Enough on its own after renames or deletions.
make import-demo-data

# Full clean-slate reset: drops the database, reinstalls, and reseeds. Rarely needed.
make reset

# Reproject the graph stores if query results look stale.
make rebuild-graph-databases
```

A successful import ends with `Import finished` and zero `FAILED` lines. The wiki's URL is the one
`make dev` printed, or the `url` that `make worktree-list` reports in the dev-environment repo for a worktree.
