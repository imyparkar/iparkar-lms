#!/usr/bin/env node
/**
 * CIH Self Paced Study Course — guide Markdown → study-engine chapters.
 *
 *   node scripts/cih-sps/convert.mjs [--chapters 1,2,3] [--no-figures]
 *
 * Source: the Markdown the iParkar CIH® Exam Study Guide (Edition 1) PDF is built from, copied into
 * imports/cih-sps/source/chNN/ (git-ignored: this repository is public). The PDF is the fallback only.
 *
 * Course structure (docs/CIH-STUDY-COURSE.md §2):
 *   study domain  N      = module N = guide chapter N
 *   study chapter N.0    = module overview (optional): lead, objectives, prerequisites, blueprint, Overview text
 *   study chapter N.M    = guide section N.M (one lesson screen + its worked examples + knowledge check)
 *   study chapter N.90   = applied case, review and references
 *   study chapter N.99   = chapter quiz (pool + pass mark; see the doc)
 *
 * Every number and every sentence is carried as the guide gives it. Conversions only change markup:
 * $tex$ → \( tex \), <sub>/<sup> → Unicode or TeX, ::: blocks → engine blocks.
 *
 * Outputs (all git-ignored):
 *   imports/cih-sps/chapters/<id>.json     chapter packages (lesson content; items merged from authoring/)
 *   imports/cih-sps/assets/cih-sps/*.webp  figures (served only through /api/study/asset)
 *   imports/cih-sps/structure.json         sections, hours, counts — read by build_manifest.mjs
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import yaml from "js-yaml";
import sharp from "sharp";

const ROOT = process.cwd();
const SRC = join(ROOT, "imports/cih-sps/source");
const OUT = join(ROOT, "imports/cih-sps/chapters");
const ASSETS = join(ROOT, "imports/cih-sps/assets/cih-sps");
const AUTH = join(ROOT, "imports/cih-sps/authoring");
const EDITION = "Edition 1 (December 2026)";

const argv = process.argv.slice(2);
const only = argv.includes("--chapters") ? new Set(argv[argv.indexOf("--chapters") + 1].split(",").map(Number)) : null;
const figures = !argv.includes("--no-figures");

/** Designed hours per module (CLAUDE.md §3, D1: 40 h). */
export const HOURS = { 1: 2, 2: 2, 3: 2.5, 4: 2.5, 5: 2.5, 6: 2.5, 7: 2, 8: 2, 9: 2.5, 10: 2.5, 11: 2, 12: 2, 13: 2, 14: 1.5, 15: 2.5, 16: 3, 17: 4 };

const flags = []; // conversion notes for the register
const flag = (where, msg) => flags.push({ where, msg });

// ---------------------------------------------------------------- inline markup
const SUB = { 0: "₀", 1: "₁", 2: "₂", 3: "₃", 4: "₄", 5: "₅", 6: "₆", 7: "₇", 8: "₈", 9: "₉", "+": "₊", "-": "₋", "−": "₋", "=": "₌", "(": "₍", ")": "₎",
  a: "ₐ", e: "ₑ", h: "ₕ", i: "ᵢ", j: "ⱼ", k: "ₖ", l: "ₗ", m: "ₘ", n: "ₙ", o: "ₒ", p: "ₚ", r: "ᵣ", s: "ₛ", t: "ₜ", u: "ᵤ", v: "ᵥ", x: "ₓ" };
const SUP = { 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹", "+": "⁺", "-": "⁻", "−": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", n: "ⁿ", i: "ⁱ" };
const ENT = { "&rsquo;": "’", "&lsquo;": "‘", "&rdquo;": "”", "&ldquo;": "“", "&amp;": "&", "&nbsp;": " ", "&ndash;": "–", "&mdash;": "—", "&times;": "×", "&minus;": "−", "&deg;": "°", "&micro;": "µ" };

function scriptText(s, map, texOp) {
  const chars = [...s];
  if (chars.every((c) => map[c])) return chars.map((c) => map[c]).join("");
  return null;
}


