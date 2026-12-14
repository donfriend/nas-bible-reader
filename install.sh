
#!/bin/bash
set -euo pipefail

# NAS Bible Reader installer
# Run with: sudo ./install.sh [installation_directory]

SOURCE_DIR="$(cd "$(dirname "$0")" && pwd)"
INSTALL_DIR="${1:-/opt/nas-bible}"

# Require root privileges
if [ "$EUID" -ne 0 ]; then
    echo "Please run this installer with sudo."
    exit 1
fi

# Identify the normal user running sudo
INSTALL_USER="${SUDO_USER:-}"

if [ -z "$INSTALL_USER" ] || [ "$INSTALL_USER" = "root" ]; then
    echo "Could not identify the installing user."
    echo "Run this script using sudo from your normal user account."
    exit 1
fi

INSTALL_GROUP="$(id -gn "$INSTALL_USER")"

# Protect an existing Bible Reader installation
if [ -f /etc/systemd/system/nas-bible.service ]; then
    echo "An existing NAS Bible Reader service was found."
    echo "Installation stopped to protect the existing service."
    exit 1
fi

echo "NAS Bible Reader installer"
echo "Installation directory: $INSTALL_DIR"
echo "Service account: $INSTALL_USER"
echo

# Check required application files
for file in app.py requirements.txt; do
    if [ ! -f "$SOURCE_DIR/$file" ]; then
        echo "Missing required file: $SOURCE_DIR/$file"
        echo "Please make sure the release files are complete."
        exit 1
    fi
done
# Download the KJV database if it is not already present
if [ ! -f "$SOURCE_DIR/kjv.sqlite" ]; then
    echo "Downloading the King James Version database..."

    if ! command -v curl >/dev/null 2>&1; then
        echo "curl is required to download the KJV database."
        exit 1
    fi

    if ! curl -fL --retry 3 \
        -o "$SOURCE_DIR/kjv.sqlite.tmp" \
        "https://raw.githubusercontent.com/midvash/bible-data/main/versions/en/kjv/kjv.sqlite"; then
        rm -f "$SOURCE_DIR/kjv.sqlite.tmp"
        echo "KJV database download failed."
        exit 1
    fi

    mv "$SOURCE_DIR/kjv.sqlite.tmp" "$SOURCE_DIR/kjv.sqlite"
fi
# Verify KJV database structure and contents
python3 - "$SOURCE_DIR/kjv.sqlite" <<'PY'
import sqlite3
import sys

required_columns = {
    "id", "book_id", "chapter", "number", "text"
}

try:
    db = sqlite3.connect(sys.argv[1])

    columns = {
        row[1] for row in
        db.execute("PRAGMA table_info(verses)").fetchall()
    }

    missing = required_columns - columns

    if missing:
        raise SystemExit(
            f"Database is missing required columns: "
            f"{', '.join(sorted(missing))}"
        )

    count = db.execute(
        "SELECT COUNT(*) FROM verses"
    ).fetchone()[0]

    if count == 0:
        raise SystemExit("The verses table is empty.")

    print(f"KJV database verified: {count:,} verses.")
    db.close()

except sqlite3.Error as error:
    raise SystemExit(f"Unable to read the KJV database: {error}")
PY

# Create installation directory
mkdir -p "$INSTALL_DIR"

# Install application files
install -m 644 "$SOURCE_DIR/app.py" "$INSTALL_DIR/app.py"
install -m 644 "$SOURCE_DIR/requirements.txt" "$INSTALL_DIR/requirements.txt"

# Install KJV database only if one is not already present
if [ ! -f "$INSTALL_DIR/kjv.sqlite" ]; then
    install -m 644 "$SOURCE_DIR/kjv.sqlite" "$INSTALL_DIR/kjv.sqlite"
fi

# Create a private Python environment
if [ ! -d "$INSTALL_DIR/venv" ]; then
    python3 -m venv "$INSTALL_DIR/venv"
fi

# Install Python requirements
"$INSTALL_DIR/venv/bin/pip" install -r "$INSTALL_DIR/requirements.txt"

# Initialize personal study database
cd "$INSTALL_DIR"
"$INSTALL_DIR/venv/bin/python" -c \
    "import app; app.init_study_db()"

# Set ownership
chown -R "$INSTALL_USER:$INSTALL_GROUP" "$INSTALL_DIR"

# Create systemd service
cat > /etc/systemd/system/nas-bible.service <<SERVICE
[Unit]
Description=NAS King James Bible Reader
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$INSTALL_USER
Group=$INSTALL_GROUP
WorkingDirectory=$INSTALL_DIR
ExecStart=$INSTALL_DIR/venv/bin/python $INSTALL_DIR/app.py
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
SERVICE

# Enable and start service
systemctl daemon-reload
systemctl enable --now nas-bible.service

echo
echo "Installation completed successfully."
echo "The NAS Bible Reader service is enabled and running."
echo "Open http://YOUR-NAS-IP:5001 in your browser."
