"""Desktop app updates from GitHub Releases.

The app asks GitHub for the latest release when it starts (and every few
hours while open). If it's newer, the reader shows a banner. "Update now":

* Windows (installed with the Setup program): downloads the new Setup .exe,
  checks its SHA-256, runs it silently and quits; the installer reopens the app.
* macOS: downloads the .dmg, checks its SHA-256, copies the new app out of it,
  and swaps it in for the running one after the app quits, then reopens it.
* Anything else (single .exe, portable zip, running from source): opens the
  release page so the person can download it.

Study data lives outside the app, so updating never touches it.
"""
import hashlib
import json
import logging
import os
import re
import shutil
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

log = logging.getLogger("nas-bible.update")

REPO = os.environ.get("NAS_BIBLE_UPDATE_REPO", "donfriend/nas-bible-reader")
CHECK_EVERY = 6 * 3600
WIN_SETUP = "NAS-Bible-Reader-Windows-Setup.exe"
MAC_DMG = "NAS-Bible-Reader-Mac.dmg"
APP_NAME = "NAS Bible Reader"

_lock = threading.Lock()
state = {"checked_at": 0, "available": False, "latest": None, "error": None,
         "phase": "idle", "progress": 0, "message": ""}


def parse_version(v):
    m = re.match(r"^v?(\d+)\.(\d+)\.(\d+)$", (v or "").strip())
    return tuple(int(x) for x in m.groups()) if m else None


def is_newer(latest, current):
    a, b = parse_version(latest), parse_version(current)
    return bool(a and b and a > b)


def _ssl_context():
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def _fetch_json(url):
    req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json",
                                               "User-Agent": "NAS-Bible-Reader-Updater"})
    with urllib.request.urlopen(req, timeout=15, context=_ssl_context()) as r:
        return json.load(r)


def install_kind():
    """How this copy can be updated: 'windows-installer', 'mac-app' or 'manual'."""
    if not getattr(sys, "frozen", False):
        return "manual"
    exe = os.path.abspath(sys.executable)
    if sys.platform == "win32" and os.path.exists(os.path.join(os.path.dirname(exe), "unins000.exe")):
        return "windows-installer"
    if sys.platform == "darwin":
        bundle = mac_bundle_path()
        if bundle and os.access(os.path.dirname(bundle), os.W_OK):
            return "mac-app"
    return "manual"


def mac_bundle_path():
    # .../NAS Bible Reader.app/Contents/MacOS/NAS Bible Reader
    p = os.path.abspath(sys.executable)
    for _ in range(3):
        p = os.path.dirname(p)
    return p if p.endswith(".app") else None


def check(current, force=False):
    """Ask GitHub for the latest release. Cached; safe to call often."""
    with _lock:
        if not force and time.time() - state["checked_at"] < CHECK_EVERY:
            return dict(state)
        state["checked_at"] = time.time()
    try:
        rel = _fetch_json(f"https://api.github.com/repos/{REPO}/releases/latest")
        tag = rel.get("tag_name", "")
        assets = {a["name"]: a for a in rel.get("assets", [])}
        kind = install_kind()
        want = {"windows-installer": WIN_SETUP, "mac-app": MAC_DMG}.get(kind)
        asset = assets.get(want) if want else None
        with _lock:
            state.update(
                error=None, latest=tag.lstrip("v"), notes_url=rel.get("html_url"),
                available=is_newer(tag, current), kind=kind if asset or kind == "manual" else "manual",
                asset_url=asset["browser_download_url"] if asset else None,
                asset_digest=(asset.get("digest") or "") if asset else "",
                asset_size=asset.get("size") if asset else None,
            )
    except Exception as e:  # offline, rate-limited, …: just try again later
        log.info("Update check failed: %s", e)
        with _lock:
            state.update(error="Couldn't check for updates (are you online?)")
    return dict(state)


# ---------------------------------------------------------------- installing

