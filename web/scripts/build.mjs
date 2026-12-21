// Builds web/dist from web/src + web/public + the desktop app's shared look (../bible/static).
// No dependencies: plain Node 18+. Usage (from web/):  node scripts/build.mjs
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(WEB, "dist"), SRC = join(WEB, "src"), PUB = join(WEB, "public"), DESK = join(WEB, "..", "bible", "static");
const pkg = JSON.parse(readFileSync(join(WEB, "package.json"), "utf8"));
let rev = process.env.CF_PAGES_COMMIT_SHA || "";
if (!rev) { try { rev = execSync("git rev-parse HEAD", { cwd: WEB, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch (e) { rev = ""; } }
const VERSION = pkg.version + (rev ? "+" + rev.slice(0, 7) : "");

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
if (!existsSync(join(PUB, "data", "meta.json"))) {
  console.error("web/public/data is missing. Run: python web/build/export.py <text dir>");
  process.exit(1);
}
cpSync(PUB, DIST, { recursive: true });
cpSync(SRC, DIST, { recursive: true });
mkdirSync(join(DIST, "static"), { recursive: true });
for (const f of ["app.css", "prefs.js", "backgrounds.js", "tour.js", "icon.svg", "icon-192.png", "icon-512.png"]) cpSync(join(DESK, f), join(DIST, "static", f));
cpSync(join(DESK, "fonts"), join(DIST, "static", "fonts"), { recursive: true });

const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const shell = ["/", "/web.css", "/community.css", "/manifest.webmanifest",
  ...walk(join(DIST, "app")).map((p) => "/" + relative(DIST, p).split("\\").join("/")),
  "/static/app.css", "/static/prefs.js", "/static/backgrounds.js", "/static/tour.js", "/static/fonts/inter.woff2", "/static/fonts/source-serif.woff2", "/static/fonts/source-serif-italic.woff2", "/static/icon.svg", "/static/icon-192.png",
  "/data/meta.json", "/data/votd.json"];

for (const f of ["index.html", "sw.js"]) {
  const p = join(DIST, f);
  writeFileSync(p, readFileSync(p, "utf8").replaceAll("__VERSION__", VERSION).replace("__SHELL__", JSON.stringify(shell)));
}
// Unversioned shell links in index.html still need the query string stripped for the service worker match.
const files = walk(DIST);
const size = files.reduce((n, p) => n + statSync(p).size, 0);
const big = files.map((p) => [statSync(p).size, relative(DIST, p)]).sort((a, b) => b[0] - a[0])[0];
console.log(`Built web/dist ${VERSION}: ${files.length.toLocaleString()} files, ${(size / 1048576).toFixed(1)} MB; largest ${big[1]} ${(big[0] / 1048576).toFixed(1)} MB`);
if (files.length > 20000) { console.error("Over the Cloudflare Pages limit of 20,000 files"); process.exit(1); }
if (big[0] > 25 * 1048576) { console.error("A file is over the Cloudflare Pages limit of 25 MiB"); process.exit(1); }
