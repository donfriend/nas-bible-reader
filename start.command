#!/bin/bash
# NAS Bible Reader for macOS — double-click to start; close this window to stop.
# Listens on this Mac only. To share with other devices on your Wi-Fi, run:
#   NAS_BIBLE_HOST=0.0.0.0 ./start.command     (and set a site password in Settings)
set -e
cd "$(dirname "$0")"

if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 is required. Install it with: xcode-select --install  (or: brew install python)"
  read -n1 -p "Press any key to close..."; exit 1
fi

if [ ! -x venv/bin/python ]; then
  echo "First run: setting up Python environment..."
  python3 -m venv venv
fi

# Reinstall packages whenever requirements.txt changes
REQ_HASH="$(shasum requirements.txt | cut -d' ' -f1)"
if [ "$(cat venv/.req-hash 2>/dev/null)" != "$REQ_HASH" ]; then
  echo "Installing Python packages..."
  venv/bin/pip install -q --disable-pip-version-check -r requirements.txt
  echo "$REQ_HASH" > venv/.req-hash
fi

venv/bin/python scripts/fetch_data.py

export NAS_BIBLE_HOST="${NAS_BIBLE_HOST:-127.0.0.1}"
export NAS_BIBLE_PORT="${NAS_BIBLE_PORT:-5001}"
( sleep 2; open "http://127.0.0.1:${NAS_BIBLE_PORT}" ) &
echo "Close this window (or press Ctrl+C) to stop the reader."
exec venv/bin/python app.py
