# UI review (v2.4.2)

An adversarial review of every page and state at phone (390×844), tablet (820×1180) and desktop (1280×800, plus 1180 and 1920) widths, in light, sepia and dark themes and with larger text. Screenshots were taken with a headless browser; names below refer to `<page>-<size>-<theme>.png`.

Severity: **High** = looks broken or hurts use; **Medium** = looks dated or inconsistent; **Low** = polish.

| # | Severity | Page | Screenshot | Finding | Fix (done unless noted) |
|---|---|---|---|---|---|
| 1 | High | All pages | `read-desk-light`, `settings-desk-light` | On a computer every page is one narrow column in the middle of the window, with empty space on both sides. | App layout: navigation is a left sidebar at ≥1100px. In the reader at ≥1280px, a **study panel** sits beside the text, and the verse tools, cross-references and History open there instead of over the text. Settings uses two columns, My Study and Search use a sidebar plus results, Plans is a card grid and the Devotional shows Morning and Evening side by side. |
| 2 | High | Reader | `read-phone-light`, `read-desk-light` | Reader toolbar is a row of cryptic buttons (A−, A+, a half-circle glyph that renders as a wedge, ¶). On phones it wraps to three rows. | One **Aa** menu holds text size, theme (Light/Sepia/Dark/Auto) and layout (Verses/Paragraph), like Kindle. The toolbar is two tidy rows. |
| 3 | High | Reader | `actionbar-desk-light`, `strongs-desk-light` | Verse tools float over the text and hide the verses being studied. Strong's and Related make the bar grow over half the screen. | At ≥1280px they dock in the study panel. Below that they stay a floating bar that clears the sidebar and the phone tab bar. |
| 4 | High | Phone nav | `read-phone-light` | Six nav links crammed into one row with 29px-tall targets; the header takes ~110px. | Bottom tab bar with icons and labels (52px targets, safe-area aware); the header is just the logo and search. |
| 5 | High | Settings | `settings-desk-light` | Broken form layout: checkboxes float above their labels ("Check for updates automatically", "Replace a set…"). "Type / Me / to confirm" stacks on three lines. Rename and Switch profile are misaligned. Unstyled native file pickers. | Inline checkbox labels, fixed delete confirmation label, aligned rows, styled file picker button. |
| 6 | Medium | Plans | `plans-desk-dark` | Progress bars are default browser controls (bright white in dark mode). | Thin rounded bars in the theme colours. |
| 7 | Medium | Global | many | Hard-coded colours (`#6b4f2a`, `#c08a3e`, `#fff4d0`, `#302719`): primary buttons, flash and update bar stay light-theme colours in dark mode. | Design tokens for brand, gold, flash, danger, shadows and radii, with dark and sepia values. |
| 8 | Medium | Global | many | Everything (labels, buttons, hints) in Georgia; inconsistent radii (6/10/12/14/20px), heavy and inconsistent shadows; native select arrows. | System sans for interface text, serif kept for scripture, headings and devotional text. One radius scale, two shadow levels, custom select chevron, consistent 40px controls. |
| 9 | Medium | Global | `read-desk-light` | Contrast below WCAG AA: gold verse numbers (≈3:1) and footer text (≈2.9:1). | `--gold-ink` for text (5.25:1) and muted footer (5.1:1). Checked key pairs in all themes, all ≥4.5:1. |
| 10 | Medium | Reader | `read-xrefs-desk-light` | Cross-reference chips are low-contrast blobs. | Bordered pill chips with hover state. |
| 11 | Medium | Toast | `actionbar-desk-light` | Toast covers the header navigation. | Sits below the header on phones/tablets and at the top of the content on desktop. |
| 12 | Medium | Search | `search-desk-light` | Filters and results in one narrow column; no prompt on an empty search page. | Filters in a sticky left card, results beside them; empty-state hint. |
| 13 | Low | My Study | `study-desk-light` | Tabs look like unrelated buttons. | Segmented tabs; filters in a sidebar. |
| 14 | Low | Pop-ups | `xref-popup-desk-light` | Section headings and close buttons differ between the cross-reference, History and release-notes pop-ups. | Shared styles; blurred backdrop. |
| 15 | Low | Print | n/a | The new sidebar, study panel and History sheet would print. | Hidden in print. |

## Left as they are (on purpose)

- **Profiles, sign-in and error pages** stay as one small centred card. That is the convention for a sign-in screen, and there is nothing else to put beside it.
- **The date picker on the Devotional page and plan start dates** keep the system date control; a custom one would mean extra script for little gain.
- **Inline text links** (references inside notes, tags, search result references) are under 44px tall on phones. They sit inside text, where full-size targets would break the reading flow.
- **The Friend Family "Family Circle" icon** was not applied, as asked.
- **No web fonts**: the app works offline, so it uses fonts already on the device (Iowan Old Style/Palatino/Georgia for scripture, the system font for interface text).
