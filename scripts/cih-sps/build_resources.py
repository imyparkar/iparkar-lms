"""Course-wide reference resources for the CIH study course -> imports/cih-sps/resources.json (git-ignored).

  CIH_GUIDE_PDF="…/iParkar-CIH-Exam-Study-Guide-Edition-1.pdf" python3 scripts/cih-sps/build_resources.py

The chapter source has no back matter, so (brief §4.1) the back matter comes from the Edition 1 PDF:

* glossary      — Glossary, PDF pp. 601–614: term, definition, chapters ("ch 8" → "(Ch 8)").
* bibliography  — Bibliography, PDF pp. 628–638, one entry per source, with the chapters citing it.
* formulas-1…17 — Formula and unit reference, PDF pp. 615–627, split by module (module = guide chapter):
                  the BGC equation-sheet conversions, then every formula box of that chapter in order,
                  taken from the converted chapters (so equations render as accessible maths with their
                  equation-sheet status and variable table, exactly as in the lessons).

Run after scripts/cih-sps/convert.mjs (the formula reference reads imports/cih-sps/chapters). Needs pdfplumber.
"""
import glob, json, os, re

import pdfplumber

ROOT = os.environ.get('LMS_ROOT', '.')
PDF_PATH = os.environ.get('CIH_GUIDE_PDF', 'guide.pdf')
MAN = json.load(open(f'{ROOT}/content/cih-sps/manifest.json'))
CH = f'{ROOT}/imports/cih-sps/chapters'
OUT = f'{ROOT}/imports/cih-sps/resources.json'

GLOSSARY = (601, 614)
FORMULAS = (615, 627)
BIBLIOGRAPHY = (628, 638)
HEADER_TOP = 55   # running header sits above this
FOOTER_TOP = 790  # "© 2026 iParkar Learning · iparkar.com" sits below this

SUB = str.maketrans('0123456789aehijklmnoprstuvx+-=()', '₀₁₂₃₄₅₆₇₈₉ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ₊₋₌₍₎')


def subs(s):
    """The PDF text carries literal <sub>…</sub>; use Unicode where every character has a form, else TeX."""
    def one(m):
        x = m.group(1)
        if all(c in '0123456789aehijklmnoprstuvx+-=()' for c in x):
            return x.translate(SUB)
        return '\\(_{\\text{' + x.replace('%', '\\%') + '}}\\)'
    s = re.sub(r'<\s*/\s*sub\s*>', '</sub>', re.sub(r'<\s*sub\s*>', '<sub>', s))  # tags broken across lines
    return re.sub(r'<sub>([^<]*)</sub>', one, s)


def clean(s):
    return subs(re.sub(r'\s+', ' ', s)).strip()


def body_lines(pdf, p0, p1):
    """Text lines of the body (no running header/footer), with page and x position, in reading order."""
    out = []
    for pn in range(p0, p1 + 1):
        page = pdf.pages[pn - 1]
        for l in page.extract_text_lines(return_chars=True):
            if l['top'] < HEADER_TOP or l['top'] > FOOTER_TOP:
                continue
            out.append({'page': pn, 'x0': l['x0'], 'top': l['top'], 'text': l['text'], 'chars': l['chars']})
    return out


def chapters_tag(s):
    """'… ch 1, 12' → ('…', '1, 12')."""
    m = re.search(r'\s*\bch (\d+(?:, ?\d+)*)\s*$', s)
    return (s[:m.start()].rstrip(), m.group(1).replace(' ', '').replace(',', ', ')) if m else (s, '')


def glossary(pdf):
    lines = body_lines(pdf, *GLOSSARY)
    # Skip the page title and its intro line.
    lines = [l for l in lines if not (l['page'] == GLOSSARY[0] and l['top'] < 130)]
    entries, cur, prev = [], None, None
    for l in lines:
        bold = [c for c in l['chars'] if 'Bold' in c['fontname'] and c['x0'] < 188]
        starts = l['x0'] < 70 and bold and (prev is None or l['page'] != prev['page'] or l['top'] - prev['top'] > 20)
        if starts:
            cur = {'term': [], 'def': []}
            entries.append(cur)
        # Split the line into the term column (bold, left) and the definition (the rest), keeping word spaces.
        term = ''.join(c['text'] for c in l['chars'] if 'Bold' in c['fontname'] and c['x0'] < 188)
        # The line text keeps word spaces; the term is its first len(term) non-space characters.
        text, k, need = l['text'], 0, len(term.replace(' ', ''))
        while need and k < len(text):
            if not text[k].isspace():
                need -= 1
            k += 1
        tw, dw = text[:k].strip(), text[k:].strip()
        if term:
            cur['term'].append(tw)
        if dw:
            cur['def'].append(dw)
        prev = l
    terms = []
    for e in entries:
        term = clean(' '.join(e['term']))
        definition, chap = chapters_tag(clean(' '.join(e['def'])))
        terms.append({'term': term, 'definition': definition + (f' *(Ch {chap})*' if chap else '')})
    return terms


def bibliography(pdf):
    lines = body_lines(pdf, *BIBLIOGRAPHY)
    lines = [l for l in lines if not (l['page'] == BIBLIOGRAPHY[0] and l['top'] < 130)]
    entries = []
    for l in lines:
        if l['x0'] < 70 or not entries:
            entries.append([])
        entries[-1].append(l['text'].strip())
    out = []
    for e in entries:
        s = ''
        for t in e:
            # A URL or hyphenated word broken across lines joins without a space.
            s = s + t if s.endswith('-') and re.search(r'(https?://|www\.|\.\w+/)\S*-$', s) else (s + ' ' + t if s else t)
        text, chap = chapters_tag(clean(s))
        out.append(text + (f' *(Ch {chap})*' if chap else ''))
    return out


