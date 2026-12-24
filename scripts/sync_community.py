"""Keep the desktop's Community page the same as the website's.

The desktop app runs the website's own Community code and styles. They're copied byte-for-byte from
the website into bible/static/cm. Since 2.20.0 the website is Gather Bible (gatherbible.app, the
gather-bible repository's web/src); the `web` branch here is the earlier proof of concept. SHARED.json records each file's sha256 so the
tests catch a hand edit. Run this after the website's Community changes, then commit:

    python3 scripts/sync_community.py --from ../gather-bible/web/src     # Gather Bible (use this)
    python3 scripts/sync_community.py                                   # the old web branch

Only account.js, main.js, data.js, store.js, common.js, plans.js, reminders.js, live.js and boot.js are the desktop's own (small adapters); never copy those.
"""
import hashlib
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CM = os.path.join(ROOT, "bible", "static", "cm")
# desktop path (under bible/static/cm) -> website path (under web/src)
FILES = {
    "views/community.js": "app/views/community.js",
    "postlinks.js": "app/postlinks.js",
    "util.js": "app/util.js",
    "welcome.js": "app/welcome.js",
    "everyday.js": "app/everyday.js",
    "notify.js": "app/notify.js",
    "mentions.js": "app/mentions.js",
    "churches.js": "app/churches.js",
    "churchlife.js": "app/churchlife.js",
    "community.css": "community.css",
    "lamp.css": "lamp.css",
    "path.js": "app/path.js",
    "views/lamp.js": "app/views/lamp.js",
    "messages.js": "app/messages.js",
    "avatar.js": "app/avatar.js",
    "checkin.js": "app/checkin.js",
    "miniplayer.js": "app/miniplayer.js",
    "views/home.js": "app/views/home.js",
    "views/talks.js": "app/views/talks.js",
    "views/profile.js": "app/views/profile.js",
    "views/about.js": "app/views/about.js",
    "pages.css": "pages.css",
    "views/findchurch.js": "app/views/findchurch.js",
    "feedmix.js": "app/feedmix.js",
    "interests.js": "app/interests.js",
    "churchclaim.js": "app/churchclaim.js",
    "churchteams.js": "app/churchteams.js",
    "stories.js": "app/stories.js",
    "storyeditor.js": "app/storyeditor.js",
    "views/videos.js": "app/views/videos.js",
    "partner.js": "app/partner.js",
    "views/churchclaim.js": "app/views/churchclaim.js",
    "qr.js": "app/qr.js",
    "devoshare.js": "app/devoshare.js",
    "tour.js": "app/tour.js",
    "churchtools.js": "app/churchtools.js",
    "songlinks.js": "app/songlinks.js",
    "alarms.js": "app/alarms.js",
    "sundaymode.js": "app/sundaymode.js",
    "views/sunday.js": "app/views/sunday.js",
    "views/sundayplan.js": "app/views/sundayplan.js",
    "views/reminders.js": "app/views/reminders.js",
    "views/family.js": "app/views/family.js",
    "qrshare.js": "app/qrshare.js",
}


def read_source(src, rel):
    if src:
        with open(os.path.join(src, rel), "rb") as f:
            return f.read()
    return subprocess.check_output(["git", "-C", ROOT, "show", "origin/web:web/src/" + rel])


def main(argv):
    src = argv[argv.index("--from") + 1] if "--from" in argv else None
    if not src:
        subprocess.check_call(["git", "-C", ROOT, "fetch", "-q", "origin", "web"])
    manifest = {}
    for mine, theirs in FILES.items():
        data = read_source(src, theirs)
        path = os.path.join(CM, mine)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(data)
        manifest[mine] = {"web": "web/src/" + theirs, "sha256": hashlib.sha256(data).hexdigest()}
    with open(os.path.join(CM, "SHARED.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, sort_keys=True)
        f.write("\n")
    print(f"Copied {len(manifest)} files into bible/static/cm")


if __name__ == "__main__":
    main(sys.argv[1:])
