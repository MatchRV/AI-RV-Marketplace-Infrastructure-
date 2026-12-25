"""discovery-worker: private Cloud Run service. Cloud Tasks (same per-host queues as freshness, OIDC) POSTs one candidate
unit-page URL per task to /discover. Fetches politely (robots.txt, shared per-host bot-wall markers, per-host spacing),
extracts structured data first (unitbuild.py), falls back to Vertex Gemini Flash-Lite for missing core fields only when
the daily cap allows, dedups by VIN then dealer + stock, and appends to BigQuery: discovered_units (promoted into units by
inventory-export), unit_facts (provenance), unit_events ('discovered'), discovery_results."""
from urllib.parse import urlparse
import json, os, time, threading, logging, re
import requests, google.auth, google.auth.transport.requests
from flask import Flask, request
from google.cloud import bigquery
from common import T, PROJECT, now, iso, iso_ms, h
import checker as CK          # reuse robots cache, wall markers, per-host slot, session (same politeness)
from classify import walled as page_walled
import unitbuild as UB
import parse_generic as PG

logging.basicConfig(level=logging.INFO)
app = Flask(__name__)
bq = bigquery.Client()
GEMINI_MODEL = os.environ.get('GEMINI_MODEL', 'gemini-3.5-flash-lite')
GEMINI_DAILY_MAX = int(os.environ.get('GEMINI_DAILY_MAX', '300'))
_lk = threading.Lock(); _cache = {'t': 0}; _gem = {'t': 0, 'used': 0}
def caches():
    with _lk:
        if time.time() - _cache['t'] < 1800: return _cache
    refs = {}
    for r in bq.query(f"SELECT * FROM `{T('dealer_refs')}`").result():
        refs.setdefault(r.host, []).append(dict(r.items()))
    vins = set(); stk = set()
    for r in bq.query(f"""SELECT vin, dealerDomain, stockNumber FROM `{T('units')}`
                          UNION ALL SELECT vin, dealerDomain, stockNumber FROM `{T('discovered_units')}`""").result():
        if r.vin: vins.add(r.vin.upper())
        if r.stockNumber: stk.add(f"{(r.dealerDomain or '').lower()}|{str(r.stockNumber).strip().lower()}")
    with _lk:
        _cache.update(t=time.time(), refs=refs, vins=vins, stk=stk)
    return _cache
