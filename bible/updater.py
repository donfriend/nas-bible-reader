"""Desktop app updates from GitHub Releases.

The app asks GitHub for the latest release when it starts (and every few
hours while open). If it's newer, the reader shows a banner. "Update now":

* Windows (installed with the Setup program): downloads the new Setup .exe,
  checks its SHA-256, runs it silently and quits; the installer reopens the app.
* Windows single .exe: downloads the new .exe, and swaps it in for the
  running one after the app quits, then reopens it.
* Windows portable folder: downloads the zip and replaces the folder's
  contents after the app quits, then reopens it.
* macOS: downloads the .dmg, checks its SHA-256, copies the new app out of it,
  and swaps it in for the running one after the app quits, then reopens it.
  If the app is running from somewhere it can't replace itself (the disk
  image, or a quarantined copy macOS runs from a hidden read-only location),
  the new version goes into Applications instead.
* Running from source, or a folder it can't write to: opens the release page.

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
import urllib.error
import urllib.request

log = logging.getLogger("nas-bible.update")

# Installers and release notes are published to this public repository; the code repository is private.
REPO = os.environ.get("NAS_BIBLE_UPDATE_REPO", "nfrienddeveloper/nas-bible-reader-releases")
CHECK_EVERY = 6 * 3600
RETRY_PENDING = 5 * 60  # recheck sooner while a new release's downloads are still uploading
WIN_SETUP = "NAS-Bible-Reader-Windows-Setup.exe"
WIN_EXE = "NAS-Bible-Reader-Windows.exe"
WIN_ZIP = "NAS-Bible-Reader-Windows-Portable.zip"
MAC_DMG = "NAS-Bible-Reader-Mac.dmg"
APP_NAME = "Gather Bible"
OLD_APP_NAME = "NAS Bible Reader"   # the app's name before 2.20.0: older copies are found and replaced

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


class RateLimited(Exception):
    """GitHub refused because this network used up its hourly allowance of checks."""
    def __init__(self, reset_at):
        super().__init__("GitHub rate limit")
        self.reset_at = reset_at


_blocked_until = [0.0]
_etags = {}  # url -> (etag, parsed body): a "not changed" answer doesn't count toward GitHub's limit


def _fetch_json(url):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "Gather-Bible-Updater"}
    cached = _etags.get(url)
    if cached:
        headers["If-None-Match"] = cached[0]
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=15, context=_ssl_context()) as r:
            body = json.load(r)
            if r.headers.get("ETag"):
                _etags[url] = (r.headers["ETag"], body)
            return body
    except urllib.error.HTTPError as e:
        if e.code == 304 and cached:
            return cached[1]
        if e.code in (403, 429) and (e.headers.get("X-RateLimit-Remaining") == "0" or e.headers.get("Retry-After")):
            reset = e.headers.get("X-RateLimit-Reset")
            wait = e.headers.get("Retry-After")
            reset_at = float(reset) if reset else time.time() + float(wait or 3600)
            raise RateLimited(reset_at)
        raise


def _writable(folder):
    """os.access is unreliable for folders on Windows, so actually try."""
    try:
        fd, probe = tempfile.mkstemp(prefix=".nbr-probe-", dir=folder)
        os.close(fd)
        os.remove(probe)
        return True
    except OSError:
        return False


def install_kind():
    """How this copy can be updated: 'windows-installer', 'windows-exe', 'windows-portable',
    'mac-app' or 'manual'."""
    if not getattr(sys, "frozen", False):
        return "manual"
    exe = os.path.abspath(sys.executable)
    folder = os.path.dirname(exe)
    if sys.platform == "win32":
        if os.path.exists(os.path.join(folder, "unins000.exe")):
            return "windows-installer"
        onefile = os.path.abspath(getattr(sys, "_MEIPASS", folder)) != folder
        if onefile:
            return "windows-exe" if _writable(folder) else "manual"
        return "windows-portable" if _writable(os.path.dirname(folder)) else "manual"
    if sys.platform == "darwin" and mac_bundle_path() and mac_target():
        return "mac-app"
    return "manual"


def mac_target():
    """Where the updated Mac app should go: where it is now, or Applications when the
    running copy can't be replaced (disk image, App Translocation, read-only folder)."""
    bundle = mac_bundle_path()
    if not bundle:
        return None
    parent = os.path.dirname(bundle)
    stuck = "/AppTranslocation/" in bundle or bundle.startswith("/Volumes/") or not _writable(parent)
    if not stuck:
        return os.path.join(parent, APP_NAME + ".app")   # a copy still named NAS Bible Reader gets the new name
    for apps in ("/Applications", os.path.expanduser("~/Applications")):
        try:
            os.makedirs(apps, exist_ok=True)
        except OSError:
            continue
        if _writable(apps):
            return os.path.join(apps, APP_NAME + ".app")
    return None


