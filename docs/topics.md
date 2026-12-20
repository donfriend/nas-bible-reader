# Topics and doctrines

Open **Topics** in the top menu to browse about 5,900 Bible topics A–Z or search them, or tap a verse in the reader and choose **Topics** to see every topic that lists it.

## Topical Bibles

- **Torrey's New Topical Textbook** (R. A. Torrey, 1897): about 620 topics, mostly doctrines and Christian living ("Faith", "Prayer", "Holy Spirit, the Comforter"), each broken into sub-points with verses.
- **Nave's Topical Bible** (Orville J. Nave, 1896): about 5,300 topics, including every person and place in the Bible, with sub-topics and "See also" links.

A topic page shows each sub-topic with its verses written out (in the translation you're reading); tap a reference to open it in the pop-up. Both books are public domain. The digitised text comes from the [NEUU Bible Topics Dataset](https://github.com/neuu-org/bible-topics-dataset) (CC BY 4.0): Torrey from its cleaned files, Nave parsed directly from the CCEL text it includes, because the cleaned Nave files cut some sub-topic labels short. About 114,000 verse references are included; 27 that point at verses which don't exist (typing slips in the old books) were left out.

## Doctrine overviews

The **Major doctrines** on the Topics page (God, Scripture, Creation, Jesus Christ, the Cross, the Holy Spirit, Grace, Faith, Salvation, Baptism, the Lord's Supper, the Last Things and more) are short overviews written for this app by Claude, an AI model made by Anthropic. Each gives key verses and links to the related Torrey and Nave topics. Where Christian traditions understand a doctrine differently (for example baptism, the Lord's Supper, or the end times) the overview says so evenly, without taking a side. They are a study aid: check them against Scripture and your church's teaching.

## Rebuilding

```sh
git clone --depth 1 https://github.com/neuu-org/bible-topics-dataset /tmp/topics
python scripts/topics/build.py /tmp/topics path/to/kjv.sqlite
```

The doctrine overviews live in `scripts/topics/doctrines.py`; the build checks every verse reference and topic link in them.
