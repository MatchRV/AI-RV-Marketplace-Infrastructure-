"""discovery-harvest (Cloud Run job), the Discovery stage of inventory-pipeline. Steps (DISCOVERY_STEPS, comma list):
  platforms  detect each dealer site's platform (one homepage request per host not yet checked) -> dealers.platform
  sitemaps   re-harvest dealer sitemaps (InteractRV family + Camping World + new InteractRV dealers): robots.txt obeyed,
             >= 1.6 s between requests per host, stop a host at 403 / 429 / bot wall (recorded in dealers as blocked)
  locators   manufacturer dealer locators (free, sitemap-listed dealer pages: Jayco, Entegra), match to known dealers,
             resolve websites for unmatched dealers through Google Places Text Search (hard cap PLACES_MAX, cached),
             detect platform, add new dealers (source locator:<brand>)
  enqueue    unit-page URLs not already known (and not tried in the last 14 days) -> discovery_candidates, and one Cloud
             Tasks task per URL in the host's existing per-host queue (same rate limits as freshness) -> discovery-worker
Caps: MAX_PER_HOST, MAX_PER_HOST_CW, MAX_TOTAL candidates per run."""
import json, os, re, sys, time, gzip, threading, html, collections as C, datetime as D
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse
from urllib import robotparser
from zoneinfo import ZoneInfo
import requests, google.auth, google.auth.transport.requests
from google.cloud import bigquery, tasks_v2
from google.api_core import exceptions as gex
from google.protobuf import duration_pb2, field_mask_pb2
from common import PROJECT, REGION, T, now, iso, h
import platform_detect as PD
from classify import UA, BOT

STEPS = [s.strip() for s in os.environ.get('DISCOVERY_STEPS', 'platforms,sitemaps,locators,enqueue').split(',') if s.strip()]
WORKER_URL = os.environ.get('WORKER_URL', '').rstrip('/'); INVOKER_SA = os.environ.get('INVOKER_SA', '')
MAX_PER_HOST = int(os.environ.get('MAX_PER_HOST', '300')); MAX_PER_HOST_CW = int(os.environ.get('MAX_PER_HOST_CW', '3000'))
MAX_TOTAL = int(os.environ.get('MAX_TOTAL', '25000')); PLACES_MAX = int(os.environ.get('PLACES_MAX', '25'))
LOCATOR_EVERY_DAYS = int(os.environ.get('LOCATOR_EVERY_DAYS', '7')); GROUPS = int(os.environ.get('GROUPS', '24'))
DELAY = 1.6
bq = bigquery.Client(); started = now(); day_pt = started.astimezone(ZoneInfo('America/Los_Angeles')).strftime('%Y%m%d')
RUN = os.environ.get('RUN_ID') or 'disc-' + started.strftime('%Y%m%dT%H%M%SZ')
IAPAT = re.compile(r'^https?://[^/]+/product/[a-z0-9-]+-\d+-\d+/?$', re.I)
CWPAT = re.compile(r'^https://rv\.campingworld\.com/rv/(?:19|20)\d\d-[a-z0-9-]+$', re.I)
GENERIC_PLATFORMS = tuple(x for x in os.environ.get('GENERIC_PLATFORMS', 'custom,wordpress,rvusa').split(',') if x)
NONUNIT = re.compile(r'/(?:blog|news|events?|category|categories|tag|tags|author|page|pages|about|contact|careers|service|parts|financ\w*|specials?|'
                     r'privacy|terms|search|compare|brands?|manufacturers?|floorplans?|videos?|reviews?|staff|locations?|directions)(?:/|$)|\.(?:jpe?g|png|gif|pdf|webp)$', re.I)
GENPAT = re.compile(r'/(?:[^/]*\b(?:19[5-9]\d|20[0-3]\d)[-_ ][^/]*[a-z][^/]*|[^/]*-i\d{6,})/?$|/(?:inventory|rvs?|units?|listings?|vehicles?|vehicle-details|'
                    r'product|showroom|rv-search|rvs-for-sale)/(?:[^/]+/)*[^/]*\d{3,}[^/]*/?$', re.I)
def tail_shape(u):
    segs = [x for x in urlparse(u).path.split('/') if x and re.search(r'\d', x)]
    if not segs: return ''
    tok_ = re.split(r'[-_.]', segs[-1].lower())[-1] or segs[-1].lower()
    return re.sub(r'(.)\1+', r'\1', re.sub(r'[0-9]', '9', re.sub(r'[a-z]', 'a', re.sub(r'[^a-z0-9]', '', tok_))))
