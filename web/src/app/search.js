// Client-side Bible search with no server, matching the desktop app (2.4.3+):
// every form of a word (stemming, King James endings, irregular forms like go/went/gone),
// "quoted words" = exact phrase, and words-starting-with when nothing else matches.
import { stem } from "./stemmer.js";

const memo = new Map();
const st = (w) => { let s = memo.get(w); if (s === undefined) { s = stem(w); memo.set(w, s); } return s; };

export function tokens(text) {
  return (text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[\p{L}\p{N}]+/gu)) || [];
}

function endings(t) {
  if (t.length < 3 || /(eth|est|dst)$/.test(t)) return [t];
  return t.endsWith("e") ? [t, t + "th", t + "st", t + "dst"] : [t, t + "eth", t + "est", t + "edst"];
}

// All stems that count as "this word": irregular forms (from the desktop app's word list) × KJV endings.
export function formsOf(t, wordforms) {
  const out = new Set();
  for (const w of (wordforms && wordforms[t]) || [t]) for (const f of endings(w)) out.add(st(f));
  return out;
}

export class Index {
  // chapters: [[book, chapter, [[verse, text], ...]], ...] as in data/text/<code>/all.json
  constructor(chapters) {
    this.refs = []; this.text = []; this.stems = []; this.words = [];
    this.post = new Map();
    for (const [b, c, verses] of chapters) for (const [v, t] of verses) {
      const id = this.refs.length;
      this.refs.push([b, c, v]); this.text.push(t);
      const ws = tokens(t), ss = ws.map(st);
      this.words.push(ws); this.stems.push(ss);
      for (const s of new Set(ss)) { let p = this.post.get(s); if (!p) this.post.set(s, (p = [])); p.push(id); }
    }
    this.vocab = null;
  }

  _union(stems) {
    const set = new Set();
    for (const s of stems) for (const id of this.post.get(s) || []) set.add(id);
    return set;
  }

  _filter(ids, book, testament, otLast) {
    return ids.filter((id) => {
      const b = this.refs[id][0];
      if (book && b !== book) return false;
      if (testament === "ot" && b > otLast) return false;
      if (testament === "nt" && b <= otLast) return false;
      return true;
    });
  }

  search(q, { mode = "all", book = 0, testament = "", wordforms = null, otLast = 39 } = {}) {
    q = q || "";
    if (mode === "all" && (q.match(/"/g) || []).length >= 2) mode = "phrase";
    let r = this._run(q, mode, wordforms);
    let note = "";
    if (!r.ids.length && mode === "all" && tokens(q).length) {
      r = this._run(q, "prefix", wordforms);
      if (r.ids.length) note = "No exact matches, so these are words starting with what you typed.";
    }
    const ids = this._filter(r.ids, book, testament, otLast).sort((a, b) => a - b);
    return { ids, mode, note, match: r.match };
  }

  _run(q, mode, wordforms) {
    const toks = tokens(q);
    if (!toks.length) return { ids: [], match: () => false };
    if (mode === "phrase") {
      const seq = toks.map(st);
      let cand = null;
      for (const s of new Set(seq)) {
        const set = new Set(this.post.get(s) || []);
        cand = cand ? new Set([...cand].filter((x) => set.has(x))) : set;
      }
      const ids = [...(cand || [])].filter((id) => {
        const ss = this.stems[id];
        outer: for (let i = 0; i + seq.length <= ss.length; i++) {
          for (let j = 0; j < seq.length; j++) if (ss[i + j] !== seq[j]) continue outer;
          return true;
        }
        return false;
      });
      const want = new Set(seq);
      return { ids, match: (w) => want.has(st(w)) };
    }
    if (mode === "prefix") {
      if (!this.vocab) { this.vocab = new Set(); for (const ws of this.words) for (const w of ws) this.vocab.add(w); }
      const groups = toks.map((t) => {
        const stems = new Set();
        for (const w of this.vocab) if (w.startsWith(t)) stems.add(st(w));
        return stems;
      });
      return this._and(groups, (w) => toks.some((t) => w.startsWith(t)));
    }
    const groups = toks.map((t) => formsOf(t, wordforms));
    if (mode === "any") {
      const all = new Set(); groups.forEach((g) => g.forEach((s) => all.add(s)));
      return { ids: [...this._union(all)], match: (w) => all.has(st(w)) };
    }
    const all = new Set(); groups.forEach((g) => g.forEach((s) => all.add(s)));
    return this._and(groups, (w) => all.has(st(w)));
  }

  _and(groups, match) {
    let cand = null;
    for (const g of groups) {
      const set = this._union(g);
      cand = cand ? new Set([...cand].filter((x) => set.has(x))) : set;
      if (!cand.size) break;
    }
    return { ids: [...(cand || [])], match };
  }
}
