// Write SQL files that load the Bible text into D1 for search, plus its version hash.
// Only needed when the text changes: the deploy compares the hash with the database's.
//   node scripts/bible-sql.mjs <outdir>   -> <outdir>/version.txt and <outdir>/NN.sql
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const data = join(root, "..", "web", "public", "data");
const out = process.argv[2] || join(root, ".bible-sql");
const meta = JSON.parse(readFileSync(join(data, "meta.json"), "utf8"));
const codes = Object.keys(meta.translations);

const hash = createHash("sha256");
const texts = codes.map((t) => { const raw = readFileSync(join(data, "text", t, "all.json"), "utf8"); hash.update(t + "\0" + raw); return [t, JSON.parse(raw)]; });
const version = hash.digest("hex").slice(0, 16);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "version.txt"), version);

const esc = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const files = [];
let cur = ["DELETE FROM verses;", "INSERT INTO verses_fts(verses_fts) VALUES('delete-all');"], size = 0, id = 0, rows = [];
const flushStmt = () => { if (rows.length) { cur.push("INSERT INTO verses (id, t, b, c, v, text) VALUES " + rows.join(",") + ";"); rows = []; } };
const flushFile = () => { flushStmt(); files.push(cur.join("\n")); cur = []; size = 0; };
for (const [t, chapters] of texts) for (const [b, c, verses] of chapters) for (const [v, text] of verses) {
  const row = `(${++id},${esc(t)},${b},${c},${v},${esc(text)})`;
  if (rows.join(",").length + row.length > 90_000) flushStmt();
  rows.push(row); size += row.length;
  if (size > 4_000_000) flushFile();
}
flushStmt();
cur.push("INSERT INTO verses_fts(verses_fts) VALUES('rebuild');");
cur.push(`INSERT INTO settings (key, value) VALUES ('bible_version', ${esc(version)}) ON CONFLICT (key) DO UPDATE SET value = excluded.value;`);
flushFile();
files.forEach((s, i) => writeFileSync(join(out, String(i).padStart(2, "0") + ".sql"), s + "\n"));
console.log(`${id} verses in ${files.length} files, version ${version}`);
