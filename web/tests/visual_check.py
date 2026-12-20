"""Visual check of the built site (web/dist) in headless Chrome.

Usage:  node web/scripts/serve.mjs &   then   python web/tests/visual_check.py [OUT_DIR]
Takes screenshots at 390x844 (phone) and 1280x800 (desktop), light and dark, of the reader, the verse
tools, the cross-reference pop-up, History, original words, topics, the devotional and search, and fails
if the page logs any console error or warning (which includes Content-Security-Policy violations).
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

BASE = os.environ.get("NBR_WEB", "http://localhost:8788")
OUT = sys.argv[1] if len(sys.argv) > 1 else "/home/claude/ui-shots"
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
SIZES = {"phone": (390, 844), "desktop": (1280, 800)}


def run():
    os.makedirs(OUT, exist_ok=True)
    problems, shots = [], []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
        for size, (w, h) in SIZES.items():
            for theme in ("light", "dark"):
                ctx = browser.new_context(viewport={"width": w, "height": h})
                ctx.add_init_script(f"localStorage.setItem('nbr.theme', '{theme}'); localStorage.setItem('nbr.votdHidden', '');")
                page = ctx.new_page()
                tag = f"{size}-{theme}"
                page.on("console", lambda m, t=tag: problems.append(f"{t} console {m.type}: {m.text}") if m.type in ("error", "warning") else None)
                page.on("pageerror", lambda e, t=tag: problems.append(f"{t} page error: {e}"))

                def shot(name):
                    path = os.path.join(OUT, f"web-{name}-{tag}.png")
                    page.wait_for_timeout(350)
                    page.screenshot(path=path)
                    shots.append(path)

                def close_sheets():
                    page.keyboard.press("Escape"); page.keyboard.press("Escape"); page.wait_for_timeout(150)

                # reader
                page.goto(BASE + "/read/43/3")
                page.wait_for_selector("article.scripture .verse")
                assert page.locator(".verse").count() == 36, "John 3 should have 36 verses"
                shot("reader")
                # verse tools
                page.click("#v16 .vtext")
                page.wait_for_selector("#actionbar:not([hidden])")
                page.click("#actionbar [data-act=bookmark]")
                page.click("#actionbar .sw-yellow")
                assert "hl-yellow" in page.get_attribute("#v16", "class")
                shot("verse-tools")
                # original words, then a word entry
                page.click("#actionbar [data-act=original]")
                page.wait_for_selector("#smodal .ow-btn")
                assert page.locator("#smodal .ow-btn").count() >= 10
                shot("original-words")
                page.locator("#smodal .ow-btn").nth(4).click()
                page.wait_for_selector("#smodal .ow-uses li")
                assert "STEP Bible" in page.inner_text("#smodal")
                shot("word-entry")
                close_sheets()
                # topics for the verse
                page.click("#v16 .vtext") if page.locator("#actionbar[hidden]").count() else None
                page.wait_for_selector("#actionbar:not([hidden])")
                page.click("#actionbar [data-act=topics]")
                page.wait_for_selector("#smodal .vt-item")
                shot("verse-topics")
                close_sheets()
                page.keyboard.press("Escape")
                # cross-reference pop-up
                page.click("[data-xrefs-toggle]")
                page.wait_for_selector("#v16 .xrefs a", state="visible")
                page.click("#v16 .xrefs a >> nth=0")
                page.wait_for_selector("#xmodal:not([hidden]) .xm-v.is-target")
                shot("xref-popup")
                page.click("#xmodal [data-xm-close] >> nth=-1") if size == "desktop" else page.keyboard.press("Escape")
                page.keyboard.press("Escape")
                page.click("[data-xrefs-toggle]")
                # History
                page.goto(BASE + "/read/2/1")
                page.click(".readbar [data-history-open]")
                page.wait_for_selector("#hmodal:not([hidden]) .hm-note")
                shot("history")
                close_sheets()
                # devotional, search, topics, a topic, plans, study, settings
                page.goto(BASE + "/devotional?date=01-01")
                page.wait_for_selector(".devo-entry")
                shot("devotional")
                page.goto(BASE + "/search?q=divorce")
                page.wait_for_selector(".results h2")
                assert page.inner_text(".results h2").startswith("11 verses"), page.inner_text(".results h2")
                shot("search")
                page.goto(BASE + "/topics")
                page.wait_for_selector(".doctrine-grid a")
                shot("topics")
                page.goto(BASE + "/topic/torrey-faith")
                page.wait_for_selector(".topic-refs li")
                shot("topic")
                page.goto(BASE + "/plans")
                page.click(".plan form button")
                page.wait_for_selector(".days .day")
                shot("plan")
                page.goto(BASE + "/study?tab=bookmarks")
                page.wait_for_selector(".item .rref")
                shot("study")
                page.goto(BASE + "/settings")
                page.wait_for_selector("#backup")
                shot("settings")
                ctx.close()
        browser.close()
    return problems, shots


if __name__ == "__main__":
    problems, shots = run()
    print(json.dumps({"screenshots": len(shots), "problems": problems}, indent=1))
    sys.exit(1 if problems else 0)
