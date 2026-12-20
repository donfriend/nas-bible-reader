// Tiny static server for web/dist with the same single-page fallback as Cloudflare Pages. For testing only.
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const PORT = +(process.env.PORT || 8788);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".txt": "text/plain" };
const headers = readFileSync(join(DIST, "_headers"), "utf8");
const csp = /Content-Security-Policy: (.*)/.exec(headers)[1];

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let file = normalize(join(DIST, path));
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  if (!existsSync(file) || statSync(file).isDirectory()) {
    if (path.startsWith("/data/") || extname(path)) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found"); }
    file = join(DIST, "index.html");
  }
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream", "Content-Security-Policy": csp.replace(" upgrade-insecure-requests", ""),
    "X-Content-Type-Options": "nosniff" });
  res.end(readFileSync(file));
}).listen(PORT, () => console.log(`Serving web/dist on http://localhost:${PORT}`));