def _download(url, dest, size=None):
    req = urllib.request.Request(url, headers={"User-Agent": "NAS-Bible-Reader-Updater"})
    h = hashlib.sha256()
    done = 0
    with urllib.request.urlopen(req, timeout=60, context=_ssl_context()) as r, open(dest, "wb") as f:
        total = size or int(r.headers.get("Content-Length") or 0)
        while True:
            chunk = r.read(1 << 16)
            if not chunk:
                break
            f.write(chunk)
            h.update(chunk)
            done += len(chunk)
            if total:
                state["progress"] = min(99, int(100 * done / total))
    return h.hexdigest()


def _verify(digest_hex):
    expected = (state.get("asset_digest") or "").lower()
    if expected.startswith("sha256:") and expected[7:] != digest_hex:
        raise RuntimeError("The download didn't match GitHub's checksum, so it wasn't installed.")


def _install_windows(path, quit_app):
    flags = getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
    subprocess.Popen([path, "/SILENT", "/SUPPRESSMSGBOXES", "/CLOSEAPPLICATIONS", "/NORESTART"],
                     creationflags=flags, close_fds=True)
    quit_app()


MAC_SWAP = r"""#!/bin/bash
# Waits for the old app to quit, swaps in the new one, and reopens it.
PID="$1"; NEW="$2"; DEST="$3"
for i in $(seq 1 100); do kill -0 "$PID" 2>/dev/null || break; sleep 0.2; done
rm -rf "$DEST.old"
if mv "$DEST" "$DEST.old" && ditto "$NEW" "$DEST"; then
  rm -rf "$DEST.old"
else
  rm -rf "$DEST"; mv "$DEST.old" "$DEST"
fi
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null
rm -rf "$(dirname "$NEW")"
open "$DEST"
"""


def _install_mac(dmg, quit_app):
    bundle = mac_bundle_path()
    mount = tempfile.mkdtemp(prefix="nbr-mount-")
    stage = tempfile.mkdtemp(prefix="nbr-update-")
    subprocess.run(["hdiutil", "attach", "-nobrowse", "-readonly", "-mountpoint", mount, dmg],
                   check=True, capture_output=True)
    try:
        src = os.path.join(mount, APP_NAME + ".app")
        if not os.path.isdir(src):
            raise RuntimeError("The update didn't contain the app.")
        subprocess.run(["ditto", src, os.path.join(stage, APP_NAME + ".app")], check=True)
    finally:
        subprocess.run(["hdiutil", "detach", "-quiet", mount], capture_output=True)
    script = os.path.join(stage, "swap.sh")
    with open(script, "w") as f:
        f.write(MAC_SWAP)
    os.chmod(script, 0o755)
    subprocess.Popen(["/bin/bash", script, str(os.getpid()), os.path.join(stage, APP_NAME + ".app"), bundle],
                     start_new_session=True, close_fds=True)
    quit_app()


def install(quit_app):
    """Download, verify and install the update in the background."""
    with _lock:
        if state["phase"] in ("downloading", "installing"):
            return dict(state)
        if not state.get("available") or not state.get("asset_url") or state.get("kind") == "manual":
            raise RuntimeError("No automatic update is available for this copy of the app.")
        state.update(phase="downloading", progress=0, message="Downloading the update…")

    def run():
        tmp = tempfile.mkdtemp(prefix="nbr-dl-")
        try:
            name = WIN_SETUP if state["kind"] == "windows-installer" else MAC_DMG
            path = os.path.join(tmp, name)
            _verify(_download(state["asset_url"], path, state.get("asset_size")))
            state.update(phase="installing", progress=100, message="Installing — the app will reopen in a moment…")
            if state["kind"] == "windows-installer":
                _install_windows(path, quit_app)
            else:
                _install_mac(path, quit_app)
        except Exception as e:
            log.exception("Update failed")
            state.update(phase="error", message=f"The update didn't finish: {e}")
            shutil.rmtree(tmp, ignore_errors=True)

    threading.Thread(target=run, name="updater", daemon=True).start()
    return dict(state)