def path_shape(u):
    segs = [x for x in urlparse(u).path.split('/') if x]
    return ((segs[0].lower() if len(segs) > 1 else '<root>'), len(segs))
def generic_matcher(dmn):
    """Unit-page URL test for a generic dealer site. Shapes (first path segment, depth) learned from this host's stored unit
    URLs (>= 2 and >= 5% of them); hosts with no stored URLs use a conservative year/stock-in-slug pattern."""
    shapes = GEN_SHAPES.get(dmn) or {}
    tot = sum(shapes.values())
    keep = {k for k, n in shapes.items() if n >= 2 and n >= 0.05 * tot}
    tails = GEN_TAILS.get(dmn) or {}
    keep_t = {k for k, n in tails.items() if n >= 2 and n >= 0.05 * tot}
    def ok(u):
        pu = urlparse(u)
        if pu.netloc.lower() != dmn or NONUNIT.search(pu.path): return False
        segs = [x for x in pu.path.split('/') if x]
        if not segs or not any(re.search(r'\d{2,}', x) for x in segs[-2:]): return False
        if keep:
            sh = path_shape(u)
            if sh not in keep: return False
            if keep_t and tail_shape(u) not in keep_t: return False
            return sh[0] != '<root>' or bool(re.search(r'(?:19|20)\d\d', segs[-1]))
        return bool(GENPAT.search(pu.path))
    return ok
stats = C.Counter(); log_lock = threading.Lock()
def log(*a):
    with log_lock: print(time.strftime('%H:%M:%S'), *a, flush=True)
def q(sql, **p):
    return list(bq.query(sql, job_config=bigquery.QueryJobConfig(query_parameters=[bigquery.ScalarQueryParameter(k, 'STRING', v) for k, v in p.items()])).result())
def norm(u): return u.split('#')[0].rstrip('/').lower().replace('://www.', '://')
def load_rows(table, rows, schema_from_table=True):
    if not rows: return
    job = bq.load_table_from_json(rows, T(table), job_config=bigquery.LoadJobConfig(write_disposition='WRITE_APPEND',
                                  source_format=bigquery.SourceFormat.NEWLINE_DELIMITED_JSON, schema=bq.get_table(T(table)).schema))
    job.result()

class Host:
    """One host, sequential requests >= DELAY apart, robots obeyed, stop at the first wall."""
    def __init__(self, host):
        self.host = host; self.s = requests.Session(); self.s.headers.update({'User-Agent': UA, 'Accept-Encoding': 'gzip, deflate'})
        self.last = 0.0; self.rp = None; self.wall = None
    def get(self, url, **kw):
        w = self.last + DELAY - time.time()
        if w > 0: time.sleep(w)
        self.last = time.time()
        return self.s.get(url, timeout=kw.get('timeout', (10, 40)), allow_redirects=True)
    def robots(self):
        if self.rp is not None: return self.rp
        rp = robotparser.RobotFileParser(); self.sitemaps = []
        try:
            r = self.get(f'https://{self.host}/robots.txt', timeout=(10, 20))
            if r.status_code in (403, 429) or BOT.search(r.text[:20000]): self.wall = f'robots.txt HTTP {r.status_code}'; rp.parse(['User-agent: *', 'Disallow: /'])
            elif r.status_code == 200:
                rp.parse(r.text.splitlines()); self.sitemaps = [l.split(':', 1)[1].strip() for l in r.text.splitlines() if l.lower().startswith('sitemap:')]
            else: rp.parse([])
        except Exception as ex: rp.parse([]); self.err = str(ex)[:120]
        self.rp = rp; return rp
    def ok(self, url): return self.robots().can_fetch(UA, url) and self.robots().can_fetch('*', url)

# ---------------------------------------------------------------- dealers / known URLs
dealers = {r.domain: dict(r.items()) for r in q(f"SELECT * EXCEPT(dealerRef), TO_JSON_STRING(dealerRef) dealerRef FROM `{T('dealers')}`")}
dealer_updates = {}   # domain -> dict of column updates
def upd(domain, **kw): dealer_updates.setdefault(domain, {}).update(kw)
ia_counts = {r.listingHost: r.n for r in q(f"""SELECT listingHost, COUNTIF(REGEXP_CONTAINS(listingUrl, r'^https?://[^/]+/product/[a-z0-9-]+-\\d+-\\d+/?$')) n
  FROM `{T('units')}` WHERE listingUrl IS NOT NULL GROUP BY 1""")}
