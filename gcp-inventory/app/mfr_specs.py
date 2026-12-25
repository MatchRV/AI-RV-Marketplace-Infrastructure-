"""mfr-specs (Cloud Run job): manufacturers' published "sleeps up to" per model year + series + floorplan, with the source URL.
Jayco, Keystone, Grand Design, Winnebago, Thor Motor Coach. Forest River and Coachmen are SKIPPED on purpose: their
robots.txt blocks Google agents and opts out of AI use. Every URL is checked against robots.txt (our UA and *),
one request at a time per host with HOST_DELAY seconds between requests; a 403/429/bot wall stops that maker.
Appends rows to inventory.mfr_specs (latest fetch per sourceUrl wins downstream). Env: MAKERS, HOST_DELAY, LIMIT_PER_MAKER."""
import re, os, json, time, html as H, gzip, io, sys, logging, threading, collections as C
from urllib import robotparser
from urllib.parse import urljoin
from concurrent.futures import ThreadPoolExecutor
import requests
try:
    from google.cloud import bigquery
except ImportError: bigquery = None
from common import T, now, iso
from classify import UA, BOT
import sleeps as SL
logging.basicConfig(level=logging.INFO, format='%(asctime)s %(message)s')
DELAY = float(os.environ.get('HOST_DELAY', '1.5')); LIMIT = int(os.environ.get('LIMIT_PER_MAKER', '0') or 0)
MAKERS = [m.strip() for m in os.environ.get('MAKERS', 'jayco,keystone,granddesign,winnebago,thor').split(',') if m.strip()]
RUN = os.environ.get('RUN_ID') or 'mfr-' + now().strftime('%Y%m%dT%H%M%SZ')
SKIPPED = {'forestriver': 'robots.txt blocks Google agents / ai-train=no', 'coachmen': 'robots.txt blocks Google agents / ai-train=no'}

class Host:
    def __init__(self, base):
        self.base = base; self.s = requests.Session(); self.s.headers.update({'User-Agent': UA, 'Accept-Encoding': 'gzip, deflate'})
        self.last = 0; self.stopped = None; self.n = 0
        self.rp = robotparser.RobotFileParser()
        r = self.s.get(base + '/robots.txt', timeout=30)
        if r.status_code == 200: self.rp.parse(r.text.splitlines())
        elif r.status_code in (401, 403): self.rp.parse(['User-agent: *', 'Disallow: /'])
        else: self.rp.parse([])
        if re.search(r'(?im)^\s*user-agent:\s*(googleother|google-extended)\s*$', r.text or '') or re.search(r'(?i)ai-train\s*=\s*no', r.text or ''):
            self.stopped = 'robots.txt blocks Google agents / AI use'
    def ok(self, url): return self.rp.can_fetch(UA, url) and self.rp.can_fetch('*', url)
    def get(self, url):
        if self.stopped: return None
        if not self.ok(url): return None
        w = self.last + DELAY - time.time()
        if w > 0: time.sleep(w)
        self.last = time.time(); self.n += 1
        try: r = self.s.get(url, timeout=(15, 40))
        except Exception as ex: logging.warning('fetch error %s %s', url, ex); return None
        if r.status_code in (403, 429) or (r.status_code == 200 and BOT.search(r.text[:20000])):
            self.stopped = f'HTTP {r.status_code}/bot wall at {url}'; logging.warning('STOP %s', self.stopped); return None
        if r.status_code != 200: return None
        c = r.content
        if url.endswith('.gz'): c = gzip.decompress(c)
        return c.decode('utf-8', 'replace')
def locs(x): return [H.unescape(u).strip() for u in re.findall(r'<loc>\s*([^<]+?)\s*</loc>', x or '')]
def sitemap_urls(hst, root):
    out, todo, seen = [], [root], set()
    while todo:
        u = todo.pop(0)
        if u in seen or len(seen) > 60: continue
        seen.add(u); x = hst.get(u)
        if not x: continue
        if '<sitemapindex' in x: todo += locs(x)
        else: out += locs(x)
    return out
def text(h): return re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' | ', re.sub(r'(?is)<script.*?</script>|<style.*?</style>', ' ', h))))
def rng(raw):
    n = [int(x) for x in re.findall(r'\d+', raw or '') if 1 <= int(x) <= 14]
    return (min(n), max(n)) if n else (None, None)
