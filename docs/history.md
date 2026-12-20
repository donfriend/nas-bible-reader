# History and archaeology notes

In the reader, the **History** button (next to Cross-refs) opens a sheet with the background to the chapter you are reading. On a phone it slides up from the bottom; tap outside it, press × or Escape to close.

Each sheet can show:

- **A chapter note**, when there is one: what was going on in the world at the time, how scholars read the evidence, and where they disagree.
- **Archaeological finds** that bear on the chapter: what each object is, why it matters here, and where you can see it today.
- **About this book**: the setting, date and authorship views for the whole book. Every one of the 66 books has one, so the sheet is never empty.
- **Sources** for each note, so you can read further.

## What's included

The built-in library has a background note for all 66 books and 202 chapter notes, citing 85 archaeological finds, such as the Tel Dan stele, the Mesha Stele, the Siloam inscription, the Lachish letters, the Cyrus Cylinder, the Pilate stone and the Delphi (Gallio) inscription. The notes were prepared by Claude (Anthropic) from museum, university and journal sources, with Wikipedia used for orientation. They are a study aid: where scholars disagree (the date of the exodus, Jericho, Khirbet Qeiyafa, the book of Daniel and others) the notes give the main views side by side. Check the sources for anything important.

The notes live in [`scripts/history`](../scripts/history):

| File | What's in it |
| --- | --- |
| `books.py` | The background note for each book |
| `chapters_ot1.py`, `chapters_ot2.py`, `chapters_nt.py`, `chapters_extra.py` | Chapter notes |
| `finds.py` | Each find: name, what it is, where it is now |
| `sources.py` | Source titles and links (Wikipedia articles are cited as `wp:Article title`) |
| `build.py` | Checks everything and writes `bible/data/history.json.gz` |

After editing, run `python scripts/history/build.py path/to/kjv.sqlite`. It refuses to build if a chapter doesn't exist, a find or source is unknown, or a chapter note is shorter than 80 or longer than 200 words.

## Adding your own notes

You don't need to touch the app to add family notes. Create a file called `history-local.json` in the app's data folder (the folder that holds `study.sqlite`). The app reads it on the fly; your notes appear after the built-in ones, marked **Family note**.

```json
{
  "chapters": {
    "43:3": [
      {
        "title": "Our visit to the Jordan",
        "text": "We stood where John baptised...",
        "finds": [
          {"id": "galilee_boat", "why": "We saw this boat at Ginosar."},
          {"name": "A stone from the river", "what": "A smooth river stone", "where": "Grandma's shelf", "why": "A keepsake from the trip"}
        ],
        "sources": [
          "wp:Jordan River",
          {"title": "Our photo album", "url": "https://example.com/album"}
        ]
      }
    ]
  },
  "books": {
    "43": {"text": "A note about John's Gospel that shows on every chapter of John."}
  }
}
```

- Chapters are keyed `"book:chapter"`, with books numbered 1 (Genesis) to 66 (Revelation); 43 is John.
- A find can refer to a built-in find by `id` (see `scripts/history/finds.py`) or describe its own with `name`, `what` and `where`.
- A source can be a built-in source id, `wp:Article title`, or `{"title": ..., "url": ...}`. Only `http(s)` links are shown.
- If the file isn't valid JSON, it's ignored (the app logs a warning) until you fix it.
