---
title: Share a Data Model
order: 5
---

# Share a Data Model

Special:DataModel installs the [Data Model](../glossary.md#data-model) of another wiki from its
[Model Bundles](../glossary.md#model-bundle), updates it when the bundles change, and exports your own. It comes with
the Model Bundles extension, which your wiki's administrator
[loads besides NeoWiki](../operations/installation.md#2-load-the-extension). Installing a bundle takes the
`editsitejson` and `editinterface` rights besides the rights each write takes, such as
`neowiki-controlled-subject-edit` for [Controlled Subjects](../glossary.md#controlled-subject); uninstalling one also
takes `delete`. Special:Schemas imports Schemas only, and refers a file that holds more to Special:DataModel.

## Set up a new wiki

Special:DataModel/setup gives a wiki its first Data Model, in steps:

1. How the wiki works: page-first or subject-first, and the data languages. Every first install on a wiki without
   Subjects starts here. Only what you change is saved, on
   [MediaWiki:NeoWiki](../operations/installation.md#on-wiki-settings), as the install's first write, or when you
   finish after starting empty.
2. A model from the catalogs, or none.
3. The destinations whose requirements the model and the installed bundles meet.
4. The chosen bundles and those they require, then the install. Choose items… lets you untick some of their items.

Special:NeoWiki, Special:Schemas and Special:DataModel offer the setup to users who may install bundles while the wiki
names a catalog and has no Schemas and no installed bundle.

## Install a bundle

On Special:DataModel, the Browse tab lists the bundles of the catalogs the wiki names. Install installs one with the
bundles it requires, without a preview unless the wiki has an item with other content or an item cannot be installed;
the bundle's name shows the preview first. Install, above the tabs, takes a file on your computer or a URL, and installs
any file as a Model Bundle, under the name you give it when the file has none.

The preview lists each item of the file, with a checkbox for what installing may write, and compares it with the
wiki:

| Status | Meaning |
|---|---|
| New | The wiki does not have it. It is created unless you untick it. |
| Unchanged | The wiki has it as the file does. |
| Differs | The wiki has it with other content, which it keeps unless you tick the item to take the file's. |
| Conflict | It cannot be written; the preview says why. |

An item is in conflict when it is:

- a Subject whose ID is held by a Subject of another Schema, or by a Dependent Subject of another Subject;
- a Subject with a Dependent Subject whose ID is held by another Subject;
- a Subject with a Dependent Subject whose Schema the wiki does not have as a Schema of Dependent Subjects, unless the
  file creates it;
- a Schema that would change whether its Subjects are dependent;
- owned by another installed bundle;
- on the wiki in a version that cannot be read.

Install is not offered when no item of the file can be written. Items are written one at a time: Schemas, then Layouts,
Mappings and Subjects. A write that fails is reported with its reason, and the others go on. A Schema, Layout, Mapping
or Subject edited since the preview is not overwritten: unless the wiki can merge that edit into the write, the write
fails. A relation to a Subject that neither the file nor the wiki has, or a standalone Subject whose Schema the wiki
lacks, does not stop a write. Installing deletes nothing. Each new Subject gets [a page of its
own](../api/model-bundles.md#subjects).

## Update a bundle

The Installed tab lists the bundles that have another version at the URL they were installed from under Updates
available, with **Update**, which reads the file there. Every bundle offers **Update from file** in its ⋯ menu. For
users who may install bundles, the Data model card on Special:NeoWiki then says Updates available. An update compares
each item three ways: the version the bundle installed, the wiki's version and the file's, whatever the two version
numbers.

| Case | The update |
|---|---|
| Changed in the bundle only | replaces it |
| Changed in the bundle and on the wiki | asks whether to keep the wiki's version or take the bundle's; Show changes shows both |
| Changed alike in both, or in neither | leaves it |
| Changed on the wiki only | leaves it |
| New in the bundle | creates it |
| Left out before, and not on the wiki | asks whether to leave it out or install it |
| No longer in the bundle | asks whether to keep it as the wiki's own or remove it |
| Deleted on the wiki and changed in the bundle | asks whether to keep it deleted or restore it |
| Deleted on the wiki and not changed in the bundle | leaves it |

Update waits until every question has an answer. It is not offered for a file of the installed version that would
change nothing.

Removal is offered whether or not the wiki changed the item, except for a Subject that Subjects outside the bundle
point to, and for a Schema whose Subjects are not all being removed. Removals come after the writes, Subjects first
and Schemas last.

## See what the wiki changed

Each bundle on Special:DataModel links to its page, which compares each item the bundle owns with the version installed
and opens on those the wiki changed or deleted. For users who may install bundles, it also shows any other version at
the bundle's source URL, and its menu's Installation details opens the bundle's
[install record](../api/model-bundles.md#install-record); deleting that page detaches the bundle.

## Export

Special:DataModel first asks whether you export a Model Bundle, which takes a name, or a plain export. It exports the
Schemas and Mappings you choose, all of them unless you untick some: each Schema with its Subjects if you switch that
on, and each Mapping as it is. The Layouts of the chosen Schemas come too, unless you untick them. An export can hold
Mappings alone. Dependent Subjects come with their Host Subjects, and their Schemas with them.