def rec(maker, year, series, fp, raw, url, basis, rvtype=None, quote=None):
    lo, hi = rng(raw)
    if not hi: return None
    return {'maker': maker, 'year': year, 'series': series, 'floorplan': fp.upper(), 'fpNorm': SL.fp_norm(fp), 'rvType': rvtype,
            'sleepsRaw': str(raw)[:60], 'sleepsMin': lo if lo != hi else None, 'sleepsMax': hi, 'yearBasis': basis,
            'quote': (quote or str(raw))[:200], 'sourceUrl': url}

def jayco(hst):
    urls = [u for u in sitemap_urls(hst, 'https://www.jayco.com/sitemap.xml') if re.search(r'/rvs/[^/]+/\d{4}-[^/]+/[^/]+/$', u) and '/floorplans/' not in u]
    for u in urls[:LIMIT or None]:
        h = hst.get(u)
        if hst.stopped: break
        if not h: continue
        rows = dict((H.unescape(re.sub('<[^>]+>', '', a)).strip(), H.unescape(re.sub('<[^>]+>', '', b)).strip()) for a, b in re.findall(r'<tr><td>(.*?)</td><td[^>]*>(.*?)</td></tr>', h, re.S))
        s = rows.get('Sleeps') or rows.get('Sleeping Capacity'); m = re.search(r'/rvs/([^/]+)/(\d{4})-([^/]+)/([^/]+)/', u)
        if s and m: yield rec('jayco', int(m[2]), m[3], m[4], s, u, 'url', m[1], f'Sleeps: {s}')
def keystone(hst):
    urls = sitemap_urls(hst, 'https://www.keystonerv.com/sitemap.xml')
    urls = [u for u in urls if re.search(r'^https://www\.keystonerv\.com/product/[^/]+/[^/]+/floorplans/[^/]+$', u)]   # not the /ignite/sales/ copies
    for u in urls[:LIMIT or None]:
        h = hst.get(u)
        if hst.stopped: break
        if not h: continue
        m = re.search(r'/product/([^/]+)/([^/]+)/floorplans/([^/]+)$', u); fp = m[3]
        t = text(h); s = re.search(r'Sleeping Capacity\s*(?:\|\s*)+([\d\s\-–to]+?)\s*\|', t)
        ys = C.Counter(re.findall(r'_' + re.escape(fp) + r'_(20\d\d)\b', h, re.I))
        if s and ys: yield rec('keystone', int(ys.most_common(1)[0][0]), m[1], fp, s.group(1), u, 'floorplan_image_name', m[2], f'Sleeping Capacity {s.group(1).strip()}')
def granddesign(hst):
    G = 'https://www.granddesignrv.com'; TY = '(?:travel-trailers|fifth-wheels|toy-haulers|motorized|destination)'
    sm = sitemap_urls(hst, G + '/sitemap.xml')
    urls = {u for u in sm if re.search('^' + re.escape(G) + '/' + TY + r'/[^/]+/[^/]+$', u)}
    series = {u for u in sm if re.search('^' + re.escape(G) + '/' + TY + r'/[a-z0-9-]+$', u)}
    for t in ('travel-trailers', 'fifth-wheels', 'toy-haulers', 'motorized', 'destination'):   # type pages link every current series
        series |= {G + x for x in re.findall(r'href="(/' + t + r'/[a-z0-9-]+)"', hst.get(f'{G}/{t}') or '')}
    for sp in sorted(series):   # series pages link every floorplan
        if re.search(r'test|dealer-stock', sp, re.I): continue
        urls |= {G + x for x in re.findall(r'href="(/' + TY + r'/[a-z0-9-]+/[a-z0-9-]+)"', hst.get(sp) or '')}
    urls = sorted(urls)
    for u in urls[:LIMIT or None]:
        h = hst.get(u)
        if hst.stopped: break
        if not h: continue
        meta = dict(re.findall(r'<meta name="cludo:([A-Za-z_]+)" content="([^"]*)"', h))
        s = meta.get('field_sleep_capacity'); y = meta.get('ModelYear'); fp = meta.get('TrueName') or u.rsplit('/', 1)[-1]
        if s and s != 'N/A' and y and y.isdigit(): yield rec('granddesign', int(y), u.split('/')[4], fp, s, u, 'meta ModelYear', u.split('/')[3], f'sleep_capacity={s}')
