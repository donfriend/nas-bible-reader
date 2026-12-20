# Install NAS Bible Reader on Windows

Works on Windows 10 and 11 (64-bit). No administrator rights are needed.

## Download

[![Download for Windows](https://img.shields.io/badge/Download%20for%20Windows-0078D4?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest/download/NAS-Bible-Reader-Windows-Setup.exe)

Other options: [![Single .exe](https://img.shields.io/badge/Single%20.exe-2B5797?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest/download/NAS-Bible-Reader-Windows.exe) [![Portable .zip](https://img.shields.io/badge/Portable%20.zip-5A6B7B?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest/download/NAS-Bible-Reader-Windows-Portable.zip)

| Choose | File | What it is |
|---|---|---|
| **Recommended** | [**NAS-Bible-Reader-Windows-Setup.exe**](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest/download/NAS-Bible-Reader-Windows-Setup.exe) | Installer: adds a Start menu entry and an optional desktop shortcut |
| Single file | [NAS-Bible-Reader-Windows.exe](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest/download/NAS-Bible-Reader-Windows.exe) | One program file, nothing to install; just double-click it. Starts a few seconds slower. |
| Portable | [NAS-Bible-Reader-Windows-Portable.zip](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest/download/NAS-Bible-Reader-Windows-Portable.zip) | Unzip anywhere (e.g. a USB stick) and run `NAS Bible Reader.exe` |

All downloads: [Releases page](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest)

## Install

1. Download **NAS-Bible-Reader-Windows-Setup.exe** and open it.
2. If Windows shows **"Windows protected your PC"**, click **More info**, then **Run anyway**. This appears because the app isn't signed with a paid certificate; it's safe to continue.
3. Click through the installer. Tick **Create a desktop shortcut** if you'd like one.
4. Open **NAS Bible Reader** from the Start menu.

Using the single-file `.exe`? Steps 2 and 4 are the same. Some antivirus programs are wary of single-file apps like this one; if yours blocks it, use the installer instead.

## Your study data

Your notes, highlights, bookmarks and reading plans are saved in `%APPDATA%\NAS Bible Reader`, not with the program, so updating or uninstalling the app keeps them. To back them up or move them to another computer, use **Settings → Download backup** and **Import** in the app.

**Strong's word study** is an optional extra: open **Settings → Download Strong's word study** (about 110 MB, once).

## Updating

From version 2.2 on, the app checks for updates when it starts. When a new version is out, a yellow bar appears at the top: click **Update now** and the app downloads the update, checks it against GitHub's fingerprint, installs it and reopens. Your notes stay as they are. Click **Later** to skip that version; you can always use **Settings → Updates → Check for updates now**, or turn automatic checks off there.

From version 2.3.1 this works the same way for the single-file `.exe` and the portable folder: **Update now** replaces the file (or the folder's contents) after the app closes, then reopens it. If the app is somewhere Windows won't let it write, such as Program Files, the bar shows a **Download** button instead.

If you use the single-file `.exe` or the portable zip and are on 2.3.0 or earlier, download the newest version by hand once; after that, updates happen inside the app.

Updating from 2.1 to 2.2 has to be done once by hand: download and run the newest Setup file. It replaces the old version and keeps your data.

## Uninstalling

**Settings → Apps → Installed apps → NAS Bible Reader → Uninstall.** To also remove your study data, delete the `%APPDATA%\NAS Bible Reader` folder.

## Troubleshooting

- **The window is blank:** the app uses Microsoft Edge WebView2, which is built into Windows 10 and 11. If it has been removed, install the "Evergreen Bootstrapper" from [Microsoft's WebView2 page](https://developer.microsoft.com/microsoft-edge/webview2/).
- **Something else went wrong:** the log is in `%APPDATA%\NAS Bible Reader\logs\app.log`.

[← Back to the project](../README.md) · [Mac instructions](install-mac.md)
