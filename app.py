
from flask import Flask, render_template_string, request, redirect, url_for
import sqlite3
import os

app = Flask(__name__)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "kjv.sqlite")
STUDY_DB = os.path.join(BASE_DIR, "study.sqlite")

BOOKS = [
    "Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy",
    "Joshua", "Judges", "Ruth", "1 Samuel", "2 Samuel",
    "1 Kings", "2 Kings", "1 Chronicles", "2 Chronicles",
    "Ezra", "Nehemiah", "Esther", "Job", "Psalms", "Proverbs",
    "Ecclesiastes", "Song of Solomon", "Isaiah", "Jeremiah",
    "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel", "Amos",
    "Obadiah", "Jonah", "Micah", "Nahum", "Habakkuk",
    "Zephaniah", "Haggai", "Zechariah", "Malachi",
    "Matthew", "Mark", "Luke", "John", "Acts", "Romans",
    "1 Corinthians", "2 Corinthians", "Galatians", "Ephesians",
    "Philippians", "Colossians", "1 Thessalonians",
    "2 Thessalonians", "1 Timothy", "2 Timothy", "Titus",
    "Philemon", "Hebrews", "James", "1 Peter", "2 Peter",
    "1 John", "2 John", "3 John", "Jude", "Revelation"
]

HTML = """
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Holy Bible - King James Version</title>
<style>
body {
    margin: 0;
    background: #f4f0e6;
    color: #302719;
    font-family: Georgia, serif;
}
header {
    background: #493923;
    color: white;
    padding: 22px 12px;
    text-align: center;
}
header h1 { margin: 0; font-size: 30px; }
header p { margin: 7px 0 0; }
main {
    max-width: 850px;
    margin: 24px auto;
    padding: 20px;
}
nav {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    justify-content: center;
    background: #fffdf8;
    padding: 16px;
    border-radius: 10px;
}
select, button {
    padding: 10px;
    font-size: 15px;
    border-radius: 6px;
    border: 1px solid #b6a98e;
}
button {
    background: #f5f2ec;
    color: #59462c;
    cursor: pointer;
}
button:hover { background: #ebe6dc; }
.bookmark-link {
    display: inline-block;
    background: #f5f2ec;
    color: #59462c;
    text-decoration: none;
    padding: 10px 14px;
    border-radius: 6px;
}
.scripture {
    background: #fffdf8;
    padding: 26px;
    margin-top: 20px;
    border-radius: 10px;
    box-shadow: 0 2px 8px #0001;
}
.scripture h2 {
    text-align: center;
    color: #59462c;
    margin-top: 0;
}
.verse {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 21px;
    color: #263f60;
    font-weight: normal;
    line-height: 1.9;
    margin: 16px 0;
}
.number {
    color: #98764b;
    font-size: 13px;
    font-weight: bold;
    vertical-align: super;
    margin-right: 5px;
}
.verse-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
}
.verse-text {
    flex: 1 1 100%;
    background: #edf4fa;
    padding: 8px 10px;
    border-radius: 6px;
}

.highlight-yellow { background: #fff1a8; }
.highlight-green { background: #c9edc5; }
.highlight-blue { background: #cce5ff; }
.highlight-pink { background: #f8d1df; }

.highlight-controls {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    align-items: center;
}
/* Hide study tools while reading */
.reading-mode .verse-row form {
    display: none;
}
.highlight-controls select,
.highlight-controls button {
    padding: 4px 7px;
    font-size: 12px;
    color: #625f58;
    background: #f7f5f0;
    border: 1px solid #dedbd3;
    border-radius: 5px;
}

.bookmark-button {
    font-size: 12px;
    padding: 4px 8px;
    color: #625f58;
    background: #f7f5f0;
    border: 1px solid #dedbd3;
    border-radius: 5px;
    white-space: nowrap;
}

.saved {
    background: #e9e1d2;
    color: #59462c;
}
.saved { background: #e9e1d2; color: #59462c; }
.bookmark-item {
    border-bottom: 1px solid #ddd2bd;
    padding: 15px 0;
    font-size: 18px;
    line-height: 1.6;
}
.bookmark-item a { color: #59462c; }
footer {
    text-align: center;
    color: #756b5c;
    padding: 25px;
    font-size: 14px;
}
@media(max-width:600px) {
    main { padding: 10px; }
    .scripture { padding: 17px; }
    .verse { font-size: 18px; }
    .verse-row { gap: 5px; }
}
</style>
</head>
<body>
<header>
    <h1>The Holy Bible</h1>
    <p>King James Version</p>
</header>
<main>
    <nav>
        <a class="bookmark-link" href="/">Home</a>
        <a class="bookmark-link" href="/bookmarks">My Bookmarks</a>
        <a class="bookmark-link" href="/search">Scripture Search</a>
    </nav>

    {% if page == "reader" %}
    <nav style="margin-top:15px">
        <form method="get" action="/">
            {% if reading_mode %}
            <input type="hidden" name="reading" value="1">
            {% endif %}
            <select name="book" onchange="this.form.submit()">
            {% for b in books %}
                <option value="{{ loop.index }}"
                {% if loop.index == book_id %}selected{% endif %}>
                {{ b }}
                </option>
            {% endfor %}
            </select>

            <select name="chapter" onchange="this.form.submit()">
            {% for c in chapters %}
                <option value="{{ c }}"
                {% if c == chapter %}selected{% endif %}>
                Chapter {{ c }}
                </option>
            {% endfor %}
            </select>
            <noscript><button type="submit">Go</button></noscript>
        </form>
    </nav>

       <nav style="margin:15px 0">
        {% if reading_mode %}
        <a href="/?book={{ book_id }}&chapter={{ chapter }}">
            <button type="button">Exit Reading Mode</button>
        </a>
        {% else %}
        <a href="/?book={{ book_id }}&chapter={{ chapter }}&reading=1">
            <button type="button">Enter Reading Mode</button>
        </a>
        {% endif %}
    </nav>

    <section class="scripture {% if reading_mode %}reading-mode{% endif %}">
        <h2>{{ book_name }} {{ chapter }}</h2>

        {% for v in verses %}
        <div class="verse-row" id="verse-{{ v[0] }}">
            <div class="verse verse-text {% if v[0] in highlights %}highlight-{{ highlights[v[0]] }}{% endif %}">
                <span class="number">{{ v[0] }}</span>{{ v[1] }}
            </div>
            <form method="post" action="/bookmark">
                <input type="hidden" name="book" value="{{ book_id }}">
                <input type="hidden" name="chapter" value="{{ chapter }}">
                <input type="hidden" name="verse" value="{{ v[0] }}">
                <button class="bookmark-button {% if v[0] in bookmarked %}saved{% endif %}"
                        type="submit">
                    {% if v[0] in bookmarked %}★ Saved{% else %}☆ Save{% endif %}
                </button>
            </form>
            <form method="post" action="/highlight" class="highlight-controls">
                <input type="hidden" name="book" value="{{ book_id }}">
                <input type="hidden" name="chapter" value="{{ chapter }}">
                <input type="hidden" name="verse" value="{{ v[0] }}">
                <select name="color">
                    <option value="yellow">Yellow</option>
                    <option value="green">Green</option>
                    <option value="blue">Blue</option>
                    <option value="pink">Pink</option>
                </select>
                <button type="submit" name="action" value="save">Highlight</button>
                <button type="submit" name="action" value="clear">Clear</button>
            </form>
            <form method="post" action="/note" class="highlight-controls">
                <input type="hidden" name="book" value="{{ book_id }}">
                <input type="hidden" name="chapter" value="{{ chapter }}">
                <input type="hidden" name="verse" value="{{ v[0] }}">
                <textarea name="note" rows="2"
                    placeholder="Notes or cross reference...">{{ notes.get(v[0], '') }}</textarea>
                <button type="submit" name="action" value="save">Save Note</button>
                <button type="submit" name="action" value="delete">Delete Note</button>
            </form>        
	  </div>
        {% endfor %}
    </section>

    <nav style="margin-top:18px">
        {% if previous %}
        <a href="/?book={{ previous[0] }}&chapter={{ previous[1] }}{% if reading_mode %}&reading=1{% endif %}">
            <button type="button">Previous Chapter</button>
        </a>
        {% endif %}
        {% if next_chapter %}
        <a href="/?book={{ next_chapter[0] }}&chapter={{ next_chapter[1] }}{% if reading_mode %}&reading=1{% endif %}">
            <button type="button">Next Chapter</button>
        </a>
        {% endif %}
    </nav>

    {% elif page == "bookmarks" %}
        <section class="scripture">
        <h2>My Bookmarks</h2>

        {% if bookmarks %}
            {% for b in bookmarks %}
            <div class="bookmark-item">
                <strong>{{ b[3] }} {{ b[4] }}:{{ b[5] }}</strong><br>
                {{ b[6] }}
                <br>
                <a href="/?book={{ b[1] }}&chapter={{ b[4] }}">
                    Read this passage
                </a>
                <form method="post" action="/bookmark" style="display:inline">
                    <input type="hidden" name="book" value="{{ b[1] }}">
                    <input type="hidden" name="chapter" value="{{ b[4] }}">
                    <input type="hidden" name="verse" value="{{ b[5] }}">
                    <button type="submit">Remove</button>
                </form>
               </div>
            {% endfor %}
        {% else %}
            <p>You haven't saved any verses yet.</p>
            <p>Return to the Bible Reader to bookmark a verse.</p>
        {% endif %}
    </section>
    {% elif page == "search" %}
        <section class="scripture">
        <h2>Scripture Search</h2>

        <form method="get" action="/search">
            <input type="text" name="q" value="{{ query }}"
                   placeholder="Enter a word or phrase..." required>
            <button type="submit">Search</button>
            <label>
                <input type="checkbox" name="whole" value="1"
                       {% if whole_word %}checked{% endif %}>
                Whole words only
            </label>
        </form>

        {% if query %}
            <h3>Search results for: {{ query }}</h3>
            <p><strong>{{ total_occurrences }}</strong> occurrences in
               <strong>{{ results|length }}</strong> verses.</p>

            {% for r in results %}
            <div class="bookmark-item">
                <strong>{{ r[3] }} {{ r[1] }}:{{ r[2] }}</strong><br>
                {{ r[4] }}
                <br>
                <a href="/?book={{ r[0] }}&chapter={{ r[1] }}#verse-{{ r[2] }}">
                    Read this verse
</a>
            </div>
            {% endfor %}

            {% if not results %}
                <p>No matching verses found.</p>
            {% endif %}
        {% endif %}
    </section>   
 {% endif %}
</main>
<footer>
    King James Version Bible Reader
</footer>
</body>
</html>
"""


