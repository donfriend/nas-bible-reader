"""CI check (Windows only): the updater's swap script replaces a single .exe and a
portable folder once the running app has quit, and rolls nothing back on success."""
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from bible.updater import WIN_SWAP  # noqa: E402

root = tempfile.mkdtemp()
script = os.path.join(root, "swap.ps1")
open(script, "w", encoding="utf-8").write(WIN_SWAP)
launch = os.path.join(os.environ["SystemRoot"], "System32", "whoami.exe")


def run(mode, new, dest, held):
    # A stand-in for the running app: keeps a file open for 3 seconds, then quits.
    app = subprocess.Popen([sys.executable, "-c", f"import time; f=open({held!r},'rb'); time.sleep(3)"])
    subprocess.run(["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script,
                    str(app.pid), new, dest, mode, launch], check=True, timeout=60)
    assert app.poll() is not None, "swap didn't wait for the app to quit"


# single .exe
d = os.path.join(root, "exe")
os.makedirs(os.path.join(d, "dl"))
dest, new = os.path.join(d, "App.exe"), os.path.join(d, "dl", "App.exe")
open(dest, "w").write("old")
open(new, "w").write("new")
run("exe", new, dest, dest)
assert open(dest).read() == "new", "exe not replaced"

# portable folder
p = os.path.join(root, "portable")
dest = os.path.join(p, "NAS Bible Reader")
new = os.path.join(p, "dl", "unzipped", "NAS Bible Reader")
os.makedirs(os.path.join(dest, "_internal"))
os.makedirs(os.path.join(new, "_internal"))
open(os.path.join(dest, "App.exe"), "w").write("old")
open(os.path.join(dest, "_internal", "stale.txt"), "w").write("old")
open(os.path.join(new, "App.exe"), "w").write("new")
open(os.path.join(new, "_internal", "fresh.txt"), "w").write("new")
run("portable", new, dest, os.path.join(dest, "App.exe"))
assert open(os.path.join(dest, "App.exe")).read() == "new", "portable app not replaced"
assert os.path.exists(os.path.join(dest, "_internal", "fresh.txt"))
assert not os.path.exists(os.path.join(dest, "_internal", "stale.txt")), "old files left behind"
assert not os.path.exists(dest + ".old"), "backup not cleaned up"
print("Windows update swap: OK")
