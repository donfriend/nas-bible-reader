"""Gather Bible desktop app for macOS and Windows.

Runs the reader's web server privately on this computer and shows it in a
native window (WKWebView on macOS, Edge WebView2 on Windows). Study data is
kept in the usual per-user application folder:

  macOS    ~/Library/Application Support/NAS Bible Reader
  Windows  %APPDATA%\\NAS Bible Reader
  Linux    ~/.local/share/nas-bible-reader

Options:
  --server-only   run without a window (prints the address; for testing)
  --data DIR      use another folder for study data
"""
import argparse
import logging
import logging.handlers
import os
import socket
import sys
import threading

APP_NAME = "NAS Bible Reader"  # the data folder's name from before the rename; kept so study data stays put
APP_TITLE = "Gather Bible"
WINDOW_TITLE = "Gather Bible"
PREFERRED_PORT = 47321  # fixed so settings and sign-in survive restarts

HERE = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)


def user_data_dir():
    if sys.platform == "darwin":
        base = os.path.expanduser("~/Library/Application Support")
        return os.path.join(base, APP_NAME)
    if sys.platform == "win32":
        base = os.environ.get("APPDATA") or os.path.expanduser("~\\AppData\\Roaming")
        return os.path.join(base, APP_NAME)
    base = os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share")
    return os.path.join(base, "nas-bible-reader")


def texts_dir():
    """Bundled Bible databases (read-only), or the source folder when not frozen."""
    bundled = os.path.join(HERE, "texts")
    return bundled if os.path.isdir(bundled) else HERE


def free_port():
    for port in (PREFERRED_PORT, 0):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return s.getsockname()[1]
            except OSError:
                continue
    raise RuntimeError("No free port available")


def setup_logging(data_dir):
    os.makedirs(os.path.join(data_dir, "logs"), exist_ok=True)
    handler = logging.handlers.RotatingFileHandler(
        os.path.join(data_dir, "logs", "app.log"), maxBytes=1_000_000, backupCount=2,
        encoding="utf-8")
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    root = logging.getLogger()
    root.addHandler(handler)
    root.setLevel(logging.INFO)


def start_server(data_dir, port):
    from waitress import create_server

    from bible import create_app
    app = create_app({
        "DATA_DIR": data_dir,
        "TEXT_DIR": texts_dir(),
        "DESKTOP": True,
        "ALLOWED_HOSTS": {f"127.0.0.1:{port}", f"localhost:{port}"},
    })
    server = create_server(app, host="127.0.0.1", port=port, threads=6)
    threading.Thread(target=server.run, name="waitress", daemon=True).start()
    return server, app


ERROR_PAGE = """<!doctype html><meta charset="utf-8"><title>{title}</title>
<body style="font:16px/1.5 -apple-system,Segoe UI,sans-serif;padding:40px;color:#302719;background:#f4f0e6">
<h1 style="color:#6b4f2a">{title}</h1><p>The reader couldn't start:</p>
<pre style="white-space:pre-wrap;background:#fff;padding:12px;border-radius:6px">{error}</pre>
<p>Details are in <code>{log}</code>.</p></body>"""


def main(argv=None):
    ap = argparse.ArgumentParser(description=APP_TITLE)
    ap.add_argument("--server-only", action="store_true")
    ap.add_argument("--data", default=None)
    args, _ = ap.parse_known_args(argv)  # ignore e.g. macOS -psn_ arguments

    data_dir = args.data or os.environ.get("NAS_BIBLE_DATA") or user_data_dir()
    os.makedirs(data_dir, exist_ok=True)
    setup_logging(data_dir)
    log = logging.getLogger("desktop")
    port = free_port()

    try:
        server, flask_app = start_server(data_dir, port)
        url = f"http://127.0.0.1:{port}/home"
        log.info("Serving %s (data in %s)", url, data_dir)
        error = None
    except Exception as e:  # show the problem instead of silently quitting
        log.exception("Startup failed")
        server, flask_app, url, error = None, None, None, e

    if args.server_only:
        if error:
            sys.exit(f"Startup failed: {error}")
        print(f"{APP_TITLE} running at {url}  (data: {data_dir})", flush=True)
        try:
            threading.Event().wait()
        except KeyboardInterrupt:
            pass
        return

    import webview
    webview.settings["ALLOW_DOWNLOADS"] = True
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True
    if error:
        from html import escape
        webview.create_window(WINDOW_TITLE, html=ERROR_PAGE.format(
            title=WINDOW_TITLE, error=escape(str(error)),
            log=escape(os.path.join(data_dir, "logs", "app.log"))), width=720, height=480)
    else:
        window = webview.create_window(WINDOW_TITLE, url, width=1180, height=900, min_size=(420, 520),
                                       text_select=True, background_color="#F4F0E6")
        # Lets the updater close the app once the new version is ready to install.
        flask_app.config["QUIT_HOOK"] = window.destroy
    # Not private: keeps the sign-in cookie and display preferences between launches.
    webview.start(private_mode=False, storage_path=os.path.join(data_dir, "webview"))
    if server:
        server.close()
    rename_mac_bundle_after_quit(log)


def rename_mac_bundle_after_quit(log):
    """A copy updated from a release before the rename still sits at "NAS Bible Reader.app".
    Once this window closes, rename it to "Gather Bible.app" (only if nothing is there already)."""
    if sys.platform != "darwin" or not getattr(sys, "frozen", False):
        return
    from bible import updater
    if updater.state.get("phase") in ("downloading", "installing"):
        return   # an update is replacing the app and gives it the new name itself
    bundle = updater.mac_bundle_path()
    if not bundle or os.path.basename(bundle) != updater.OLD_APP_NAME + ".app":
        return
    new = os.path.join(os.path.dirname(bundle), updater.APP_NAME + ".app")
    if os.path.exists(new) or "/AppTranslocation/" in bundle or bundle.startswith("/Volumes/"):
        return
    import subprocess
    script = 'for i in $(seq 1 100); do kill -0 "$1" 2>/dev/null || break; sleep 0.2; done; mv "$2" "$3"'
    try:
        subprocess.Popen(["/bin/bash", "-c", script, "rename", str(os.getpid()), bundle, new],
                         start_new_session=True, close_fds=True)
    except OSError:
        log.exception("Couldn't rename the app to %s", new)


if __name__ == "__main__":
    main()
