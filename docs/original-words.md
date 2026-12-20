# Original words

Tap any verse in the reader and choose **Original words** to see the Hebrew (or Aramaic) of the Old Testament or the Greek of the New Testament behind it, one word at a time. Each word shows:

- the word as written (Hebrew reads right to left)
- a transliteration, so you can say it
- an English gloss for that word in this verse
- its Strong's number and dictionary meaning
- its grammar in plain English, for example "Verb, Qal stem, Perfect, 3rd person, Masculine, Singular"

Tap a word to open its dictionary entry: the dictionary form, how it's translated across the Bible (with counts), the full lexicon definition, and the verses where it's used. Any reference in the definition or the list opens in the cross-reference pop-up. **See all verses** opens a full word-study page.

In Psalms, the title above a psalm ("A Psalm of David") is verse 0 in Hebrew, so its words are shown with verse 1, under "Psalm title".

## Which Greek text?

The KJV was translated from the Greek "Received Text"; most modern translations follow the Nestle-Aland text. The two differ in a small number of words. Both are included: a word found in only one of them is marked "Only in the Greek text the KJV was translated from" or "Not in the Greek text the KJV was translated from". Verse numbers follow the KJV.

## Where the data comes from

[STEPBible-Data](https://github.com/STEPBible/STEPBible-Data) by Tyndale House Cambridge and STEPBible.org, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/):

- **TAHOT** (Translators Amalgamated Hebrew OT): the Leningrad Codex, word-tagged with extended Strong's numbers and morphology
- **TAGNT** (Translators Amalgamated Greek NT): the Greek of all the major editions, with edition markers
- **TBESH / TBESG**: brief Hebrew and Greek lexicons (the Greek is based on Abbott-Smith)
- **TEHMC / TEGMC**: explanations of the grammar codes

The English glosses in TAGNT are based on the Berean Study Bible, used by STEPBible with permission.

`scripts/words/build.py` turns these files into three small compressed files in `bible/data` (about 4 MB together). The changes made to the data are listed at the top of that script, as the licence asks. When the app starts it unpacks them once into `words.sqlite` in your data folder (about 50 MB), and does so again only when an update brings new data.

To rebuild:

```sh
git clone --depth 1 https://github.com/STEPBible/STEPBible-Data /tmp/step
python scripts/words/build.py /tmp/step
```

## The older "KJV Strong's" option

Earlier versions offered an optional download that attaches Strong's numbers to the KJV's English words. It's still there under **Settings** for people who want it, shown as **KJV Strong's** in the verse menu, but its source publishes no licence, so it stays off by default. **Original words** needs no download.
