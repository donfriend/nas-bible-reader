// Copy the Bible content published with the website into the API's static assets under /v1.
import { cpSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const src = join(root, "..", "web", "public", "data");
const out = join(root, "public");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(src, join(out, "v1"), { recursive: true });
writeFileSync(join(out, "_headers"), `/v1/*
  Access-Control-Allow-Origin: *
  Cross-Origin-Resource-Policy: cross-origin
  Cache-Control: public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800
  X-Content-Type-Options: nosniff
`);
console.log("API assets ready in", out);