MAX_INSTANCES = int(os.environ.get('MAX_INSTANCES', '20'))
def gemini_allowed():
    """Daily cap shared by all instances: every 60 s an instance re-reads today's count (PT day) and may spend at most
    (cap - used) / MAX_INSTANCES calls until the next re-read, so the fleet can never pass the cap."""
    with _lk:
        if time.time() - _gem['t'] > 60:
            n = list(bq.query(f"SELECT COUNTIF(usedGemini) n FROM `{T('discovery_results')}` WHERE checkedAt >= TIMESTAMP(CURRENT_DATE('America/Los_Angeles'), 'America/Los_Angeles')").result())[0].n
            _gem.update(t=time.time(), local=max(0, (GEMINI_DAILY_MAX - (n or 0)) // MAX_INSTANCES))
        if _gem.get('local', 0) <= 0: return False
        _gem['local'] -= 1; return True
_creds = {'c': None}
def gemini(e, body):
    """Fallback: page-stated year/make/model/rvType/condition from trimmed visible text. Returns (dict, tin, tout)."""
    if _creds['c'] is None: _creds['c'], _ = google.auth.default(scopes=['https://www.googleapis.com/auth/cloud-platform'])
    c = _creds['c']
    if not c.valid: c.refresh(google.auth.transport.requests.Request())
    x = e['x']; vis = PG.txt(PG.strip_blocks(body[:400000]))
    hh = (x.get('h1') or '')[:60]; i = vis.find(hh) if hh else 0
    text = f"TITLE: {x.get('title')}\nH1: {x.get('h1')}\nLABELS: {x.get('labels')[:20]}\nTEXT: {vis[max(0, i - 200):max(0, i - 200) + 2500]}"
    prompt = ("From this RV dealer listing page, return ONLY facts the page states for the single unit it lists. Use null when not stated; never guess. "
              "rvType must be one of travel_trailer, fifth_wheel, toy_hauler, class_a, class_b, class_c, popup_camper, truck_camper. condition is new or used.\n\n" + text)
    schema = {'type': 'OBJECT', 'properties': {k: {'type': 'INTEGER' if k == 'year' else 'STRING', 'nullable': True} for k in ('year', 'make', 'model', 'rvType', 'condition')}}
    r = requests.post(f'https://aiplatform.googleapis.com/v1/projects/{PROJECT}/locations/global/publishers/google/models/{GEMINI_MODEL}:generateContent',
                      headers={'Authorization': f'Bearer {c.token}'}, timeout=60,
                      json={'contents': [{'role': 'user', 'parts': [{'text': prompt}]}],
                            'generationConfig': {'temperature': 0, 'maxOutputTokens': 256, 'responseMimeType': 'application/json', 'responseSchema': schema}})
    j = r.json(); um = j.get('usageMetadata', {})
    try: out = json.loads(j['candidates'][0]['content']['parts'][0]['text'])
    except Exception: out = {}
    return out, um.get('promptTokenCount', 0), um.get('candidatesTokenCount', 0) + um.get('thoughtsTokenCount', 0)

def result(t, checked, http=None, res='rejected', reason=None, uid=None, gem=False, tin=0, tout=0):
    row = {'url': t['url'], 'urlHash': h(t['url'], 24), 'host': t['host'], 'runId': t.get('runId'), 'checkedAt': iso(checked), 'httpStatus': http,
           'result': res, 'reason': (reason or '')[:300] or None, 'unitId': uid, 'usedGemini': gem, 'geminiTokensIn': tin, 'geminiTokensOut': tout,
           'platform': t.get('platform'), 'parser': (t.get('_parser') or '') + ('+gemini' if gem else '') or None}
    CK.insert('discovery_results', [row], [f"{row['urlHash']}|{t.get('runId')}"])

@app.post('/discover')
def discover():
    t = request.get_json(force=True); url = t['url']; host = t['host']
    day = t.get('runDay') or now().strftime('%Y%m%d')
    attempt = int(request.headers.get('X-CloudTasks-TaskRetryCount', '0')); last = attempt >= 3
    if urlparse(url).netloc.lower() != host.lower():   # a unit URL is only ever attributed to its own host
        result(t, now(), res='rejected', reason='host_mismatch'); return {'result': 'host_mismatch'}, 200
    if CK.is_walled(host, day): return {'result': 'skipped_bot_wall'}, 200
    if not CK.robots_ok(host, url): result(t, now(), res='robots_disallowed'); return {'result': 'robots_disallowed'}, 200
    CK.slot(host); checked = now()
    try:
        r = CK.sess().get(url, timeout=(15, 40), allow_redirects=True, stream=True)
        raw = r.raw.read(CK.MAX_BYTES, decode_content=True); r.close()
        body = raw.decode(r.encoding or 'utf-8', errors='replace'); http = r.status_code; final = r.url
    except Exception as ex:
        if not last: return {'result': 'retry'}, 503
        result(t, checked, res='fetch_error', reason=str(ex)[:200]); return {'result': 'fetch_error'}, 200
    if http == 429 and not last: return {'result': 'retry_429'}, 429
    if http in (403, 429) or page_walled(body):
        CK.set_walled(host, day, f'HTTP {http} at {url} (discovery)')
        result(t, checked, http, 'bot_wall', f'HTTP {http}'); return {'result': 'bot_wall'}, 200
    if http in (404, 410): result(t, checked, http, 'gone'); return {'result': 'gone'}, 200
    if http >= 500:
        if not last: return {'result': 'retry_5xx'}, 503
        result(t, checked, http, 'fetch_error', f'HTTP {http}'); return {'result': 'fetch_error'}, 200
    if urlparse(final).netloc.lower() != host.lower():   # redirected off the dealer's own host: never attribute
        result(t, checked, http, 'rejected', 'redirect_host_mismatch'); return {'result': 'redirect_host_mismatch'}, 200
    C = caches(); obs = iso_ms(checked)
    e = UB.extract(body, final, host)
    t['_parser'] = e.get('parser')
    gem = None; tin = tout = 0
    if e.get('vin') and e['vin'] in C['vins']:   # dedup before any Gemini spend
        result(t, checked, http, 'duplicate_vin', None, f"vin:{e['vin']}"); return {'result': 'duplicate_vin'}, 200
    capped = False
    refs_h = C['refs'].get(host, [])
    if (UB.missing_core(e) and e.get('price') and e.get('images') and (e.get('vin') or e.get('stock'))
            and not (e.get('soldText') or e.get('factoryOrder') or e.get('avail') in ('SoldOut', 'OutOfStock', 'Discontinued'))
            and UB.pick_dealer(refs_h, e.get('lotCity'), e.get('lotState'), final, (e.get('x') or {}).get('title'))[0]):   # only when the unit could be admitted
        if gemini_allowed():
            try: gem, tin, tout = gemini(e, body)
            except Exception as ex: logging.warning('gemini failed %s', ex)
        else: capped = True
    plat = t.get('platform') or ''
    method = 'gcp_discovery_generic_sitemap' if plat in ('custom', 'wordpress', 'rvusa') else 'gcp_discovery_dealer_sitemap'
    u, facts, rej = UB.build(e, final, host, C['refs'].get(host, []), obs, t.get('runId'), gem, method)
    if rej and capped and rej.startswith('missing_'): rej = 'gemini_cap_' + rej   # retried on a later day
    if rej:
        result(t, checked, http, 'rejected', rej, None, gem is not None, tin, tout); return {'result': 'rejected', 'reason': rej}, 200
    dd = u['provenance']['dealerDomain'].lower()
    if u.get('stockNumber') and f"{dd}|{str(u['stockNumber']).strip().lower()}" in C['stk']:
        result(t, checked, http, 'duplicate_stock', None, u['id'], gem is not None, tin, tout); return {'result': 'duplicate_stock'}, 200
    d = u['dealer']; ts = iso(checked)
    row = {'unitId': u['id'], 'vin': u['vin'], 'stockNumber': u['stockNumber'], 'title': u['title'], 'year': u['year'], 'make': u['make'], 'model': u['model'],
           'trim': None, 'floorplanCode': u.get('floorplanCode'), 'rvType': u['rvType'], 'condition': u['condition'], 'dealerStatus': u['status'],
           'priceUsd': u['priceUsd']['value'], 'msrpUsd': u['msrpUsd']['value'], 'sleeps': u['sleeps']['value'], 'dealerId': d['id'], 'dealerName': d['name'], 'dealerCity': d['city'],
           'dealerState': d['state'], 'dealerLat': d.get('lat'), 'dealerLng': d.get('lng'), 'dealerDomain': u['provenance']['dealerDomain'], 'listingUrl': final,
           'listingHost': host, 'harvestMethod': u['provenance']['harvestMethod'], 'lastSeenBasis': 'dealer_page_verified', 'firstSeenAt': ts, 'lastSeenAt': ts,
           'verifiedAt': ts, 'verifiedVia': 'listing_page', 'status': 'active', 'statusReason': 'discovered', 'statusChangedAt': ts, 'lastCheckedAt': ts,
           'lastCheckResult': 'discovered', 'lastCheckRunId': t.get('runId'), 'priceFact': None, 'doc': json.dumps(u, ensure_ascii=True, separators=(',', ':')),
           'seededAt': ts, 'updatedAt': ts, 'seedOrder': None}
    CK.insert('discovered_units', [row], [f"{u['id']}|{t.get('runId')}"])
    CK.insert('unit_facts', facts, [f"{u['id']}|{t.get('runId')}|{f['field']}" for f in facts])
    ev = {'eventId': h(f"{u['id']}|{t.get('runId')}|discovered", 32), 'unitId': u['id'], 'eventType': 'discovered', 'observedAt': ts, 'runId': t.get('runId'),
          'listingUrl': final, 'finalUrl': final, 'httpStatus': http, 'oldValue': None, 'newValue': json.dumps({'status': 'active'}),
          'detail': f"discovered from {t.get('source') or 'sitemap'}" + (' (Gemini fallback for core fields)' if gem else '')}
    CK.insert('unit_events', [ev], [ev['eventId']])
    with _lk:
        if u.get('vin'): C['vins'].add(u['vin'].upper())
        if u.get('stockNumber'): C['stk'].add(f"{dd}|{str(u['stockNumber']).strip().lower()}")
    result(t, checked, http, 'new', None, u['id'], gem is not None, tin, tout)
    return {'result': 'new', 'unitId': u['id']}, 200

@app.get('/healthz')
def healthz(): return {'ok': True}