def conversions(pdf):
    """The 'Conversions on the BGC equation sheet' table at the start of the reference."""
    page = pdf.pages[FORMULAS[0] - 1]
    rows, on = [], False
    for l in page.extract_text_lines():
        t = l['text'].strip()
        if t == 'Quantity Conversion':
            on = True
            continue
        if on:
            if t.startswith('Repeated from Table'):
                note = t
                break
            m = re.match(r'^(Temperature|Volume|Length|Mass|Pressure \(air density note\)|Pressure|Energy|Molar volume|Gas constant) (.*)$', t)
            if m:
                rows.append([m.group(1), clean(m.group(2))])
    return rows, note


def chapter_order(f):
    return [int(x) for x in os.path.basename(f)[:-5].split('.')]


def formula_sheets(conv_rows, conv_note):
    by_module = {}
    for f in sorted(glob.glob(f'{CH}/*.json'), key=chapter_order):
        p = json.load(open(f))
        n = int(p['id'].split('.')[0])
        for s in p['sections']:
            for b in s['blocks']:
                if b['type'] == 'formula':
                    by_module.setdefault(n, []).append((p['id'], b))
    res = []
    titles = {d['domain']: d['title'] for d in MAN['domains']}
    for n in sorted(titles):
        items = by_module.get(n, [])
        blocks = [
            {'type': 'text', 'origin': 'editorial',
             'md': f'Every formula box in Chapter {n}, in order, each with its BGC equation-sheet status (checked against the sheet dated 1 August 2024) and its variables. '
                   'The conversions BGC supplies on the equation sheet come first. This is the Chapter {n} part of the guide\'s *Formula and unit reference*.'.replace('{n}', str(n))},
            {'type': 'heading', 'text': 'Conversions on the BGC equation sheet', 'level': 2},
            {'type': 'table', 'origin': 'source', 'caption': 'Conversions on the BGC equation sheet', 'columns': ['Quantity', 'Conversion'],
             'rows': conv_rows, 'note': conv_note, 'pages': [FORMULAS[0], FORMULAS[0]]},
            {'type': 'heading', 'text': f'Chapter {n} · {titles[n]}', 'level': 2},
        ]
        if not items:
            blocks.append({'type': 'text', 'origin': 'editorial', 'md': 'This chapter has no formula boxes.'})
        seen = []
        for cid, b in items:
            blocks.append({k: v for k, v in b.items()})
            if cid not in seen:
                seen.append(cid)
        if seen:
            blocks.append({'type': 'related', 'origin': 'editorial',
                           'chapters': [{'code': c, 'title': next((x['title'] for x in MAN['chapters'] if x['id'] == c), c)} for c in seen]})
        res.append({'code': f'formulas-{n}', 'kind': 'formula_sheet', 'domain': n,
                    'title': f'Chapter {n} formula and unit reference', 'pages': list(FORMULAS),
                    'blocks': [{k: v for k, v in b.items() if v is not None} for b in blocks], 'review_status': 'draft', '_count': len(items)})
    return res


if __name__ == '__main__':
    pdf = pdfplumber.open(PDF_PATH)
    terms = glossary(pdf)
    by = {}
    for t in terms:
        L = t['term'][:1].upper()
        by.setdefault(L if L.isalpha() else '#', []).append(t)
    g_blocks = [{'type': 'text', 'origin': 'editorial',
                 'md': f'The guide\'s glossary: {len(terms)} terms, with the chapters that define or use them. Definitions are as given in the chapter. '
                       'Use Search, or your browser\'s find (Ctrl/Cmd + F), to jump to a term.'}]
    for L in sorted(by):
        g_blocks.append({'type': 'heading', 'text': L, 'level': 2})
        g_blocks.append({'type': 'glossary', 'origin': 'source', 'pages': list(GLOSSARY), 'terms': by[L]})
    bib = bibliography(pdf)
    b_blocks = [{'type': 'text', 'origin': 'editorial',
                 'md': f'Every source cited in the guide ({len(bib)} entries), merged from the chapter reference lists, with the chapters that cite each one. '
                       'Pinpoint page, section and method references stay in each chapter\'s References. Cited works remain the property of their publishers.'},
                {'type': 'references', 'origin': 'source', 'pages': list(BIBLIOGRAPHY), 'items': bib}]
    rows, note = conversions(pdf)
    rs = [
        {'code': 'glossary', 'kind': 'glossary', 'domain': None, 'title': 'Glossary', 'pages': list(GLOSSARY), 'blocks': g_blocks, 'review_status': 'draft', '_count': len(terms)},
        {'code': 'bibliography', 'kind': 'bibliography', 'domain': None, 'title': 'Bibliography', 'pages': list(BIBLIOGRAPHY), 'blocks': b_blocks, 'review_status': 'draft', '_count': len(bib)},
    ] + formula_sheets(rows, note)
    summary = {r['code']: r.pop('_count') for r in rs}
    json.dump({'resources': rs}, open(OUT, 'w'), ensure_ascii=False, indent=1)
    print(summary, 'conversions', len(rows))