/** Parses "<sub>..</sub>" / "<sup>..</sup>" (nested) starting at i; returns [node, end]. */
function parseScript(s, i) {
  const tag = s.slice(i + 1, i + 4);
  let j = i + 5;
  const kids = [];
  let buf = "";
  while (j < s.length) {
    if (s.startsWith(`</${tag}>`, j)) { if (buf) kids.push(buf); return [{ tag, kids }, j + 6]; }
    if (s.startsWith("<sub>", j) || s.startsWith("<sup>", j)) { if (buf) kids.push(buf), (buf = ""); const [n, e] = parseScript(s, j); kids.push(n); j = e; continue; }
    buf += s[j++];
  }
  return [{ tag, kids: [buf] }, j];
}
const texEsc = (x) => x.replace(/[\\{}$%#&_^]/g, (c) => `\\${c}`);
function nodeTex(n) {
  return n.kids.map((k) => typeof k === "string" ? (k ? `\\text{${texEsc(k)}}` : "") : `${k.tag === "sub" ? "_" : "^"}{${nodeTex(k)}}`).join("");
}
function scripts(t) {
  let out = "";
  let i = 0;
  while (i < t.length) {
    const k = t.slice(i).search(/<su[bp]>/);
    if (k < 0) { out += t.slice(i); break; }
    out += t.slice(i, i + k);
    i += k;
    // base = trailing run of non-space characters already emitted
    const bm = /[^\s()\[\]=,;/×·+−-]*$/.exec(out);
    let base = bm ? bm[0] : "";
    out = out.slice(0, out.length - base.length);
    const chain = [];
    while (t.startsWith("<sub>", i) || t.startsWith("<sup>", i)) { const [n, e] = parseScript(t, i); chain.push(n); i = e; }
    const simple = chain.every((n) => n.kids.every((x) => typeof x === "string"));
    const uni = simple ? chain.map((n) => scriptText(n.kids.join(""), n.tag === "sub" ? SUB : SUP)) : [null];
    if (uni.every((u) => u !== null)) out += base + uni.join("");
    else out += `\\(${base ? `\\text{${texEsc(base)}}` : "{}"}${chain.map((n) => `${n.tag === "sub" ? "_" : "^"}{${nodeTex(n)}}`).join("")}\\)`;
  }
  return out;
}

/** Guide inline markdown → engine md (**bold**, *italic*, \( TeX \)). */
export function inline(s, where = "") {
  let t = s;
  for (const [k, v] of Object.entries(ENT)) t = t.split(k).join(v);
  if (/&[a-z]+;/.test(t)) flag(where, `unknown HTML entity in: ${t.slice(0, 80)}`);
  // <sub>/<sup> (possibly nested): Unicode where every character has a form, otherwise one TeX span with its base.
  t = scripts(t);
  if (/<\/?[a-z]+/i.test(t)) flag(where, `HTML tag left in text: ${t.slice(0, 80)}`);
  // $tex$ → \( tex \)  (no escaped dollars occur in the source)
  t = t.replace(/\$([^$]+)\$/g, (_, x) => `\\(${x.trim()}\\)`);
  // [text](url) links do not occur; strip defensively
  t = t.replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, "$1");
  return t;
}

const plain = (s) => inline(s).replace(/\*\*|\*/g, "").replace(/\\\(|\\\)/g, "");

// ---------------------------------------------------------------- block attributes
function parseOpen(line) {
  // ::: type [number] "title" ["status"] key="value" ...
  const m = /^:::\s*([a-z]+)\s*(.*)$/.exec(line);
  const type = m[1];
  let rest = m[2];
  const attrs = {};
  rest = rest.replace(/\b([a-z]+)="((?:[^"\\]|\\.)*)"/g, (_, k, v) => { attrs[k] = v; return ""; });
  const quoted = [...rest.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((q) => q[1]);
  const num = /^\s*([0-9]+\.[0-9]+[a-z]?)/.exec(rest)?.[1] ?? null;
  return { type, num, title: quoted[0] ?? null, status: quoted[1] ?? null, attrs };
}

// ---------------------------------------------------------------- generic body → blocks
function tableFrom(lines, where) {
  const rows = lines.map((l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim()));
  const header = rows[0];
  const body = rows.slice(1).filter((r) => !r.every((c) => /^:?-{3,}:?$/.test(c)));
  return { columns: header.map((c) => plain(c)), rows: body.map((r) => r.map((c) => inline(c, where))) };
}

/** Converts a run of guide lines (no ::: blocks) into engine blocks. */
function proseBlocks(lines, where) {
  const out = [];
  let i = 0;
  const para = [];
  const flushPara = () => { if (para.length) { out.push({ type: "text", origin: "source", md: inline(para.join(" "), where) }); para.length = 0; } };
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { flushPara(); i++; continue; }
    let h;
    if ((h = /^(#{3,4})\s+(.*)$/.exec(line))) { flushPara(); out.push({ type: "heading", text: plain(h[2]), level: h[1].length }); i++; continue; }
    if (/^Table:/.test(line)) {
      flushPara();
      const cap = line.replace(/^Table:\s*/, "");
      const [num, ...rest] = cap.split("|").map((s) => s.trim());
      i++;
      while (i < lines.length && !lines[i].trim()) i++;
      const tl = [];
      while (i < lines.length && /^\|/.test(lines[i])) tl.push(lines[i++]);
      const t = tableFrom(tl, where);
      let note;
      let j = i;
      while (j < lines.length && !lines[j].trim()) j++;
      if (j < lines.length && /^(Source|Sources|Note|Notes)s?[:.]/.test(lines[j])) { note = inline(lines[j], where); i = j + 1; }
      out.push({ type: "table", origin: "source", caption: `Table ${num} · ${plain(rest.join("|"))}`, ...t, ...(note ? { note } : {}) });
      continue;
    }
    if (/^\|/.test(line)) {
      flushPara();
      const tl = [];
      while (i < lines.length && /^\|/.test(lines[i])) tl.push(lines[i++]);
      out.push({ type: "table", origin: "source", caption: "Table", ...tableFrom(tl, where) });
      flag(where, "table without a Table: caption line");
      continue;
    }
    if (/^- /.test(line) || /^\d+\. /.test(line)) {
      flushPara();
      const ordered = /^\d+\. /.test(line);
      const items = [];
      while (i < lines.length && (ordered ? /^\d+\. /.test(lines[i]) : /^- /.test(lines[i]) ) ) {
        let it = lines[i].replace(ordered ? /^\d+\.\s+/ : /^-\s+/, "");
        i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i])) it += " " + lines[i++].trim();
        items.push(inline(it, where));
      }
      out.push({ type: "list", origin: "source", ordered, items });
      continue;
    }
    if (/^\$\$/.test(line)) {
      flushPara();
      out.push({ type: "equation", origin: "source", label: "Equation", tex: line.replace(/^\$\$|\$\$$/g, "").trim(), alt: "See the surrounding text." });
      flag(where, "display equation outside a formula box");
      i++; continue;
    }
    para.push(line.trim());
    i++;
  }
  flushPara();
  return out;
}