def get_db():
    return sqlite3.connect(DB_PATH)


def init_study_db():
    db = sqlite3.connect(STUDY_DB)
    cur = db.cursor()

    cur.execute("""
        CREATE TABLE IF NOT EXISTS bookmarks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            book_id INTEGER NOT NULL,
            chapter INTEGER NOT NULL,
            verse INTEGER NOT NULL,
            label TEXT DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(book_id, chapter, verse)
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS highlights (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            book_id INTEGER NOT NULL,
            chapter INTEGER NOT NULL,
            verse INTEGER NOT NULL,
            color TEXT NOT NULL DEFAULT 'yellow',
            UNIQUE(book_id, chapter, verse)
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            book_id INTEGER NOT NULL,
            chapter INTEGER NOT NULL,
            verse INTEGER NOT NULL,
            note TEXT NOT NULL,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(book_id, chapter, verse)
        )
    """)

    db.commit()
    db.close()


def get_study_db():
    return sqlite3.connect(STUDY_DB)



@app.route("/")
def index():
    try:
        book_id = int(request.args.get("book", 1))
        chapter = int(request.args.get("chapter", 1))
    except ValueError:
        return redirect(url_for("index"))

    book_id = max(1, min(66, book_id))

    db = get_db()
    cur = db.cursor()

    cur.execute(
        "SELECT MAX(chapter) FROM verses WHERE book_id=?",
        (book_id,)
    )
    max_chapter = cur.fetchone()[0]

    if max_chapter is None:
        db.close()
        return "Book not found", 404

    chapter = max(1, min(max_chapter, chapter))

    cur.execute(
        """SELECT number, text FROM verses
           WHERE book_id=? AND chapter=?
           ORDER BY number""",
        (book_id, chapter)
    )
    verses = cur.fetchall()

    book_chapters = max_chapter

    previous = None
    next_chapter = None

    if chapter > 1:
        previous = (book_id, chapter - 1)
    elif book_id > 1:
        cur.execute(
            "SELECT MAX(chapter) FROM verses WHERE book_id=?",
            (book_id - 1,)
        )
        previous = (book_id - 1, cur.fetchone()[0])

    if chapter < book_chapters:
        next_chapter = (book_id, chapter + 1)
    elif book_id < 66:
        next_chapter = (book_id + 1, 1)

    db.close()

    study = get_study_db()
    saved = study.execute(
        "SELECT verse FROM bookmarks WHERE book_id=? AND chapter=?",
        (book_id, chapter)
    ).fetchall()
    bookmarked = {row[0] for row in saved}

    highlight_rows = study.execute(
        "SELECT verse, color FROM highlights WHERE book_id=? AND chapter=?",
        (book_id, chapter)
    ).fetchall()
    highlights = {row[0]: row[1] for row in highlight_rows}

    note_rows = study.execute(
        "SELECT verse, note FROM notes WHERE book_id=? AND chapter=?",
        (book_id, chapter)
    ).fetchall()
    notes = {row[0]: row[1] for row in note_rows}

    study.close()

    return render_template_string(
        HTML,
        page="reader",
        reading_mode=request.args.get("reading") == "1",      
        books=BOOKS,
        book_id=book_id,
        book_name=BOOKS[book_id - 1],
        chapter=chapter,
        chapters=range(1, book_chapters + 1),
        verses=verses,
        previous=previous,
        next_chapter=next_chapter,
        bookmarked=bookmarked,
        highlights=highlights,
        notes=notes
    )


