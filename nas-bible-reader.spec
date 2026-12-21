# PyInstaller spec for the Gather Bible desktop app.
# Build:  python scripts/fetch_data.py --dest build/texts && pyinstaller nas-bible-reader.spec
import os
import sys

sys.path.insert(0, os.path.abspath("."))
from bible import __version__  # noqa: E402

APP = "Gather Bible"
TEXTS = os.path.join("build", "texts")

datas = [
    ("bible/templates", "bible/templates"),
    ("bible/static", "bible/static"),
    ("bible/data", "bible/data"),
]
for code in ("kjv", "asv", "web"):
    path = os.path.join(TEXTS, code + ".sqlite")
    if not os.path.exists(path):
        raise SystemExit(f"Missing {path}. Run: python scripts/fetch_data.py --dest {TEXTS}")
    datas.append((path, "texts"))

hidden = ["waitress", "certifi"]
if sys.platform == "darwin":
    hidden += ["webview.platforms.cocoa"]
elif sys.platform == "win32":
    hidden += ["webview.platforms.edgechromium", "webview.platforms.winforms"]

a = Analysis(
    ["desktop.py"],
    pathex=["."],
    datas=datas,
    hiddenimports=hidden,
    excludes=["tkinter", "pytest", "IPython", "matplotlib", "numpy"],
    noarchive=False,
)
pyz = PYZ(a.pure)

icon = {"darwin": "packaging/macos/icon.icns", "win32": "packaging/windows/icon.ico"}.get(sys.platform)
if os.environ.get("NBR_ONEFILE") and sys.platform == "win32":
    # Single self-contained .exe (unpacks to a temp folder on each start).
    exe = EXE(
        pyz, a.scripts, a.binaries, a.datas, [],
        name="NAS-Bible-Reader",
        console=False,
        icon=icon,
        upx=False,
    )
exe = None if os.environ.get("NBR_ONEFILE") else EXE(
    pyz, a.scripts, [],
    exclude_binaries=True,
    name=APP if sys.platform != "linux" else "nas-bible-reader",
    console=False,
    icon=icon,
    version=None,
)
coll = COLLECT(exe, a.binaries, a.datas, name=APP) if exe else None

if coll and sys.platform == "darwin":
    app = BUNDLE(
        coll,
        name=APP + ".app",
        icon=icon,
        bundle_identifier="io.github.nasbiblereader",
        version=__version__,
        info_plist={
            "CFBundleDisplayName": APP,
            "CFBundleName": APP,
            "CFBundleShortVersionString": __version__,
            "CFBundleVersion": __version__,
            "NSHighResolutionCapable": True,
            "LSApplicationCategoryType": "public.app-category.reference",
            "NSHumanReadableCopyright": "MIT licence. Scripture texts are in the public domain.",
            # Local server only: allow plain http to 127.0.0.1
            "NSAppTransportSecurity": {"NSAllowsLocalNetworking": True},
        },
    )
