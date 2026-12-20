#!/bin/bash
set -euo pipefail

# NAS Bible Reader installer for Debian-based Linux (Raspberry Pi, NAS, server).
#   sudo ./install.sh [--dir /opt/nas-bible] [--port 5001] [--with-strongs]
# Running it again upgrades an existing install and keeps your study data.

SOURCE_DIR="$(cd "$(dirname "$0")" && pwd)"
INSTALL_DIR="/opt/nas-bible"
PORT="5001"
STRONGS=""
while [ $# -gt 0 ]; do
    case "$1" in
        --dir) INSTALL_DIR="$2"; shift 2 ;;
        --port) PORT="$2"; shift 2 ;;
        --with-strongs) STRONGS="--strongs"; shift ;;
        --no-strongs) STRONGS=""; shift ;;   # default; kept for compatibility
        /*) INSTALL_DIR="$1"; shift ;;   # old style: ./install.sh /path
        *) echo "Unknown option: $1"; exit 1 ;;
    esac
done

if [ "$EUID" -ne 0 ]; then
    echo "Please run this installer with sudo."
    exit 1
fi
INSTALL_USER="${SUDO_USER:-}"
if [ -z "$INSTALL_USER" ] || [ "$INSTALL_USER" = "root" ]; then
    echo "Run this script using sudo from your normal user account."
    exit 1
fi
INSTALL_GROUP="$(id -gn "$INSTALL_USER")"
SERVICE=/etc/systemd/system/nas-bible.service

for cmd in python3 curl; do
    command -v "$cmd" >/dev/null 2>&1 || { echo "$cmd is required (sudo apt install python3 python3-venv curl)."; exit 1; }
done
python3 -c "import venv" 2>/dev/null || { echo "Python venv support is required (sudo apt install python3-venv)."; exit 1; }

echo "NAS Bible Reader installer"
echo "Installation directory: $INSTALL_DIR"
echo "Service account: $INSTALL_USER   Port: $PORT"
echo

UPGRADE=0
if [ -f "$SERVICE" ]; then
    UPGRADE=1
    echo "Existing installation found: upgrading (your study data is kept)."
    systemctl stop nas-bible.service || true
fi

mkdir -p "$INSTALL_DIR"
if [ -f "$INSTALL_DIR/study.sqlite" ]; then
    cp -p "$INSTALL_DIR/study.sqlite" "$INSTALL_DIR/study.sqlite.backup-$(date +%Y%m%d-%H%M%S)"
    echo "Backed up study.sqlite."
fi

# Application files (data files are never overwritten)
install -m 644 "$SOURCE_DIR/app.py" "$SOURCE_DIR/requirements.txt" "$INSTALL_DIR/"
rm -rf "$INSTALL_DIR/bible" "$INSTALL_DIR/scripts"
cp -r "$SOURCE_DIR/bible" "$SOURCE_DIR/scripts" "$INSTALL_DIR/"
for f in kjv.sqlite asv.sqlite web.sqlite; do
    if [ -f "$SOURCE_DIR/$f" ] && [ ! -f "$INSTALL_DIR/$f" ]; then
        install -m 644 "$SOURCE_DIR/$f" "$INSTALL_DIR/$f"
    fi
done

[ -d "$INSTALL_DIR/venv" ] || python3 -m venv "$INSTALL_DIR/venv"
"$INSTALL_DIR/venv/bin/pip" install -q --disable-pip-version-check -r "$INSTALL_DIR/requirements.txt"
"$INSTALL_DIR/venv/bin/python" "$INSTALL_DIR/scripts/fetch_data.py" --dest "$INSTALL_DIR" $STRONGS

chown -R "$INSTALL_USER:$INSTALL_GROUP" "$INSTALL_DIR"

cat > "$SERVICE" <<SERVICEFILE
[Unit]
Description=NAS Bible Reader
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$INSTALL_USER
Group=$INSTALL_GROUP
WorkingDirectory=$INSTALL_DIR
Environment=NAS_BIBLE_HOST=0.0.0.0
Environment=NAS_BIBLE_PORT=$PORT
ExecStart=$INSTALL_DIR/venv/bin/python $INSTALL_DIR/app.py
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full

[Install]
WantedBy=multi-user.target
SERVICEFILE

systemctl daemon-reload
systemctl enable --now nas-bible.service

IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo
if [ "$UPGRADE" = 1 ]; then echo "Upgrade complete."; else echo "Installation complete."; fi
echo "Open http://${IP:-YOUR-DEVICE-IP}:$PORT in a browser on your network."
echo "Then open Settings and set a site password so only your household can use it."