@app.route("/bookmark", methods=["POST"])
def bookmark():
    try:
        book_id = int(request.form["book"])
        chapter = int(request.form["chapter"])
        verse = int(request.form["verse"])
    except (ValueError, KeyError):
        return redirect(url_for("index"))

    if not (1 <= book_id <= 66 and chapter >= 1 and verse >= 1):
        return "Invalid passage", 400

    db = get_study_db()
    cur = db.cursor()

    cur.execute(
        """SELECT id FROM bookmarks
           WHERE book_id=? AND chapter=? AND verse=?""",
        (book_id, chapter, verse)
    )

    existing = cur.fetchone()

    if existing:
        cur.execute("DELETE FROM bookmarks WHERE id=?", (existing[0],))
    else:
        cur.execute(
            """INSERT INTO bookmarks (book_id, chapter, verse)
               VALUES (?, ?, ?)""",
            (book_id, chapter, verse)
        )

    db.commit()
    db.close()

    return redirect(
        url_for("index", book=book_id, chapter=chapter)
    )
@app.route("/highlight", methods=["POST"])
def highlight():
    try:
        book_id = int(request.form["book"])
        chapter = int(request.form["chapter"])
        verse = int(request.form["verse"])
    except (ValueError, KeyError):
        return redirect(url_for("index"))

    color = request.form.get("color", "yellow")
    action = request.form.get("action", "save")

    if not (1 <= book_id <= 66 and chapter >= 1 and verse >= 1):
        return "Invalid passage", 400

    study = get_study_db()

    if action == "clear":
        study.execute(
            "DELETE FROM highlights WHERE book_id=? AND chapter=? AND verse=?",
            (book_id, chapter, verse)
        )
    elif color in ("yellow", "green", "blue", "pink"):
        study.execute(
            """INSERT INTO highlights (book_id, chapter, verse, color)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(book_id, chapter, verse)
               DO UPDATE SET color=excluded.color""",
            (book_id, chapter, verse, color)
        )

    study.commit()
    study.close()

    return redirect(url_for("index", book=book_id, chapter=chapter))