for dmn, n in ia_counts.items():
    if n >= 3 and dmn in dealers and dealers[dmn].get('platform') in (None, 'interactrv'):
        if dealers[dmn].get('platform') != 'interactrv': upd(dmn, platform='interactrv', platformEvidence=f'{n} stored /product/<slug>-<id>-<n> unit URLs')
        dealers[dmn]['platform'] = 'interactrv'
if 'rv.campingworld.com' in dealers: dealers['rv.campingworld.com']['platform'] = 'camping_world'; upd('rv.campingworld.com', platform='camping_world', platformEvidence='host')
recent_walls = {r.host for r in q(f"""SELECT DISTINCT host FROM (
  SELECT host FROM `{T('freshness_results')}` WHERE result='bot_wall' AND checkedAt > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 7 DAY)
  UNION ALL SELECT host FROM `{T('discovery_results')}` WHERE result='bot_wall' AND checkedAt > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 7 DAY))""")}
for dmn in recent_walls:
    upd(dmn, blockedGoogleIp=True, blockReason='HTTP 403/429 or bot wall to Google Cloud egress (freshness/discovery fetch)')
log('dealers', len(dealers), 'interact', sum(1 for d in dealers.values() if d.get('platform') == 'interactrv'), 'recent walls', len(recent_walls))

# ---------------------------------------------------------------- platforms
def homepage_platform(dmn):
    H_ = Host(dmn)
    if not H_.ok(f'https://{dmn}/'): return dmn, None, 'robots_disallowed', H_.wall
    try:
        r = H_.get(f'https://{dmn}/', timeout=(10, 30))
        if r.status_code in (403, 429) or BOT.search(r.text[:50000]): return dmn, None, f'HTTP {r.status_code}', H_.wall or f'homepage HTTP {r.status_code}'
        p, ev = PD.detect(r.text, r.url); return dmn, p, ev, None
    except Exception as ex: return dmn, None, str(ex)[:100], None
if 'platforms' in STEPS:
    todo = [d for d, v in dealers.items() if not v.get('platform') and not v.get('platformCheckedAt')][:int(os.environ.get('PLATFORM_MAX', '500'))]
    with ThreadPoolExecutor(32) as ex:
        for dmn, p, ev, wall in ex.map(homepage_platform, todo):
            upd(dmn, platformCheckedAt=iso(now()))
            if p: upd(dmn, platform=p, platformEvidence=ev); dealers[dmn]['platform'] = p
            if wall: upd(dmn, blockedGoogleIp=True, blockReason=wall, blockedAt=iso(now()))
            stats['platform_' + (p or 'unknown')] += 1
    log('platforms checked', len(todo))

# ---------------------------------------------------------------- sitemaps
def harvest(dmn):
    plat = dealers.get(dmn, {}).get('platform'); H_ = Host(dmn); rp = H_.robots()
    res = {'domain': dmn, 'urls': set(), 'wall': H_.wall, 'sitemaps': 0, 'err': None}
    if H_.wall: return res
    if plat == 'camping_world' and dmn != 'rv.campingworld.com': return res
    gen = plat in GENERIC_PLATFORMS
    match = generic_matcher(dmn) if gen else (CWPAT if plat == 'camping_world' else IAPAT).match
    queue = list(dict.fromkeys(H_.sitemaps or [f'https://{dmn}/sitemap.xml', f'https://{dmn}/sitemap_index.xml']))
    if plat == 'camping_world': queue = ['https://rv.campingworld.com/sitemaps/rvs-states-index.xml']
    seen = set()
    while queue and len(seen) < 80:
        u = queue.pop(0)
        if u in seen: continue
        seen.add(u)
        if not H_.ok(u): continue
        try: r = H_.get(u, timeout=(10, 60))
        except Exception as ex: res['err'] = str(ex)[:120]; continue
        if r.status_code in (403, 429) or BOT.search(r.text[:20000]): res['wall'] = f'sitemap HTTP {r.status_code}'; break
        if r.status_code != 200: continue
        body = r.content
        if body[:2] == b'\x1f\x8b':
            try: body = gzip.decompress(body)
            except Exception: pass
        t = body.decode('utf-8', 'replace'); res['sitemaps'] += 1
        locs = [l.replace('&amp;', '&') for l in re.findall(r'<loc>\s*(?:<!\[CDATA\[)?\s*([^<\s\]]+)', t)]
        if '<sitemapindex' in t:
            for l in locs:
                if plat == 'camping_world' and not re.search(r'/sitemaps/rvs-[a-z]{2}\.xml$', l): continue
                if re.search(r'blog|post-sitemap|page-sitemap|category|tag|author|attachment', l, re.I): continue
                queue.append(l)
        else:
            for l in locs:
                if urlparse(l).netloc.lower() != dmn: res['offHost'] = res.get('offHost', 0) + 1; continue   # host-match guard
                if match(l): res['urls'].add(l)
    if res['urls']: res['urls'] = {l for l in res['urls'] if H_.ok(l)}
    if not res['wall']:
        res['note'] = ('ok' if res['urls'] else ('no_sitemap' if not res['sitemaps'] else 'sitemap_without_unit_urls')) + (f" ({res['err']})" if res['err'] and not res['sitemaps'] else '')
    else: res['note'] = 'blocked: ' + res['wall']
    return res