def mac_bundle_path():
    # .../Gather Bible.app/Contents/MacOS/Gather Bible
    p = os.path.abspath(sys.executable)
    for _ in range(3):
        p = os.path.dirname(p)
    return p if p.endswith(".app") else None


def check(current, force=False):
    """Ask GitHub for the latest release. Cached; safe to call often."""
    with _lock:
        if not force and time.time() - state["checked_at"] < CHECK_EVERY:
            return dict(state)
        if time.time() < _blocked_until[0]:
            return dict(state)  # GitHub asked us to wait; asking again only extends the wait
        state["checked_at"] = time.time()
    try:
        rel = _fetch_json(f"https://api.github.com/repos/{REPO}/releases/latest")
        tag = rel.get("tag_name", "")
        if parse_version(tag):  # the update check already has this release's notes: no second request
            v = tag.lstrip("v")
            _notes_cache.setdefault(v, {"version": v, "title": rel.get("name") or f"Version {v}",
                                        "date": (rel.get("published_at") or "")[:10], "body": rel.get("body") or ""})
        assets = {a["name"]: a for a in rel.get("assets", [])}
        kind = install_kind()
        want = {"windows-installer": WIN_SETUP, "windows-exe": WIN_EXE,
                "windows-portable": WIN_ZIP, "mac-app": MAC_DMG}.get(kind)
        asset = assets.get(want) if want else None
        newer = is_newer(tag, current)
        if newer and want and not asset:
            # Just published: the downloads are still being built and attached (about ten
            # minutes). Don't fall back to a download link; look again in a few minutes.
            with _lock:
                state.update(error=None, available=False, latest=tag.lstrip("v"),
                             checked_at=time.time() - CHECK_EVERY + RETRY_PENDING)
            return dict(state)
        with _lock:
            state.update(
                error=None, latest=tag.lstrip("v"), notes_url=rel.get("html_url"),
                available=newer, kind=kind if asset or kind == "manual" else "manual",
                asset_url=asset["browser_download_url"] if asset else None,
                asset_digest=(asset.get("digest") or "") if asset else "",
                asset_size=asset.get("size") if asset else None,
            )
    except RateLimited as e:
        _blocked_until[0] = e.reset_at
        log.info("Update check rate-limited until %s", time.ctime(e.reset_at))
        when = time.strftime("%I:%M %p", time.localtime(e.reset_at)).lstrip("0")
        with _lock:
            state.update(error=f"GitHub is pausing update checks from this network for a while. "
                               f"The app will try again after {when}.",
                         checked_at=e.reset_at + 60 - CHECK_EVERY)
    except Exception as e:  # offline, a server hiccup…: just try again later
        log.info("Update check failed: %s", e)
        with _lock:
            state.update(error="Couldn't reach GitHub to check for updates. Are you online?",
                         checked_at=time.time() - CHECK_EVERY + RETRY_PENDING)
    return dict(state)


_notes_cache = {}


def release_notes(version):
    """Title, date and Markdown notes for one release, cached for the session."""
    v = (version or "").lstrip("v")
    if not parse_version(v):
        raise ValueError("Not a version number.")
    if v not in _notes_cache:
        rel = _fetch_json(f"https://api.github.com/repos/{REPO}/releases/tags/v{v}")
        _notes_cache[v] = {"version": v, "title": rel.get("name") or f"Version {v}",
                           "date": (rel.get("published_at") or "")[:10], "body": rel.get("body") or ""}
    return _notes_cache[v]


# ---------------------------------------------------------------- installing

def _download(url, dest, size=None):
    req = urllib.request.Request(url, headers={"User-Agent": "Gather-Bible-Updater"})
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


WIN_SWAP = r"""param([int]$AppPid, [string]$New, [string]$Dest, [string]$Mode, [string]$Launch)
# Waits for the old app to quit, swaps in the new one, and reopens it.
Wait-Process -Id $AppPid -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 800
$ok = $false
for ($i = 0; $i -lt 40 -and -not $ok; $i++) {
  try {
    if ($Mode -eq 'exe') {
      Copy-Item -LiteralPath $New -Destination $Dest -Force -ErrorAction Stop
    } else {
      $old = "$Dest.old"
      if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Recurse -Force -ErrorAction Stop }
      Rename-Item -LiteralPath $Dest -NewName (Split-Path $old -Leaf) -ErrorAction Stop
      try {
        Copy-Item -LiteralPath $New -Destination $Dest -Recurse -Force -ErrorAction Stop
        Remove-Item -LiteralPath $old -Recurse -Force -ErrorAction SilentlyContinue
      } catch {
        if (Test-Path -LiteralPath $Dest) { Remove-Item -LiteralPath $Dest -Recurse -Force -ErrorAction SilentlyContinue }
        Rename-Item -LiteralPath $old -NewName (Split-Path $Dest -Leaf)
        throw
      }
    }
    $ok = $true
  } catch { Start-Sleep -Milliseconds 500 }
}
Start-Process -FilePath $Launch
Remove-Item -LiteralPath (Split-Path $New -Parent) -Recurse -Force -ErrorAction SilentlyContinue
"""


