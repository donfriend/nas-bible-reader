# Install NAS Bible Reader on a Mac

Works on Macs with Apple Silicon (M1, M2, M3, M4 or later). To check: **Apple menu → About This Mac**; the "Chip" line should say Apple. Intel Macs aren't supported by this download, but they can use the [web version](../README.md#macos).

## Download

[![Download for Mac](https://img.shields.io/badge/Download%20for%20Mac-000000?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/donfriend/nas-bible-reader/releases/latest/download/NAS-Bible-Reader-Mac.dmg)

All downloads: [Releases page](https://github.com/donfriend/nas-bible-reader/releases/latest)

## Install

1. Open the downloaded **NAS-Bible-Reader-Mac.dmg**.
2. Drag **NAS Bible Reader** onto the **Applications** folder in that window.
3. Open **Applications** and double-click **NAS Bible Reader**.
4. The first time, macOS says it can't check the app for malicious software, because the app isn't signed with a paid Apple developer certificate. Click **Done** (or **OK**), then:
   - open **System Settings → Privacy & Security**,
   - scroll down to the message about **NAS Bible Reader**, and click **Open Anyway**,
   - confirm with your password or Touch ID, then click **Open**.

   You only need to do this once.
5. Optional: drag the app from Applications to your Dock to keep it handy.

## Your study data

Your notes, highlights, bookmarks and reading plans are saved in `~/Library/Application Support/NAS Bible Reader`, not inside the app, so updating or deleting the app keeps them. To back them up or move them to another computer, use **Settings → Download backup** and **Import** in the app.

**Strong's word study** is an optional extra: open **Settings → Download Strong's word study** (about 110 MB, once).

## Updating

From version 2.2 on, the app checks for updates when it starts. When a new version is out, a yellow bar appears at the top: click **Update now** and the app downloads the update, checks it against GitHub's fingerprint, replaces itself and reopens. You won't see the security warning again for updates. Your notes stay as they are. Click **Later** to skip that version; you can always use **Settings → Updates → Check for updates now**, or turn automatic checks off there.

From version 2.3.1, if the app is running straight from the disk image, or from a copy macOS has quarantined, **Update now** installs the new version into your Applications folder and opens it from there. Before 2.3.1 those copies only offered a **Download** button; download the newest version once by hand and drag it into Applications.

Updating from 2.1 to 2.2 has to be done once by hand: download the newest `.dmg` and drag the app into Applications, choosing **Replace**.

## Uninstalling

Drag **NAS Bible Reader** from Applications to the Trash. To also remove your study data, delete the folder `~/Library/Application Support/NAS Bible Reader` (in Finder, **Go → Go to Folder…** and paste that path).

## Troubleshooting

- **"NAS Bible Reader is damaged and can't be opened"**: this can happen with unsigned downloads. Open **Terminal** and run `xattr -dr com.apple.quarantine "/Applications/NAS Bible Reader.app"`, then open the app again.
- **Something else went wrong:** the log is in `~/Library/Application Support/NAS Bible Reader/logs/app.log`.

[← Back to the project](../README.md) · [Windows instructions](install-windows.md)