harvested = {}
GEN_SHAPES = {}; GEN_TAILS = C.defaultdict(C.Counter)
def load_gen_shapes(hosts):
    out = C.defaultdict(C.Counter)
    for r in bq.query(f"SELECT listingHost h, listingUrl u FROM `{T('units')}` WHERE listingUrl IS NOT NULL AND listingHost IN UNNEST(@h)",
                      job_config=bigquery.QueryJobConfig(query_parameters=[bigquery.ArrayQueryParameter('h', 'STRING', hosts)])).result(page_size=50000):
        out[r.h][path_shape(r.u)] += 1; GEN_TAILS[r.h][tail_shape(r.u)] += 1
    return out
if 'sitemaps' in STEPS:
    targets = [d for d, v in dealers.items() if (v.get('platform') == 'interactrv' or d == 'rv.campingworld.com') and d not in recent_walls]
    if os.environ.get('GENERIC', '1') == '1':
        gen_t = [d for d, v in dealers.items() if v.get('platform') in GENERIC_PLATFORMS and not v.get('blockedGoogleIp') and d not in recent_walls
                 and v.get('dealerStatus') != 'excluded_non_us']
        GEN_SHAPES.update(load_gen_shapes(gen_t)); targets += gen_t; stats['generic_targets'] = len(gen_t)
    # hosts that walled Google Cloud egress in the last BLOCK_RETRY_DAYS are retried only after that (polite; no bypass)
    BRD = int(os.environ.get('BLOCK_RETRY_DAYS', '3'))
    targets = [d for d in targets if not (dealers[d].get('blockedGoogleIp') and dealers[d].get('blockedAt') and (now() - dealers[d]['blockedAt']).days < BRD)]
    if os.environ.get('ONLY_HOSTS'): targets = [d for d in targets if d in os.environ['ONLY_HOSTS'].split(';')]
    log('sitemap targets', len(targets))
    with ThreadPoolExecutor(48) as ex:
        for res in ex.map(harvest, targets):
            dmn = res['domain']; harvested[dmn] = res
            upd(dmn, lastHarvestAt=iso(now()), lastHarvestUnitUrls=len(res['urls']), lastHarvestNote=res.get('note'))
            if dealers[dmn].get('platform') in GENERIC_PLATFORMS: stats['generic_' + (res.get('note') or '').split(' ')[0].rstrip(':')] += 1
            if res['wall']: upd(dmn, blockedGoogleIp=True, blockReason=res['wall'] + ' (sitemap harvest from Google Cloud)', blockedAt=iso(now())); stats['sitemap_walls'] += 1
            stats['sitemap_unit_urls'] += len(res['urls'])
    log('sitemaps done', dict(stats))

# ---------------------------------------------------------------- locators (manufacturer dealer pages listed in their sitemaps)
LOCATORS = [('jayco', 'www.jayco.com', 'https://www.jayco.com/sitemap-dealers/', r'^https://www\.jayco\.com/dealers/[a-z0-9-]+/$'),
            ('entegra', 'www.entegracoach.com', 'https://www.entegracoach.com/sitemap.xml', r'^https://www\.entegracoach\.com/find-a-dealer/[a-z0-9-]+/$')]