def _install_windows_copy(path, mode, quit_app):
    """Single .exe or portable folder: a helper script swaps files once the app has quit."""
    exe = os.path.abspath(sys.executable)
    if mode == "exe":
        new, dest, launch = path, exe, exe
    else:
        import zipfile
        out = os.path.join(os.path.dirname(path), "unzipped")
        with zipfile.ZipFile(path) as z:
            for name in z.namelist():
                target = os.path.abspath(os.path.join(out, name))
                if not target.startswith(os.path.abspath(out) + os.sep):
                    raise RuntimeError("The update file looked unsafe, so it wasn't installed.")
            z.extractall(out)
        new = next((os.path.join(out, n) for n in (APP_NAME, OLD_APP_NAME) if os.path.isdir(os.path.join(out, n))), None)
        launch_name = next((n + ".exe" for n in (APP_NAME, OLD_APP_NAME) if new and os.path.exists(os.path.join(new, n + ".exe"))), None)
        if not launch_name:
            raise RuntimeError("The update didn't contain the app.")
        dest = os.path.dirname(exe)
        launch = os.path.join(dest, launch_name)
    script = os.path.join(os.path.dirname(path), "swap.ps1")
    with open(script, "w", encoding="utf-8") as f:
        f.write(WIN_SWAP)
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
    subprocess.Popen(["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden",
                      "-File", script, str(os.getpid()), new, dest, mode, launch],
                     creationflags=flags, close_fds=True)
    quit_app()


MAC_SWAP = r"""#!/bin/bash
# Waits for the old app to quit, swaps in the new one, and reopens it.
# OLD is the running copy when it still has the name from before the rename; it goes once DEST is in place.
PID="$1"; NEW="$2"; DEST="$3"; OLD="$4"
for i in $(seq 1 100); do kill -0 "$PID" 2>/dev/null || break; sleep 0.2; done
rm -rf "$DEST.old"
if [ -e "$DEST" ]; then
  if mv "$DEST" "$DEST.old" && ditto "$NEW" "$DEST"; then
    rm -rf "$DEST.old"
  else
    rm -rf "$DEST"; mv "$DEST.old" "$DEST"
  fi
else
  ditto "$NEW" "$DEST"
fi
if [ -n "$OLD" ] && [ "$OLD" != "$DEST" ] && [ -e "$DEST" ]; then rm -rf "$OLD"; fi
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null
rm -rf "$(dirname "$NEW")"
open "$DEST"
"""


def _install_mac(dmg, quit_app):
    bundle = mac_target()
    if not bundle:
        raise RuntimeError("There's nowhere this app can install the update. Move it to Applications and try again.")
    mount = tempfile.mkdtemp(prefix="nbr-mount-")
    stage = tempfile.mkdtemp(prefix="nbr-update-")
    subprocess.run(["hdiutil", "attach", "-nobrowse", "-readonly", "-mountpoint", mount, dmg],
                   check=True, capture_output=True)
    try:
        src = next((os.path.join(mount, n + ".app") for n in (APP_NAME, OLD_APP_NAME)
                    if os.path.isdir(os.path.join(mount, n + ".app"))), None)
        if not src:
            raise RuntimeError("The update didn't contain the app.")
        subprocess.run(["ditto", src, os.path.join(stage, APP_NAME + ".app")], check=True)
    finally:
        subprocess.run(["hdiutil", "detach", "-quiet", mount], capture_output=True)
    script = os.path.join(stage, "swap.sh")
    with open(script, "w") as f:
        f.write(MAC_SWAP)
    os.chmod(script, 0o755)
    running = mac_bundle_path() or ""
    # A copy with another name (NAS Bible Reader, from before the rename) in the same folder is the one being replaced.
    old = running if running and running != bundle and os.path.dirname(running) == os.path.dirname(bundle) else ""
    subprocess.Popen(["/bin/bash", script, str(os.getpid()), os.path.join(stage, APP_NAME + ".app"), bundle, old],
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
            kind = state["kind"]
            name = {"windows-installer": WIN_SETUP, "windows-exe": WIN_EXE,
                    "windows-portable": WIN_ZIP}.get(kind, MAC_DMG)
            path = os.path.join(tmp, name)
            _verify(_download(state["asset_url"], path, state.get("asset_size")))
            state.update(phase="installing", progress=100, message="Installing — the app will reopen in a moment…")
            if kind == "windows-installer":
                _install_windows(path, quit_app)
            elif kind == "windows-exe":
                _install_windows_copy(path, "exe", quit_app)
            elif kind == "windows-portable":
                _install_windows_copy(path, "portable", quit_app)
            else:
                _install_mac(path, quit_app)
        except Exception as e:
            log.exception("Update failed")
            state.update(phase="error", message=f"The update didn't finish: {e}")
            shutil.rmtree(tmp, ignore_errors=True)

    threading.Thread(target=run, name="updater", daemon=True).start()
    return dict(state)
