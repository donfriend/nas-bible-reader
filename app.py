"""NAS Bible Reader — start the web server.

Settings (environment variables):
  NAS_BIBLE_HOST      address to listen on (default 127.0.0.1; use 0.0.0.0 for your network)
  NAS_BIBLE_PORT      port (default 5001)
  NAS_BIBLE_DATA      folder holding the Bible databases and study.sqlite (default: this folder)
  NAS_BIBLE_PASSWORD  optional site password required to open the reader
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from bible import create_app  # noqa: E402


def init_study_db():
    """Kept for older installers that call app.init_study_db()."""
    from bible import db
    db.init_study(os.path.join(os.environ.get("NAS_BIBLE_DATA") or
                               os.path.dirname(os.path.abspath(__file__)), "study.sqlite"))


def main():
    app = create_app()
    host = os.environ.get("NAS_BIBLE_HOST", "127.0.0.1")
    port = int(os.environ.get("NAS_BIBLE_PORT", "5001"))
    try:
        from waitress import serve
    except ImportError:
        print("waitress is not installed; using Flask's development server.")
        app.run(host=host, port=port)
        return
    print(f"NAS Bible Reader running at http://{'127.0.0.1' if host in ('0.0.0.0', '::') else host}:{port}")
    serve(app, host=host, port=port, threads=int(os.environ.get("NAS_BIBLE_THREADS", "8")))


if __name__ == "__main__":
    main()
