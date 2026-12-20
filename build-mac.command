#!/bin/bash
# Builds "NAS Bible Reader.app" on this Mac and copies it to Applications.
# Double-click to run. Takes a few minutes the first time.
set -euo pipefail
cd "$(dirname "$0")"
APP="NAS Bible Reader"

command -v python3 >/dev/null || { echo "Python 3 is required (xcode-select --install or brew install python)."; read -n1; exit 1; }

echo "Setting up build tools..."
[ -x .build-venv/bin/python ] || python3 -m venv .build-venv
.build-venv/bin/pip install -q --disable-pip-version-check -r requirements-desktop.txt

echo "Preparing Bible texts..."
mkdir -p build/texts
for f in kjv asv web; do
  if [ ! -f "build/texts/$f.sqlite" ] && [ -f "$f.sqlite" ]; then cp "$f.sqlite" build/texts/; fi
done
.build-venv/bin/python scripts/fetch_data.py --dest build/texts

echo "Building the app..."
.build-venv/bin/pyinstaller --noconfirm --log-level WARN nas-bible-reader.spec

DEST=/Applications
[ -w "$DEST" ] || { DEST="$HOME/Applications"; mkdir -p "$DEST"; }
rm -rf "$DEST/$APP.app"
cp -R "dist/$APP.app" "$DEST/"

# Carry over study data from this folder's web version the first time.
SUPPORT="$HOME/Library/Application Support/$APP"
if [ -f study.sqlite ] && [ ! -f "$SUPPORT/study.sqlite" ]; then
  mkdir -p "$SUPPORT"
  # SQLite backup copies safely even while the web version is running
  .build-venv/bin/python -c "import sqlite3,sys; sqlite3.connect(sys.argv[1]).backup(sqlite3.connect(sys.argv[2]))" \
    study.sqlite "$SUPPORT/study.sqlite"
  if [ -f strongs.sqlite ]; then cp -p strongs.sqlite "$SUPPORT/strongs.sqlite"; fi
  echo "Copied your existing notes and highlights into the app."
fi

echo "Installed: $DEST/$APP.app"
open "$DEST/$APP.app"