/** Splits lines into prose runs and ::: blocks. */
function segments(lines) {
  const segs = [];
  let buf = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^:::\s*[a-z]/.test(lines[i])) {
      if (buf.length) segs.push({ kind: "prose", lines: buf }), (buf = []);
      const open = parseOpen(lines[i]);
      const body = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ":::") body.push(lines[i++]);
      segs.push({ kind: "block", open, body });
    } else buf.push(lines[i]);
  }
  if (buf.length) segs.push({ kind: "prose", lines: buf });
  return segs;
}

// ---------------------------------------------------------------- ::: blocks
const CALLOUT = { tip: "exam_tip", caution: "common_error", concept: "key_concept", remember: "remember", field: "field", reg: "regulation" };

function calloutBlock(open, body, where) {
  const inner = proseBlocks(body, where);
  const md = [], items = [], after = [];
  let seenList = false;
  for (const b of inner) {
    if (b.type === "list" && !seenList && !items.length) { items.push(...b.items); seenList = true; continue; }
    if (b.type === "text") (seenList ? after : md).push(b.md);
    else if (b.type === "list") { after.push(b.items.map((x) => `• ${x}`).join("\n")); flag(where, "callout with two lists: second list kept as lines"); }
    else { after.push(b.type === "table" ? `${b.caption}: ${b.rows.map((r) => r.join(" · ")).join("; ")}` : ""); flag(where, `callout contains a ${b.type}; flattened`); }
  }
  return {
    type: "callout", origin: "source", variant: CALLOUT[open.type], title: plain(open.title ?? ""),
    ...(md.length ? { md: md.join("\n\n") } : {}), ...(items.length ? { items } : {}), ...(after.length ? { md_after: after.join("\n\n") } : {}),
  };
}

function formulaBlock(open, body, where) {
  const tex = body.filter((l) => /^\$\$/.test(l)).map((l) => l.trim().replace(/^\$\$|\$\$$/g, "").trim());
  const vars = body.filter((l) => /^\|/.test(l)).map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
  const extra = body.filter((l) => l.trim() && !/^\$\$/.test(l) && !/^\|/.test(l));
  const st = open.status ?? "";
  const off = /^Not on the BGC equation sheet/i.test(st);
  const on = /^On the BGC equation sheet/i.test(st);
  const sheet = on ? "on" : off ? "off" : /BGC equation sheet/i.test(st) ? "partial" : "off";
  if (!on && !off) flag(where, `formula ${open.num}: status "${st.split("·")[0].trim()}" shown as "partial"`);
  const source = st.split("·").slice(1).map((s) => s.trim()).join(" · ") || undefined;
  return {
    type: "formula", origin: "source", label: `Formula ${open.num}`, title: plain(open.title ?? ""),
    sheet, status: inline(st.split("·")[0].trim(), where).replace(/\*\*|\*/g, ""), ...(source ? { source: inline(source, where) } : {}),
    tex, variables: vars.map((v) => ({ symbol: inline(v[0], where), meaning: inline(v[1] ?? "", where), unit: inline(v[2] ?? "", where) })),
    alt: `${plain(open.title ?? "Formula")}. Variables: ${vars.map((v) => `${plain(v[0])}, ${plain(v[1] ?? "")}${v[2] ? ` (${plain(v[2])})` : ""}`).join("; ")}.`,
    ...(extra.length ? { note: inline(extra.join(" "), where) } : {}),
  };
}

