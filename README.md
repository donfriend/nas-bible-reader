# NAS Bible Reader

A self-hosted King James Version (KJV) Bible reader designed to run on a Raspberry Pi or other Linux system.

Access your personal Bible study library from a computer, tablet, or smartphone using a web browser.

## Features

- Complete King James Version Bible
- Book and chapter navigation
- Scripture search
- Verse bookmarks
- Color-coded verse highlighting
- Personal notes and cross-references
- Reading Mode for distraction-free reading
- Direct links to individual verses
- Personal study information stored locally in SQLite

## Requirements

- Raspberry Pi or Linux computer
- Debian-based Linux operating system
- Python 3
- Python virtual-environment support
- Internet connection during installation
- A user account with sudo privileges

## Installation

1. Download or clone this repository onto your Raspberry Pi.
2. Open a terminal in the downloaded project directory.
3. Run:

   ```bash
   chmod +x install.sh
   sudo ./install.sh
   ```

4. The installer downloads the KJV database, installs the application requirements, initializes the personal study database, and creates a system service.

5. Open a browser and visit:

   `http://YOUR-PI-IP-ADDRESS:5001`

## Service Management

Check application status:

```bash
sudo systemctl status nas-bible
```

Restart the application:

```bash
sudo systemctl restart nas-bible
```

View application logs:

```bash
sudo journalctl -u nas-bible -f
```

## Personal Study Data

Bookmarks, highlights, and notes are stored in `study.sqlite` in the installation directory.

This file is created automatically and is not included in the GitHub repository.

Back up this file to preserve your personal study information.

## Bible Text and Database Attribution

The KJV database is downloaded from the Midvash Bible Data project:

https://github.com/midvash/bible-data

The project identifies the King James Version text as public domain. Its documentation also notes that the original source file for this particular KJV import was not recorded.

## Security

The application does not currently include user authentication.

Use it on a trusted local network or through a private VPN such as Tailscale. Do not expose it directly to the public internet or forward port 5001 from your router.

## Feedback and Testing

This project is being shared for testing and feedback.

Please report problems, suggestions, and improvements through the GitHub Issues page.