def thor(hst):
    urls = [u for u in sitemap_urls(hst, 'https://www.thormotorcoach.com/sitemap.xml') if re.search(r'^https://www\.thormotorcoach\.com/[^/]+/floor-plans/[^/]+$', u)]
    for u in urls[:LIMIT or None]:
        h = hst.get(u)
        if hst.stopped: break
        if not h: continue
        y = fp = None
        m = re.search(r'<script[^>]*id="__NUXT_DATA__"[^>]*>(.*?)</script>', h, re.S)
        if m:
            try:
                d = json.loads(m.group(1)); de = lambda i: d[i] if isinstance(i, int) else i
                for x in d:
                    if isinstance(x, dict) and 'model_year' in x and de(x.get('component')) == 'FloorplanData':
                        y, fp = de(x['model_year']), de(x.get('reference_id')); break
            except Exception: pass
        s = re.search(r'Sleeping Capacity\s*(?:\|\s*)+([\d\s\-–to]+?)\s*\|', text(h))
        if s and isinstance(y, int) and fp: yield rec('thor', y, u.split('/')[3], str(fp), s.group(1), u, 'page data model_year', None, f'Sleeping Capacity {s.group(1).strip()}')
WORDS = {'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10}
def winnebago(hst):
    sm = hst.get('https://www.winnebago.com/sitemap') or ''
    urls = sorted({urljoin('https://www.winnebago.com', u) for u in re.findall(r'href="(/models/[a-z0-9-]+/[a-z0-9-]+)"', sm) if '/getting-started' not in u and '/product/' not in u})
    for u in urls[:LIMIT or None]:
        h = hst.get(u)
        if hst.stopped: break
        if not h: continue
        fp = u.rsplit('/', 1)[-1]
        if not re.search(r'\d', fp): continue
        t = text(h)
        spec = [int(x) for x in re.findall(r'Sleeps\s*\|\s*\|\s*\|\s*\|\s*(\d{1,2})\s*\|', t)]          # floorplan spec table cells
        desc = re.search(r'(?i)sleeps up to (\w+)', h); dv = WORDS.get(desc.group(1).lower()) if desc else None
        if desc and desc.group(1).isdigit(): dv = int(desc.group(1))
        ys = C.Counter(re.findall(r'/Products/(20\d\d)/[^"\']*' + re.escape(fp.upper()), h, re.I))
        if not ys: continue
        v = C.Counter(spec).most_common(1)[0][0] if spec else dv
        if v is None or (dv is not None and spec and dv != v): continue      # page disagrees with itself: skip
        yield rec('winnebago', int(ys.most_common(1)[0][0]), u.split('/')[4], fp, str(v), u, 'product image path year', None,
                  f'Sleeps {v} (spec table)' + (f'; "sleeps up to {desc.group(1)}"' if desc else ''))
CRAWL = {'jayco': ('https://www.jayco.com', jayco), 'keystone': ('https://www.keystonerv.com', keystone), 'granddesign': ('https://www.granddesignrv.com', granddesign),
         'winnebago': ('https://www.winnebago.com', winnebago), 'thor': ('https://www.thormotorcoach.com', thor)}
bq = bigquery.Client() if os.environ.get('DRY') != '1' else None; lock = threading.Lock(); stats = {}
def write(rows):
    if not rows: return
    if os.environ.get('DRY') == '1':
        for r in rows: print(json.dumps(r))
        return
    errs = bq.insert_rows_json(T('mfr_specs'), rows)
    if errs: raise RuntimeError(errs[:3])
def run(maker):
    base, fn = CRAWL[maker]; hst = Host(base); buf = []; n = 0
    if hst.stopped: stats[maker] = {'skipped': hst.stopped}; return
    for r in fn(hst):
        if not r: continue
        r.update(runId=RUN, fetchedAt=iso(now())); buf.append(r); n += 1
        if len(buf) >= 100:
            write(buf); buf = []; logging.info('%s %d rows (%d fetches)', maker, n, hst.n)
    write(buf)
    stats[maker] = {'rows': n, 'fetches': hst.n, 'stopped': hst.stopped}
    logging.info('DONE %s %s', maker, stats[maker])
started = now()
with ThreadPoolExecutor(len(MAKERS)) as ex: list(ex.map(run, MAKERS))
stats['skippedMakers'] = SKIPPED
if os.environ.get('DRY') != '1': bq.insert_rows_json(T('runs'), [{'runId': RUN, 'kind': 'mfr-specs', 'startedAt': iso(started), 'finishedAt': iso(now()), 'status': 'ok', 'stats': json.dumps(stats), 'note': None}])
print(json.dumps(stats))
