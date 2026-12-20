# Sermons

**Sermons** (in the top menu) helps you plan a sermon around a passage. Each profile has its own sermons.

## Writing

1. On the Sermons page, give the sermon a title and its main passage (for example `Romans 8:28-39`) and click **New sermon**.
2. The editor shows the passage text in the translation you're reading in, then a section for each part:
   - **Big idea**: the whole sermon in one sentence.
   - **Introduction**.
   - **Points**: each has a heading, supporting verses, explanation, illustration and application. Add as many as you need (up to 12); use ↑ ↓ to reorder and ✕ to remove.
   - **Conclusion**, **Call to response**, and free **Notes**.
3. Changes save by themselves a moment after you stop typing ("Saved 8:31 AM" at the top). **Save** saves straight away.

## Study helpers

Beside the editor (on a phone, tap **Study helpers**; it slides up from the bottom):

- **Cross-references** for the passage, with the note on why each is linked. Tap one to add it to the supporting verses of the point you were last working on.
- **Your notes and highlights** on the passage, from the reader.
- **Search the Bible**: search for a word or phrase and tap a result to add it to the current point.

## Preaching and sharing

- **Preach** opens a clean, large-print view for the pulpit: the passage, big idea and outline, with the text of each supporting verse written out. Use **A−** / **A+** to change the size; your choice is remembered on that device.
- **Print** gives a plain printable copy of the same outline.
- **Download Markdown** saves a `.md` file you can open in any editor, paste into a document, or share.

## For developers

Sermons live in `study.sqlite` (table `sermons`; sections are JSON in `body`). The code is in `bible/sermons.py`, the editor script in `bible/static/sermon.js`.

Two hooks are ready for later features:

- `sermons.history_notes(book, chapter)` returns background notes for the History library; the helpers panel shows a "History and background" section when it returns anything.
- `sermons.suggest(sermon, section, point_index)` is the single entry point for AI help, called by `POST /api/sermons/<id>/suggest`. The editor shows **Suggest** buttons only when `sermons.ai_available()` is true (the app config has `AI_PROVIDER` set).