function exampleBlock(open, body, where) {
  // **Given.** … **Find.** …  then numbered steps "1. **Label.** text", optional tables/paras, "= answer"
  const lines = body;
  const head = [], steps = [], tail = [];
  let answer = null;
  let i = 0;
  while (i < lines.length && !/^\d+\.\s/.test(lines[i]) && !/^= /.test(lines[i])) head.push(lines[i++]);
  while (i < lines.length) {
    const l = lines[i];
    let m;
    if ((m = /^\d+\.\s+(.*)$/.exec(l))) {
      let text = m[1];
      i++;
      while (i < lines.length && /^\s{2,}\S/.test(lines[i])) text += " " + lines[i++].trim();
      const lm = /^\*\*([^*]+?)\.?\*\*\s*(?:\(([^)\\<$]*)\)\.?)?\s*(.*)$/.exec(text);
      if (lm) steps.push({ label: inline(lm[1].replace(/\.$/, "") + (lm[2] ? ` (${lm[2]})` : ""), where), md: inline(lm[3] || lm[1], where) });
      else steps.push({ label: `Step ${steps.length + 1}`, md: inline(text, where) });
      continue;
    }
    if (/^= /.test(l)) { answer = inline(l.replace(/^=\s*/, ""), where); i++; continue; }
    if (/^\|/.test(l)) {
      const tl = [];
      while (i < lines.length && /^\|/.test(lines[i])) tl.push(lines[i++]);
      const t = tableFrom(tl, where);
      steps.push({ label: steps.length ? "Table" : "Data", table: t });
      continue;
    }
    if (l.trim()) {
      if (/^\$\$/.test(l)) steps.push({ label: "·", tex: l.trim().replace(/^\$\$|\$\$$/g, "").trim() });
      else (steps.length ? steps.push({ label: "·", md: inline(l.trim(), where) }) : tail.push(l));
    }
    i++;
  }
  const headText = head.join(" ").trim();
  const gm = /\*\*Given\.\*\*\s*([\s\S]*?)(?:\*\*Find\.\*\*\s*([\s\S]*))?$/.exec(headText);
  let given = headText, find;
  if (gm) { given = gm[1].trim(); find = gm[2]?.trim(); }
  else flag(where, `example ${open.num}: no **Given.** marker`);
  if (!answer) flag(where, `example ${open.num}: no "=" answer line`);
  if (!steps.length) flag(where, `example ${open.num}: no numbered steps`);
  return {
    type: "worked_example", origin: "source", label: `Worked example ${open.num}`, title: plain(open.title ?? ""),
    reveal: true, given: inline(given, where), ...(find ? { find: inline(find, where) } : {}),
    steps: steps.length ? steps : [{ label: "Working", md: inline(tail.join(" "), where) }], ...(answer ? { answer } : {}),
  };
}

const figureKeys = new Map();
async function figureBlock(open, chDir, where) {
  const src = open.attrs.src;
  const file = join(SRC, chDir, src);
  let image;
  const files = src.split("|").map((f) => join(SRC, chDir, f.trim()));
  const missing = files.filter((f) => !existsSync(f));
  if (missing.length) flag(where, `figure ${open.num}: source file(s) missing: ${missing.join(", ")}`);
  else if (figures) {
    const raws = files.map((f) => readFileSync(f));
    const hash = createHash("sha256").update(Buffer.concat(raws)).digest("hex").slice(0, 10);
    const key = `cih-sps/fig-${open.num.replace(".", "-")}-${hash}.webp`;
    const outFile = join(ASSETS, key.split("/")[1]);
    const panels = await Promise.all(raws.map((raw, i) => (files[i].endsWith(".svg") ? sharp(raw, { density: 192 }) : sharp(raw))
      .flatten({ background: "#ffffff" }).resize({ width: files.length > 1 ? 900 : 1600, withoutEnlargement: true }).png().toBuffer()));
    let buf;
    if (panels.length === 1) buf = await sharp(panels[0]).webp({ quality: 86 }).toBuffer();
    else {
      // Multi-panel figure (a|b|c): panels side by side on white, top-aligned, 24 px gutter.
      const metas = await Promise.all(panels.map((p) => sharp(p).metadata()));
      const H = Math.max(...metas.map((m) => m.height));
      const W = metas.reduce((a, m) => a + m.width, 0) + 24 * (panels.length - 1);
      let x = 0;
      const comp = panels.map((p, i) => { const o = { input: p, left: x, top: 0 }; x += metas[i].width + 24; return o; });
      buf = await sharp({ create: { width: W, height: H, channels: 3, background: "#ffffff" } }).composite(comp).webp({ quality: 86 }).toBuffer();
      buf = await sharp(buf).resize({ width: 1800, withoutEnlargement: true }).webp({ quality: 86 }).toBuffer();
    }
    writeFileSync(outFile, buf);
    const meta = await sharp(buf).metadata();
    image = { key, width: meta.width, height: meta.height };
    figureKeys.set(key, src);
  }
  if (!open.attrs.alt) flag(where, `figure ${open.num}: no alt text`);
  return {
    type: "figure", origin: "source", label: `Figure ${open.num}`, caption: inline(open.title ?? "", where),
    description: inline(open.attrs.alt || open.title || "Figure", where), ...(open.attrs.credit ? { credit: inline(open.attrs.credit, where) } : {}),
    ...(image ? { image } : {}),
  };
}

function termsBlock(body, where) {
  const terms = body.filter((l) => l.includes("::")).map((l) => {
    const [t, ...d] = l.split("::");
    return { term: plain(t.trim()), definition: inline(d.join("::").trim(), where) };
  });
  return { type: "glossary", origin: "source", terms };
}