@app.route("/note", methods=["POST"])
def note():
    try:
        book_id = int(request.form["book"])
        chapter = int(request.form["chapter"])
        verse = int(request.form["verse"])
    except (ValueError, KeyError):
        return redirect(url_for("index"))

    action = request.form.get("action", "save")
    note_text = request.form.get("note", "").strip()

    if not (1 <= book_id <= 66 and chapter >= 1 and verse >= 1):
        return "Invalid passage", 400

    study = get_study_db()

    if action == "delete" or not note_text:
        study.execute(
            "DELETE FROM notes WHERE book_id=? AND chapter=? AND verse=?",
            (book_id, chapter, verse)
        )
    else:
        study.execute(
            """INSERT INTO notes (book_id, chapter, verse, note)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(book_id, chapter, verse)
               DO UPDATE SET note=excluded.note, updated_at=CURRENT_TIMESTAMP""",
            (book_id, chapter, verse, note_text)
        )

    study.commit()
    study.close()

    return redirect(url_for("index", book=book_id, chapter=chapter))
@app.route("/bookmarks")
def bookmarks():
    study = get_study_db()
    bible = get_db()

    saved = study.execute(
        """SELECT id, book_id, chapter, verse
           FROM bookmarks
           ORDER BY book_id, chapter, verse"""
    ).fetchall()

    results = []

    for b in saved:
        verse = bible.execute(
            """SELECT text FROM verses
               WHERE book_id=? AND chapter=? AND number=?""",
            (b[1], b[2], b[3])
        ).fetchone()

        if verse:
            results.append(
                (b[0], b[1], b[2], BOOKS[b[1] - 1],
                 b[2], b[3], verse[0])
            )

    study.close()
    bible.close()

    return render_template_string(
        HTML,
        page="bookmarks",
        bookmarks=results
    )


@app.route("/search")
def search():
    import re

    query = request.args.get("q", "").strip()
    whole_word = request.args.get("whole") == "1"

    results = []
    total_occurrences = 0

    if query:
        bible = get_db()

        rows = bible.execute(
            """SELECT book_id, chapter, number, text
               FROM verses
               ORDER BY book_id, chapter, number"""
        ).fetchall()

        bible.close()

        if whole_word:
            pattern = re.compile(
                r"(?<!\w)" + re.escape(query) + r"(?!\w)",
                re.IGNORECASE
            )
        else:
            pattern = re.compile(re.escape(query), re.IGNORECASE)

        for book_id, chapter, verse_num, verse_text in rows:
            matches = list(pattern.finditer(verse_text))

            if matches:
                total_occurrences += len(matches)

                results.append(
                    (book_id, chapter, verse_num,
                     BOOKS[book_id - 1], verse_text)
                )

    return render_template_string(
        HTML,
        page="search",
        query=query,
        whole_word=whole_word,
        total_occurrences=total_occurrences,
        results=results
    )

if __name__ == "__main__":
    init_study_db()
    app.run(host="0.0.0.0", port=5001)