def tok(s): return set(t for t in re.sub(r'[^a-z0-9]+', ' ', re.sub(r"['\u2019]", '', html.unescape(s or '')).lower()).split() if t not in {'rv', 'rvs', 'inc', 'llc', 'the', 'of', 'and', 'sales', 'center', 'centers', 'dealer', 'jayco', 'co', 'ltd', 'corp', 'company', 'camping', 'world'})
def parse_locator_page(brand, url, t):
    out = {'manufacturer': brand, 'sourceUrl': url}
    for s in re.findall(r'(?s)<script type="application/ld\+json">(.*?)</script>', t):
        try: j = json.loads(s)
        except Exception: continue
        for o in (j if isinstance(j, list) else [j]):
            if isinstance(o, dict) and o.get('@type') in ('LocalBusiness', 'AutoDealer', 'Store'):
                a = o.get('address') or {}; g = o.get('geo') or {}
                out.update(name=html.unescape(re.sub(r'^Jayco Dealer - ', '', o.get('name') or '')).strip(), street=a.get('streetAddress'), city=(a.get('addressLocality') or '').title(),
                           state=a.get('addressRegion'), zip=a.get('postalCode'), country=a.get('addressCountry'), lat=g.get('latitude'), lng=g.get('longitude'),
                           phone=o.get('telephone'), website=o.get('url') if o.get('url') and brand not in (o.get('url') or '') else None)
                return out
    m = re.search(r'<title>([^<|]+?)\s*-\s*([^,<|]+),\s*([A-Z]{2})\s*\|', t)
    if m: out.update(name=html.unescape(m.group(1)).strip(), city=html.unescape(m.group(2)).strip(), state=m.group(3))
    return out if out.get('name') else None
places_calls = 0
PLACES_MONTHLY_MAX = min(1000, int(os.environ.get('PLACES_MONTHLY_MAX', '1000')))   # free tier for Text Search Enterprise; never above 1,000
PLACES_RUN_MAX = int(os.environ.get('PLACES_RUN_MAX', '60'))
STATES_US = ['AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM',
             'NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY','DC']