function trapsBlock(body, where) {
  const items = proseBlocks(body, where).filter((b) => b.type === "list").flatMap((b) => b.items);
  return {
    type: "traps", origin: "source", title: "Common exam traps",
    items: items.map((it) => {
      const m = /^\*\*(.+?)\*\*\s*(.*)$/.exec(it);
      if (!m) { flag(where, `trap without a bold lead: ${it.slice(0, 60)}`); return { trap: it, correction: "" }; }
      return { trap: m[1].replace(/\.$/, ""), correction: m[2] };
    }),
  };
}

async function convertSegments(segs, ctx, where) {
  const out = [];
  for (const s of segs) {
    if (s.kind === "prose") { out.push(...proseBlocks(s.lines, where)); continue; }
    const { open, body } = s;
    switch (open.type) {
      case "formula": out.push(formulaBlock(open, body, where)); ctx.formulas.push(open.num); (ctx.formulaHome ??= {})[open.num] = where; break;
      case "figure": out.push(await figureBlock(open, ctx.dir, where)); ctx.figures.push(open.num); break;
      case "example": ctx.examples.push({ num: open.num, title: open.title ?? "", raw: body.join("\n"), block: exampleBlock(open, body, where) }); break;
      case "terms": out.push(termsBlock(body, where)); break;
      case "remember":
        if (/^Summary$/i.test(open.title ?? "")) { out.push({ type: "summary", origin: "source", items: proseBlocks(body, where).flatMap((b) => b.type === "list" ? b.items : [b.md]) }); break; }
        out.push(calloutBlock(open, body, where)); break;
      case "caution":
        if (/Common exam traps/i.test(open.title ?? "")) { out.push(trapsBlock(body, where)); break; }
        out.push(calloutBlock(open, body, where)); break;
      default:
        if (CALLOUT[open.type]) out.push(calloutBlock(open, body, where));
        else { flag(where, `unknown block ::: ${open.type}`); out.push(...proseBlocks(body, where)); }
    }
  }
  return out;
}

