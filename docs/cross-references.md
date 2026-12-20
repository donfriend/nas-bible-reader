# Cross-references

Cross-references link a verse to related verses elsewhere in the Bible. The reader shows them in two places:

- **Under each verse**, as small links, when the **Cross-refs** button in the reader toolbar is on. Click it again to hide them. The choice is remembered on that device.
- **Related**: tap any verse and choose **Related** to see all of its cross-references with the verse text and any notes.

## The built-in set

Since version 2.3 the app comes with about 73,000 cross-references, loaded the first time it starts. Nothing to download or import. They were prepared for this app by Claude, an AI model made by Anthropic, in two layers:

- **About 2,300 hand-chosen links** between the most-read verses: Old Testament promises and their New Testament fulfilment, quotations, parallel teachings, and verses on the same theme. Each has a short note saying why the two verses belong together, and these are always listed first.
- **About 70,000 links found by comparing the wording** of the King James text: quotations, parallel passages in the Gospels, Kings and Chronicles, and verses that share unusual words. These are marked "Same wording", "Parallel passage" or "Shared words: …" and are listed after the hand-chosen ones.

They are a study aid, not an authority; check them against Scripture itself. If you'd rather not have them, open **Settings → Cross-references** and click **Remove** next to "Built-in". They stay removed after updates; **Add them back** in the same place restores them.

The sources are in [`scripts/crossrefs`](../scripts/crossrefs): `curated-nt.csv` and `curated-ot.csv` hold the hand-chosen links, `compute.py` finds the wording links, and `build.py` merges them (adding each hand-chosen link in both directions) into `bible/data/crossrefs-builtin.csv.gz`.

## Your own sets

You can import your own sets alongside the built-in one (for example "My AI cross-references" or "Family study") and remove any of them later.

## Importing

1. Open **Settings → Cross-references**.
2. Choose your `.csv` or `.json` file and give the set a name.
3. Tick **Replace a set with the same name** if you're updating a set you imported before.
4. Click **Import cross-references**. The app tells you how many were imported, and lists any rows it couldn't read.

## File format

### CSV

```csv
from,to,note,weight
John 3:16,Romans 5:8,God shows his love through Christ's death,9
John 3:16,1 John 4:9-10,Love made manifest in sending the Son,8
John 3:14,Numbers 21:8-9,Moses lifted up the serpent,9
```

| Column | Required | Meaning |
|---|---|---|
| `from` | yes | The verse the reference is listed under, such as `John 3:16` |
| `to` | yes | The related verse or range, such as `Romans 5:8` or `1 John 4:9-10` |
| `note` | no | A short reason for the link, shown in **Related** and as a tooltip |
| `weight` | no | A number from 1 to 10; higher numbers are listed first |

References can use full names or common abbreviations (`Jn 3:16`, `1 Cor 13:4`, `Ps 23:1`). Put a value in quotes if it contains a comma.

### JSON

```json
[
  {"from": "John 3:16", "to": "Romans 5:8", "note": "God shows his love through Christ's death", "weight": 9},
  {"from": "John 3:14", "to": "Numbers 21:8-9", "note": "Moses lifted up the serpent", "weight": 9}
]
```

## Building cross-references with AI

Paste this prompt into an AI assistant, changing the passage and the number of links as you like. Save its answer as a `.csv` file and import it.

```text
Create cross-references for the Bible passage: John 3 (all verses).

For each verse, list the 3–8 most helpful related verses elsewhere in the Bible:
quotations and allusions, prophecies and their fulfilment, parallel accounts,
the same key word or theme, and passages that explain the verse.

Output ONLY a CSV file with this exact header and no other text:
from,to,note,weight

Rules:
- "from" is the verse in John 3, written like: John 3:16
- "to" is the related verse or a short range, written like: Romans 5:8 or 1 John 4:9-10
- Use standard English book names (KJV book order); never reference a verse that doesn't exist
- "note" is a short reason (under 12 words); wrap it in double quotes if it contains a comma
- "weight" is 1–10, where 10 is the strongest connection
- One cross-reference per line
```

**Check the results.** AI tools sometimes produce references that don't exist or don't fit. The app skips references to verses that don't exist and tells you which lines it skipped, but it can't judge whether a connection is a good one. Read through the **Related** list for a few verses before sharing a set with others.

For a whole book, ask for a few chapters at a time and import each file into the same set name (leave **Replace** unticked so they add up).

[← Back to the project](../README.md)