def places_budget():
    """Calls allowed this run: what is left of this month's 1,000 (counted from places_cache, one row per attempted call,
    Pacific-time calendar month), spread over the remaining scheduled runs (4/day), at most PLACES_RUN_MAX."""
    pt = now().astimezone(ZoneInfo('America/Los_Angeles'))
    used = q(f"""SELECT COUNT(*) n FROM `{T('places_cache')}` WHERE calledAt >= TIMESTAMP(DATE_TRUNC(CURRENT_DATE('America/Los_Angeles'), MONTH), 'America/Los_Angeles')""")[0].n
    left = max(0, PLACES_MONTHLY_MAX - used)
    nxt = (pt.replace(day=28) + D.timedelta(days=4)).replace(day=1)
    runs_left = max(1, ((nxt.date() - pt.date()).days) * 4)
    per_run = min(left, PLACES_RUN_MAX, max(10, -(-left // runs_left)))
    stats['places_used_month_before'] = used; stats['places_run_budget'] = per_run
    return per_run
def places_lookup(d, budget):
    global places_calls
    key = h(f"{d['name']}|{d.get('city')}|{d.get('state')}".lower(), 24)
    cached = q(f"SELECT * FROM `{T('places_cache')}` WHERE queryKey=@k LIMIT 1", k=key)
    if cached: return dict(cached[0].items()), False
    if places_calls >= budget: return None, False
    cr, _ = google.auth.default(scopes=['https://www.googleapis.com/auth/cloud-platform']); cr.refresh(google.auth.transport.requests.Request())
    query = f"{d['name']} RV dealer {d.get('street') or ''} {d.get('city') or ''} {d.get('state') or ''}".strip()
    places_calls += 1
    p, err = {}, None
    try:
        r = requests.post('https://places.googleapis.com/v1/places:searchText', timeout=30,
                          headers={'Authorization': f'Bearer {cr.token}', 'X-Goog-User-Project': PROJECT,
                                   'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.websiteUri,places.location'},
                          json={'textQuery': query, 'maxResultCount': 1, 'regionCode': 'US'})
        if r.ok: p = (r.json().get('places') or [{}])[0]
        else: err = f'HTTP {r.status_code}'; log('places error', r.status_code, r.text[:200])
    except Exception as ex: err = str(ex)[:100]
    name = (p.get('displayName') or {}).get('text')
    site = p.get('websiteUri')
    if site and not (tok(name) & tok(d['name'])): site = None; err = f'name mismatch: {name}'   # e.g. a transport company returned for a dealer name
    row = {'queryKey': key, 'query': query, 'placeId': p.get('id'), 'displayName': name, 'formattedAddress': p.get('formattedAddress'),
           'websiteUri': site, 'lat': (p.get('location') or {}).get('latitude'), 'lng': (p.get('location') or {}).get('longitude'),
           'sku': 'places_text_search_enterprise(websiteUri)' + (f' [{err}]' if err else ''), 'calledAt': iso(now()), 'runId': RUN}
    load_rows('places_cache', [row]); return row, True
def pending_locator_dealers():
    """Unresolved US locator dealers from earlier runs (latest row per dealer) with no Places cache entry yet."""
    rows = q(f"""SELECT * EXCEPT(rn) FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY LOWER(name), LOWER(IFNULL(city,'')), IFNULL(state,'') ORDER BY observedAt DESC) rn
               FROM `{T('dealer_locator_raw')}`) WHERE rn = 1 AND matchedDomain IS NULL AND website IS NULL AND IFNULL(country, 'US') IN ('US', 'USA')""")
    have = {r.queryKey for r in q(f"SELECT DISTINCT queryKey FROM `{T('places_cache')}`")}
    return [d for d in (dict(r.items()) for r in rows) if h(f"{d['name']}|{d.get('city')}|{d.get('state')}".lower(), 24) not in have]
new_dealers = []
if 'locators' in STEPS:
    last = q(f"SELECT MAX(observedAt) t FROM `{T('dealer_locator_raw')}`")[0].t
    raw = []
    if last and (now() - last).days < LOCATOR_EVERY_DAYS and os.environ.get('FORCE_LOCATORS') != '1':
        log('locators: fresh within', LOCATOR_EVERY_DAYS, 'days; locator pages not re-read')
    else:
        def run_locator(spec):
            brand, host, sm, pat = spec; H_ = Host(host); out = []
            try:
                r = H_.get(sm); urls = [u for u in re.findall(r'<loc>([^<]+)', r.text) if re.match(pat, u) and H_.ok(u)]
                for u in urls[:int(os.environ.get('LOCATOR_MAX_PAGES', '600'))]:
                    rr = H_.get(u)
                    if rr.status_code in (403, 429): log(brand, 'stopped at', rr.status_code); break
                    if rr.status_code == 200:
                        d = parse_locator_page(brand, u, rr.text)
                        if d: out.append(d)
            except Exception as ex: log(brand, 'error', ex)
            log('locator', brand, len(out)); return out
        with ThreadPoolExecutor(4) as ex: raw = [d for lst in ex.map(run_locator, LOCATORS) for d in lst]
        # match to known dealers by state + city + name tokens
        known = C.defaultdict(list)
        for r in q(f"SELECT host, name, city, state FROM `{T('dealer_refs')}`"):
            known[((r.state or '').upper(), re.sub(r'[^a-z]', '', (r.city or '').lower()))].append((tok(r.name), r.host))
        for d in raw:
            cands = known.get(((d.get('state') or '').upper(), re.sub(r'[^a-z]', '', (d.get('city') or '').lower())), [])
            nt = tok(d['name']); best = max(cands, key=lambda c: len(c[0] & nt), default=None)
            if best and len(best[0] & nt) >= 1: d['matchedDomain'], d['matchHow'] = best[1], 'state_city_name_token'
            elif cands and len(cands) == 1 and not nt: d['matchedDomain'], d['matchHow'] = cands[0][1], 'state_city_only'
            d.update(observedAt=iso(now()), runId=RUN)
    # Places resolution runs every pipeline run (monthly cap, spread per run): this run's unmatched locator dealers, plus the backlog
    unmatched = [d for d in raw if not d.get('matchedDomain') and (d.get('country') in (None, 'US', 'USA'))]
    seen_k = {(d['name'].lower(), (d.get('city') or '').lower(), d.get('state')) for d in unmatched}
    unmatched += [d for d in pending_locator_dealers() if (d['name'].lower(), (d.get('city') or '').lower(), d.get('state')) not in seen_k]
    # no Places call for dealers outside the US or whose name is already a known dealer/chain name (e.g. another Blue Compass store)
    US = set(STATES_US)
    chain = [t for t in (tok(r.name) for r in q(f"SELECT DISTINCT name FROM `{T('dealer_refs')}` WHERE name IS NOT NULL")) if len(t) >= 2]
    def known_chain(d):
        nt = tok(d['name'])
        return len(nt) >= 2 and any(len(nt & t) >= 2 and (nt <= t or t <= nt) for t in chain)
    before = len(unmatched)
    unmatched = [d for d in unmatched if (d.get('state') or '').upper() in US and not known_chain(d)]
    stats['locator_skipped_nonus_or_known_chain'] = before - len(unmatched)
    budget = places_budget()
    stats['locator_dealers'] = len(raw); stats['locator_unmatched_us'] = len(unmatched)
    for d in unmatched:
        site = d.get('website')
        if not site:
            if places_calls >= budget: break
            p, called = places_lookup(d, budget)
            if p: site = p.get('websiteUri')
        if not site: continue
        dmn = urlparse(site if '://' in site else 'https://' + site).netloc.lower()
        if not dmn or dmn in dealers or any(x in dmn for x in ('facebook.', 'jayco.com', 'entegracoach.com', 'google.')): d['matchedDomain'] = dmn or None; d['matchHow'] = 'website_known' if dmn in dealers else 'website_skipped'; continue
        _, plat, ev, wall = homepage_platform(dmn)
        ref = {'id': f"{dmn.replace('www.', '')}:{re.sub(r'[^a-z0-9]+', '-', (d.get('city') or '').lower()).strip('-')}", 'name': d['name'], 'city': d.get('city'),
               'state': d.get('state'), 'lat': d.get('lat'), 'lng': d.get('lng'), 'website': f'https://{dmn}'}
        nd = {'domain': dmn, 'dealerIds': [ref['id']], 'names': [d['name']], 'unitsWithUrl': 0, 'unitsTotal': 0, 'platform': plat, 'rateLimitPerSec': 0.6,
              'maxConcurrent': 2, 'queueName': None, 'queueKind': None, 'robotsNote': None, 'lastBotWallAt': None, 'updatedAt': iso(now()),
              'website': f'https://{dmn}', 'source': f"locator:{d['manufacturer']}", 'dealerStatus': 'new', 'platformEvidence': ev, 'platformCheckedAt': iso(now()),
              'blockedGoogleIp': bool(wall), 'blockReason': wall, 'blockedAt': iso(now()) if wall else None, 'dealerRef': ref, 'firstSeenAt': iso(now())}
        dealers[dmn] = {**nd, 'platform': plat}; new_dealers.append(nd); d['matchedDomain'], d['matchHow'] = dmn, 'new_dealer'
        stats['new_dealer_platform_' + (plat or 'unknown')] += 1
    if raw: load_rows('dealer_locator_raw', [{k: d.get(k) for k in ('manufacturer', 'name', 'street', 'city', 'state', 'zip', 'country', 'lat', 'lng', 'phone', 'website', 'sourceUrl',
                                                           'observedAt', 'runId', 'matchedDomain', 'matchHow')} for d in raw])
    load_rows('dealers', new_dealers)
    stats['places_calls'] = places_calls; stats['new_dealers'] = len(new_dealers)
    # harvest new InteractRV dealers right away
    if 'sitemaps' in STEPS:
        for nd in new_dealers:
            if (nd['platform'] == 'interactrv' or nd['platform'] in GENERIC_PLATFORMS) and not nd['blockedGoogleIp']:
                res = harvest(nd['domain']); harvested[nd['domain']] = res; stats['sitemap_unit_urls'] += len(res['urls'])
                upd(nd['domain'], lastHarvestAt=iso(now()), lastHarvestUnitUrls=len(res['urls']), lastHarvestNote=res.get('note'))
    log('locators', dict(stats))

# ---------------------------------------------------------------- enqueue candidates
if 'enqueue' in STEPS and harvested:
    known = set()
    for r in bq.query(f"SELECT listingUrl FROM `{T('units')}` WHERE listingUrl IS NOT NULL UNION ALL SELECT listingUrl FROM `{T('discovered_units')}`").result(page_size=50000):
        known.add(norm(r.listingUrl))
    tried = {r.urlHash for r in q(f"SELECT DISTINCT urlHash FROM `{T('discovery_results')}` WHERE checkedAt > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 14 DAY) AND result != 'fetch_error' AND NOT STARTS_WITH(IFNULL(reason, ''), 'gemini_cap')"
                                        + (f" AND NOT (result='rejected' AND reason LIKE '{os.environ['RETRY_REJECTED_LIKE']}')" if os.environ.get('RETRY_REJECTED_LIKE') else ''))}
    cands = []
    for dmn, res in sorted(harvested.items(), key=lambda kv: -len(kv[1]['urls'])):
        new = [u for u in sorted(res['urls'], reverse=True) if norm(u) not in known and h(u, 24) not in tried]
        upd(dmn, lastHarvestNewUrls=len(new))
        cap = MAX_PER_HOST_CW if dealers.get(dmn, {}).get('platform') == 'camping_world' else MAX_PER_HOST
        for u in new[:cap]: cands.append((dmn, u))
        stats['candidates_new_urls'] += len(new)
    cands = cands[:MAX_TOTAL]; stats['candidates_enqueued_target'] = len(cands)
    ct = tasks_v2.CloudTasksClient(); PARENT = f'projects/{PROJECT}/locations/{REGION}'
    existing = {x.name.rsplit('/', 1)[-1] for x in ct.list_queues(parent=PARENT)}
    def qname(dmn):
        qn = dealers.get(dmn, {}).get('queueName') or f'fr-g-{int(h(dmn, 8), 16) % GROUPS:02d}'
        return qn
    for qn in sorted({qname(d) for d, _ in cands} - existing):
        try:
            ct.create_queue(parent=PARENT, queue=tasks_v2.Queue(name=f'{PARENT}/queues/{qn}',
                rate_limits=tasks_v2.RateLimits(max_dispatches_per_second=0.6, max_concurrent_dispatches=2),
                retry_config=tasks_v2.RetryConfig(max_attempts=4, min_backoff=duration_pb2.Duration(seconds=120), max_backoff=duration_pb2.Duration(seconds=1200), max_doublings=3)))
        except gex.AlreadyExists: pass
    rows = [{'url': u, 'urlHash': h(u, 24), 'host': d, 'platform': dealers.get(d, {}).get('platform'), 'source': 'sitemap', 'runId': RUN, 'discoveredAt': iso(now()), 'queueName': qname(d)} for d, u in cands]
    load_rows('discovery_candidates', rows)
    def make(row):
        body = {'url': row['url'], 'host': row['host'], 'runId': RUN, 'runDay': day_pt, 'platform': row['platform'], 'source': 'sitemap'}
        task = tasks_v2.Task(name=f"{PARENT}/queues/{row['queueName']}/tasks/d{row['urlHash']}-{day_pt}{os.environ.get('TASK_SUFFIX', '')}",
            http_request=tasks_v2.HttpRequest(http_method=tasks_v2.HttpMethod.POST, url=WORKER_URL + '/discover', headers={'Content-Type': 'application/json'},
                body=json.dumps(body).encode(), oidc_token=tasks_v2.OidcToken(service_account_email=INVOKER_SA, audience=WORKER_URL)),
            dispatch_deadline=duration_pb2.Duration(seconds=180))
        for i in range(5):
            try: ct.create_task(parent=f"{PARENT}/queues/{row['queueName']}", task=task); return 'created'
            except gex.AlreadyExists: return 'already_exists'
            except (gex.ResourceExhausted, gex.ServiceUnavailable, gex.DeadlineExceeded): time.sleep(2 ** i)
        return 'failed'
    with ThreadPoolExecutor(32) as ex:
        for res in ex.map(make, rows): stats['tasks_' + res] += 1
    log('enqueued', dict(stats))

# ---------------------------------------------------------------- dealer updates
if dealer_updates:
    cols = {'platform': 'STRING', 'platformEvidence': 'STRING', 'platformCheckedAt': 'TIMESTAMP', 'blockedGoogleIp': 'BOOL', 'blockReason': 'STRING', 'blockedAt': 'TIMESTAMP',
            'lastHarvestAt': 'TIMESTAMP', 'lastHarvestUnitUrls': 'INT64', 'lastHarvestNewUrls': 'INT64', 'lastHarvestNote': 'STRING'}
    rows = json.dumps([{'domain': d, **u} for d, u in dealer_updates.items()])
    sets = ', '.join(f"{c} = COALESCE(SAFE_CAST(JSON_VALUE(x, '$.{c}') AS {t}), d.{c})" for c, t in cols.items())
    sets = sets.replace("JSON_VALUE(x,", "JSON_VALUE(s.x,")
    bq.query(f"""UPDATE `{T('dealers')}` d SET {sets}, updatedAt = CURRENT_TIMESTAMP()
      FROM (SELECT JSON_VALUE(x, '$.domain') domain, x FROM UNNEST(JSON_QUERY_ARRAY(@j)) x) s WHERE d.domain = s.domain""",
      job_config=bigquery.QueryJobConfig(query_parameters=[bigquery.ScalarQueryParameter('j', 'STRING', rows)])).result()
bq.insert_rows_json(T('runs'), [{'runId': RUN, 'kind': 'discovery', 'startedAt': iso(started), 'finishedAt': iso(now()), 'status': 'ok', 'stats': json.dumps(dict(stats)), 'note': ','.join(STEPS)}])
print(json.dumps({'runId': RUN, **stats}))