// ---------------------------------------------------------------- chapter split
function splitChapter(md) {
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(md);
  const front = yaml.load(fm[1]);
  const lines = md.slice(fm[0].length).split("\n");
  const parts = [];
  let cur = { key: "preamble", heading: null, lines: [] };
  for (const l of lines) {
    const h = /^##\s+(.*)$/.exec(l);
    if (h) { parts.push(cur); cur = { key: h[1], heading: h[1], lines: [] }; continue; }
    if (/^#\s/.test(l)) continue; // "# Chapter N · title" (the module title comes from the front matter)
    cur.lines.push(l);
  }
  parts.push(cur);
  return { front, parts };
}

const words = (blocks) => JSON.stringify(blocks).replace(/\\\(.*?\\\)/g, " x ").split(/\s+/).length;

function relatedFrom(line) {
  // **Related chapters.** 2.10–2.12 Detection limits, … · 3.4–3.6 Gas laws …
  const body = line.replace(/^\*\*Related chapters\.\*\*\s*/, "").replace(/\.$/, "");
  return body.split(" · ").map((seg) => {
    const m = /^(\d+\.\d+)((?:[–-]\d+\.\d+)?)\s+(.*)$/.exec(seg.trim());
    return m ? { code: m[1], title: `${m[2] ? m[1] + m[2] + " " : ""}${plain(m[3])}`.trim() } : null;
  }).filter(Boolean);
}

/** Section references in prose ("Section 3.6", "Sections 5.7–5.9", "3.4 (gas laws)") → links. */
function sectionRefs(text) {
  const codes = new Set();
  for (const m of text.matchAll(/\b(\d{1,2})\.(\d{1,2})\b/g)) codes.add(`${m[1]}.${m[2]}`);
  return [...codes];
}

async function convertChapter(dir) {
  const file = readdirSync(join(SRC, dir)).find((f) => /^ch\d+-.*\.md$/.test(f));
  const md = readFileSync(join(SRC, dir, file), "utf8");
  const { front, parts } = splitChapter(md);
  const N = Number(front.chapter);
  const ctx = { dir, formulas: [], figures: [], examples: [] };
  const sections = parts.filter((p) => /^\d+\.\d+\s/.test(p.key ?? ""));
  const byKey = Object.fromEntries(parts.map((p) => [p.key.split(":")[0].trim(), p]));

  // Lesson sections
  const lessons = [];
  for (const p of sections) {
    const [, code, title] = /^(\d+\.\d+)\s+(.*)$/.exec(p.heading);
    const where = `${code}`;
    const blocks = await convertSegments(segments(p.lines), ctx, where);
    lessons.push({ code, title: plain(title), blocks, text: p.lines.join("\n") });
  }

  // Worked examples: placed after the section that first cites them ("Worked example 1.3"), else the last section.
  const examplesPart = byKey["Worked examples"];
  const exCtx = { dir, formulas: [], figures: [], examples: [] };
  if (examplesPart) {
    const rest = await convertSegments(segments(examplesPart.lines), exCtx, `${N} worked examples`);
    if (rest.some((b) => b.type !== "text" || b.md.trim())) flag(`${N} worked examples`, "content between examples kept with the first example");
  }
  // Placement (editorial; listed in the doc for the author): 1) the first section that cites the example;
  // 2) the section holding the first formula box the example uses; 3) the section sharing most title words.
  const placement = {};
  const stop = new Set(["using", "from", "with", "into", "what", "when", "which", "their", "there", "about", "after", "before", "this", "that"]);
  for (const ex of exCtx.examples) {
    const num = ex.num.replace(".", "\\.");
    const cite = new RegExp(`Worked examples? (?:[\\d.]+(?:,| and| or|–) )*${num}(?![\\d])`);
    let home = lessons.find((l) => cite.test(l.text)), how = "cited";
    if (!home) {
      const f = [...ex.raw.matchAll(/Formula (\d+\.\d+)/g)].map((m) => ctx.formulaHome?.[m[1]]).find(Boolean);
      if (f) { home = lessons.find((l) => l.code === f); how = "formula"; }
    }
    if (!home) {
      const kw = plain(ex.title).toLowerCase().match(/[a-z]{4,}/g)?.filter((w) => !stop.has(w)) ?? [];
      let best = null, score = 0;
      for (const l of lessons) {
        const t = (l.title + " " + l.text).toLowerCase();
        const sc = kw.reduce((a, w) => a + (t.includes(w) ? (l.title.toLowerCase().includes(w) ? 3 : 1) : 0), 0);
        if (sc > score) { score = sc; best = l; }
      }
      if (best) { home = best; how = "topic"; }
    }
    const sec = home ?? lessons[lessons.length - 1];
    if (!home) how = "last section";
    (sec.examples ??= []).push(ex.block);
    placement[ex.num] = { section: sec.code, how };
  }
  // Overview → module overview chapter N.0
  const overview = byKey["Overview"];
  const overviewBlocks = overview ? await convertSegments(segments(overview.lines), ctx, `${N}.0`) : [];

  // Applied case
  const casePart = parts.find((p) => /^Applied case:/.test(p.key));
  const caseTitle = casePart.heading.replace(/^Applied case:\s*/, "");
  const caseSegs = segments(casePart.lines);
  // Case blocks in source order; numbered questions become write-then-compare activities; the guide's
  // "Discussion" (where present) is kept aside as source material for the post-submit guidance.
  const caseBlocks = [];
  const questions = [];
  let discussion = [];
  for (const seg of caseSegs) {
    if (seg.kind === "block") {
      if (seg.open.type === "field" && !questions.length) caseBlocks.push({ ...calloutBlock(seg.open, seg.body, `${N}.90`), variant: "field" });
      else caseBlocks.push(...(await convertSegments([seg], ctx, `${N}.90`)));
      continue;
    }
    const L = seg.lines;
    const disc = L.findIndex((l) => /^\*\*Discussion\.\*\*/.test(l));
    const mine = disc >= 0 ? L.slice(0, disc) : L;
    if (disc >= 0) discussion = proseBlocks(L.slice(disc + 1), `${N}.90 discussion`);
    let buf = [];
    const flush = () => { if (buf.length) caseBlocks.push(...proseBlocks(buf, `${N}.90`)); buf = []; };
    for (const l of mine) {
      const q = /^\d+\.\s+(.*)$/.exec(l);
      if (q && (questions.length || /^1\.\s/.test(l))) {
        flush();
        const m = /^\*\*(.+?)\*\*\s*(.*)$/.exec(q[1]);
        questions.push(m ? { label: m[1].replace(/\.$/, ""), prompt: inline(m[2], `${N}.90`) } : { label: `Question ${questions.length + 1}`, prompt: inline(q[1], `${N}.90`) });
        caseBlocks.push({ type: "activity", code: `case-${N}-${questions.length}` });
      } else buf.push(l);
    }
    flush();
  }

  // Review
  const review = byKey["Review"];
  const reviewSegs = segments(review.lines);
  const relLine = review.lines.find((l) => /^\*\*Related chapters\.\*\*/.test(l));
  const reviewBlocks = (await convertSegments(reviewSegs.map((s) => s.kind === "prose" ? { ...s, lines: s.lines.filter((l) => l !== relLine) } : s), ctx, `${N}.90 review`))
    .filter((b) => !(b.type === "text" && !b.md.trim()));
  const related = relLine ? relatedFrom(relLine) : [];

  // References
  const refs = byKey["References"].lines.filter((l) => l.trim()).map((l) => plain(l));

  return { N, front, lessons, overviewBlocks, caseBlocks, caseTitle, questions, discussion, reviewBlocks, related, refs, placement, ctx, exCtx };
}

// ---------------------------------------------------------------- authoring overlays (items, case guidance)
function loadAuthoring(N) {
  const f = join(AUTH, `ch${String(N).padStart(2, "0")}.json`);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
}

function mcq(item, code, reviewSection) {
  const ids = ["a", "b", "c", "d"];
  return {
    code, kind: "single_choice", required: true, provenance: "original",
    spec: { prompt: item.stem, options: item.options.map((t, i) => ({ id: ids[i], text: t })) },
    answer_key: { correct: item.key.toLowerCase() },
    sample_response: { choice: item.key.toLowerCase() },
    feedback: {
      explanation: item.rationale,
      options: Object.fromEntries(ids.map((id, i) => [id, item.option_feedback?.[i] ?? ""]).filter(([, v]) => v)),
      ...(reviewSection ? { review_section: reviewSection } : {}),
    },
    tags: item.tags,
  };
}

// ---------------------------------------------------------------- build
function minutesSplit(N, units) {
  // Module hours shared by word count across lessons and the case/review chapter (overview is optional).
  const total = HOURS[N] * 60;
  const sum = units.reduce((a, u) => a + u.w, 0);
  const raw = units.map((u) => Math.max(5, Math.round((u.w / sum) * total)));
  const diff = total - raw.reduce((a, b) => a + b, 0);
  raw[raw.indexOf(Math.max(...raw))] += diff;
  return raw;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(ASSETS, { recursive: true });
  const dirs = readdirSync(SRC).filter((d) => /^ch\d\d$/.test(d)).sort();
  const structure = existsSync(join(ROOT, "imports/cih-sps/structure.json")) ? JSON.parse(readFileSync(join(ROOT, "imports/cih-sps/structure.json"), "utf8")) : { modules: {} };
  for (const dir of dirs) {
    const n = Number(dir.slice(2));
    if (only && !only.has(n)) continue;
    const c = await convertChapter(dir);
    const auth = loadAuthoring(c.N);
    const N = c.N;
    const where = (s) => `${N}.${s}`;

    // ---- lesson chapters
    const units = c.lessons.map((l) => ({ id: l.code, w: words(l.blocks) + words(l.examples ?? []) * 1.6 + 120 }));
    const caseW = words(c.reviewBlocks) + 900; // the case is written work
    const mins = minutesSplit(N, [...units, { id: `${N}.90`, w: caseW }]);
    const chapters = [];
    c.lessons.forEach((l, i) => {
      const kc = auth?.sections?.[l.code]?.items ?? [];
      const acts = kc.map((it, k) => mcq(it, `kc-${l.code.replace(".", "-")}-${k + 1}`, "lesson"));
      const blocks = [
        ...l.blocks,
        ...(l.examples?.length ? [{ type: "heading", text: l.examples.length > 1 ? "Worked examples" : "Worked example", level: 3 }, ...l.examples] : []),
        ...(acts.length ? [{ type: "heading", text: "Knowledge check", level: 3 }, ...acts.map((a) => ({ type: "activity", code: a.code }))] : []),
      ];
      chapters.push({
        id: l.code, est_minutes: mins[i], review_status: "draft",
        meta: {
          summary: `Guide section ${l.code}.`, source: { edition: EDITION, section: l.code },
          worked_examples: (l.examples ?? []).map((e) => e.label.replace("Worked example ", "")),
          knowledge_check: acts.length ? "authored" : "to write",
        },
        sections: [{ code: "lesson", sort_order: 1, title: l.title, est_minutes: Math.min(120, mins[i]), required: true, blocks, activities: acts.map(({ tags, ...a }) => a) }],
      });
    });

    // ---- module overview N.0 (optional)
    const prereqCodes = sectionRefs(c.front.prerequisites ?? "");
    chapters.push({
      id: `${N}.0`, est_minutes: 5, review_status: "draft",
      meta: { summary: c.front.lead.trim(), outcomes: c.front.objectives, source: { edition: EDITION, section: "chapter opener" }, module_opener: true },
      sections: [{
        code: "overview", sort_order: 1, title: "Module overview", est_minutes: 5, required: true,
        blocks: [
          { type: "text", origin: "source", md: inline(c.front.lead.trim()) },
          { type: "callout", origin: "editorial", variant: "editorial", title: "By the end of this module you can", items: c.front.objectives.map((o) => inline(o)) },
          { type: "text", origin: "source", md: `**Blueprint tasks.** ${inline(c.front.blueprint)} (editorial mapping) · **Designed study time.** ${HOURS[N]} hours` },
          ...(c.front.prerequisites ? [{ type: "text", origin: "source", md: `**Before you start.** ${inline(c.front.prerequisites)}` }] : []),
          ...(prereqCodes.length ? [{ type: "related", origin: "editorial", chapters: prereqCodes.map((code) => ({ code, title: "Prerequisite section" })) }] : []),
          ...c.overviewBlocks,
        ],
        activities: [],
      }],
    });

    // ---- applied case, review and references N.90
    const caseAuth = auth?.applied_case;
    const caseActs = c.questions.map((q, i) => ({
      code: `case-${N}-${i + 1}`, kind: "self_check", required: true, provenance: "source",
      spec: { prompt: `**${q.label}.** ${q.prompt}` }, answer_key: {},
      sample_response: { text: "Answer written by the learner." },
      feedback: {
        explanation: caseAuth?.guidance?.[i]?.length
          ? `**What a strong answer covers**\n${caseAuth.guidance[i].map((b) => `• ${b}`).join("\n")}`
          : "**What a strong answer covers** — guidance to be written and signed off by the author (docs/CIH-STUDY-COURSE.md §7).",
      },
    }));
    if (!caseAuth) flag(`${N}.90`, "applied-case guidance not yet written");
    chapters.push({
      id: `${N}.90`, est_minutes: mins[mins.length - 1], review_status: "draft",
      meta: { summary: `Applied case: ${c.caseTitle}. Review, common exam traps, key terms and chapter references.`, source: { edition: EDITION, section: "applied case, review, references" }, applied_case: c.caseTitle, discussion_in_guide: c.discussion.length > 0 },
      sections: [
        {
          code: "applied-case", sort_order: 1, title: `Applied case: ${plain(c.caseTitle)}`, est_minutes: Math.min(120, Math.round(mins[mins.length - 1] * 0.6)), required: true,
          blocks: [
            { type: "callout", origin: "editorial", variant: "editorial", title: "How this works", md: "Write your answer to each question, then submit it to see what a strong answer covers. Your answers are saved to your account. They are not marked; for the certificate, each answer needs more than 50 words." },
            ...c.caseBlocks,
          ],
          activities: caseActs,
        },
        {
          code: "review", sort_order: 2, title: "Review", est_minutes: Math.min(120, Math.round(mins[mins.length - 1] * 0.3)), required: true,
          blocks: [
            ...c.reviewBlocks,
            ...(c.related.length ? [{ type: "related", origin: "source", chapters: c.related }] : []),
          ],
          activities: [],
        },
        {
          code: "references", sort_order: 3, title: "References", est_minutes: 3, required: false,
          blocks: [{ type: "references", origin: "source", items: c.refs }],
          activities: [],
        },
      ],
    });

    // ---- chapter quiz N.99 (only once a pool of at least 20 items is authored; otherwise it stays "in preparation")
    const pool = auth?.quiz_pool ?? [];
    if (pool.length >= 20) {
      chapters.push({
        id: `${N}.99`, est_minutes: 15, review_status: "draft",
        meta: { summary: `Chapter quiz: 10 questions drawn from a pool of ${pool.length}; pass mark 70%. Unlimited retakes, new questions and order each attempt.`, source: { edition: EDITION, section: "chapter quiz (original items)" } },
        sections: [{
          code: "quiz", sort_order: 1, title: "Chapter quiz", est_minutes: 15, required: false,
          blocks: [{ type: "quiz" }],
          activities: [],
        }],
        quiz: {
          items_per_attempt: 10, pass_percent: 70,
          items: pool.map((it) => {
            const m = mcq(it, it.id);
            return {
              code: it.id, objective: it.tags?.objective, review_chapter: it.tags?.section,
              spec: m.spec, answer_key: m.answer_key, feedback: m.feedback, tags: it.tags,
            };
          }),
        },
      });
    } else if (pool.length) flag(`${N}.99`, `quiz pool has ${pool.length} items (< 20)`);

    const pageMap = existsSync(join(ROOT, "imports/cih-sps/pages.json")) ? JSON.parse(readFileSync(join(ROOT, "imports/cih-sps/pages.json"), "utf8")) : {};
    for (const ch of chapters) {
      const ref = ch.id.endsWith(".0") ? `${N} opener` : ch.id.endsWith(".90") ? `${N} case and review` : ch.id;
      for (const sec of ch.sections) for (const b of sec.blocks) if (b.origin === "source" && !b.pages) b.ref = ref;
      if (pageMap[ch.id]) ch.meta.source.pages = pageMap[ch.id];
      writeFileSync(join(OUT, `${ch.id}.json`), JSON.stringify(ch, null, 1));
    }

    structure.modules[N] = {
      title: c.front.title, short_title: c.front.short_title, bgc_subject_area: c.front.bgc_subject_area, blueprint: c.front.blueprint,
      lead: c.front.lead.trim(), objectives: c.front.objectives, prerequisites: c.front.prerequisites ?? null, prerequisite_codes: prereqCodes,
      hours: HOURS[N], applied_case: c.caseTitle, case_questions: c.questions.length,
      sections: c.lessons.map((l, i) => ({ code: l.code, title: l.title, minutes: mins[i], examples: (l.examples ?? []).map((e) => e.label.replace("Worked example ", "")) })),
      case_minutes: mins[mins.length - 1], examples: c.exCtx.examples.length, formulas: c.ctx.formulas.length + c.exCtx.formulas.length, figures: c.ctx.figures.length,
      example_placement: c.placement,
    };
    console.log(`ch${N}: ${c.lessons.length} sections · ${c.exCtx.examples.length} examples · ${c.ctx.formulas.length} formulas · ${c.ctx.figures.length} figures · case Qs ${c.questions.length} · KC ${auth ? "yes" : "no"}`);
  }
  structure.flags = [...(structure.flags ?? []).filter((f) => !only || !only.has(Number(String(f.where).split(/[. ]/)[0]))), ...flags];
  writeFileSync(join(ROOT, "imports/cih-sps/structure.json"), JSON.stringify(structure, null, 1));
  console.log(`${flags.length} conversion flags (see imports/cih-sps/structure.json)`);
  for (const f of flags) console.log(`  ${f.where}: ${f.msg}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
