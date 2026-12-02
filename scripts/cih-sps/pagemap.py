#!/usr/bin/env python3
"""PDF page ranges for every CIH course chapter (guide sections N.M, module overview N.0, case/review N.90).

  python3 pagemap.py <guide.pdf> imports/cih-sps/structure.json > imports/cih-sps/pages.json
Needs pypdf. Headings are matched on the section number and the first words of the title; WeasyPrint's
kerning sometimes splits "7.1" into "7 .1", which is normalised first.
"""
import json, re, sys
from pypdf import PdfReader

pdf, structure = sys.argv[1], json.load(open(sys.argv[2]))
pages = [(p.extract_text() or "") for p in PdfReader(pdf).pages]
norm = lambda x: re.sub(r"[^a-z0-9]", "", x.lower())
fix = lambda line: re.sub(r"(\d) \.(\d)", r"\1.\2", line.strip())

def find(pred, start, end=None):
    for i in range(start, end or len(pages)):
        for line in pages[i].split("\n")[:80]:
            if pred(fix(line)):
                return i + 1
    return None

out, prev = {}, 15
mods = sorted(structure["modules"].items(), key=lambda kv: int(kv[0]))
starts = {}
for n, m in mods:
    for s in m["sections"]:
        code, title = s["code"], s["title"]
        key = norm(title)[:24]
        hit = find(lambda l: re.match(rf"^{re.escape(code)}\s*\S", l) and norm(l[len(code):]).startswith(key), prev)
        if not hit:
            print(f"not found: {code} {title}", file=sys.stderr)
            continue
        starts[code] = hit
        prev = hit - 1  # the next section may start on the same page
    first = starts[m["sections"][0]["code"]]
    last = starts[m["sections"][-1]["code"]]
    case = find(lambda l: l.startswith("Applied case:"), last - 1)
    worked = find(lambda l: l == "Worked examples", last - 1, case)
    m["_first"], m["_last"], m["_case"], m["_worked"] = first, last, case, worked

for idx, (n, m) in enumerate(mods):
    # opener: the chapter opener page(s) sit just before the first section; go back to the page that names the chapter
    opener = m["_first"]
    for back in range(1, 6):
        t = pages[m["_first"] - 1 - back]
        if re.search(rf"(^|\n)\s*(Chapter\s*{n}\b|{n}\s*\n)", t) or "By the end of this chapter" in t or "Learning objectives" in t:
            opener = m["_first"] - back
    out[f"{n}.0"] = [opener, m["_first"]]
    secs = m["sections"]
    for j, s in enumerate(secs):
        a = starts[s["code"]]
        b = starts[secs[j + 1]["code"]] if j + 1 < len(secs) else (m["_worked"] or m["_case"]) - 1
        out[s["code"]] = [a, max(a, b)]
    out[f"{n}.90"] = [m["_case"], None]
    out[f"_{n}_worked"] = m["_worked"]

# close N.90 at the page before the next chapter's opener (or before the back matter)
back_matter = find(lambda l: l in ("Glossary", "Formula and unit reference", "Bibliography"), mods[-1][1]["_case"]) or len(pages)
for idx, (n, m) in enumerate(mods):
    nxt = out[f"{mods[idx + 1][0]}.0"][0] if idx + 1 < len(mods) else back_matter
    out[f"{n}.90"][1] = nxt - 1
    out[f"{n}.99"] = None
print(json.dumps(out, indent=1))
