"""Sleeping capacity ("sleeps") and floorplan code from a listing page. From /workspace/sleeps-analysis/sleeps_extract.py.
Order of trust: JSON-LD additionalProperty > labeled spec row. Never guesses: no label, no value.
extract(html) -> {'value', 'min', 'max', 'method', 'quote'} or None. A range "4-6" keeps min=4, max=6 and value=max ("up to")."""
import re, html as H, collections as C
NAMES = r'(?:sleeps|sleeping\s*capacity|sleep\s*capacity|max(?:imum)?\s*sleep(?:ing)?\s*(?:count|capacity|#)?|sleeps\s*\(up\s*to\))'
def _num(v):
    try: n = int(float(str(v).strip()))
    except Exception: return None
    return n if 1 <= n <= 14 else None
def from_jsonld(h):
    for m in re.finditer(r'"name"\s*:\s*"(' + NAMES[3:-1] + r')"\s*,\s*("value"\s*:\s*"?(?:up\s*to\s*)?([\d.]+)"?|"minValue"\s*:\s*"?(\d+)"?(?:\s*,\s*"maxValue"\s*:\s*"?(\d+)"?)?)', h, re.I):
        v, mn, mx = m.group(3), m.group(4), m.group(5)
        if v and _num(v): return dict(value=_num(v), min=None, max=None, method='jsonld', quote=m.group(0)[:160])
        if mn:
            lo, hi = _num(mn), (_num(mx) if mx else None)
            if lo: return dict(value=hi or lo, min=lo if hi else None, max=hi, method='jsonld_range', quote=m.group(0)[:160])
    return None
def text_of(h):
    h = re.sub(r'(?is)<script.*?</script>|<style.*?</style>|<nav.*?</nav>|<select.*?</select>|<footer.*?</footer>', ' ', h)
    h = re.sub(r'(?is)<(ul|div|section|aside)[^>]*(facet|filter|refine|shop-by|menu|similar|related|recently|carousel)[^>]*>.*?</\1>', ' ', h)
    t = H.unescape(re.sub(r'<[^>]+>', ' | ', h))
    return re.sub(r'\s+', ' ', t)
LABELED = re.compile(r'(?<![a-z])' + NAMES + r'\s*(?:\|\s*)*[:#]?\s*(?:\|\s*)*(?:up\s*to\s*)?(\d{1,2})(?:\s*(?:-|–|to)\s*(\d{1,2}))?\s*(\+)?(?!\s*(?:\+|ft|in\b|lbs|gal|%|\d))', re.I)
BAD_CTX = re.compile(r'shop\s*by\s*sleeps|sleeps\s*\|?\s*any|filter|how many can this sleep|sort\s*by', re.I)
def from_text(t):
    hits = []
    for m in LABELED.finditer(t):
        pre = t[max(0, m.start() - 60):m.start()]
        if BAD_CTX.search(pre + m.group(0)): continue
        lo, hi = _num(m.group(1)), (_num(m.group(2)) if m.group(2) else None)
        if hi is not None and lo is not None and hi < lo: lo, hi = hi, lo
        if lo: hits.append((hi or lo, lo if hi else None, hi, re.sub(r'\s*\|\s*', ' ', m.group(0)).strip()[:100]))
    if not hits: return None
    vals = {x[0] for x in hits}
    if len(vals) > 1:   # conflicting labeled values on one page (e.g. a similar-units block): most frequent, marked
        (v, n), = C.Counter(x[0] for x in hits).most_common(1)
        if len(vals) > 2 or n < 0.6 * len(hits): return None   # a listing/search page or carousel, not one unit's spec
        x = next(y for y in hits if y[0] == v)
        return dict(value=v, min=x[1], max=x[2], method='text_conflict', quote=x[3], allValues=sorted(vals))
    x = hits[0]
    return dict(value=x[0], min=x[1], max=x[2], method='text_label', quote=x[3])
def extract(h):
    if not h: return None
    return from_jsonld(h) or from_text(text_of(h))

FP = re.compile(r'\b(\d{2,4}[A-Z]{1,6}\d?[A-Z]{0,3}|[A-Z]{1,3}\d{2,4}[A-Z]{0,4})\b')
def floorplan_code(model, title=None):
    """Manufacturer floorplan code from the model/title text ('Jay Flight SLX 175BH' -> '175BH'); None when not evident."""
    for s in (model, title):
        t = (s or '').upper()
        c = [x for x in FP.findall(t) if not re.fullmatch(r'(19|20)\d\d', x) and not re.fullmatch(r'\d+', x)]
        if c: return c[-1]
    return None
def fp_norm(s): return re.sub(r'[^A-Z0-9]', '', (s or '').upper())
