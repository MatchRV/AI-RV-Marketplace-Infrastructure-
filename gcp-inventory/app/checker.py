"""freshness-checker: private Cloud Run service. Cloud Tasks POSTs one unit per task (OIDC-authenticated by Cloud Run IAM).
Fetches the unit's own listing page politely, classifies it (classify.py), and appends to BigQuery:
freshness_results (staging, MERGEd into units by inventory-export), unit_events, unit_facts.
Response codes drive Cloud Tasks: 200 = done (incl. no-change outcomes); 429/503 = retry with the queue's backoff."""
import json, os, time, threading, logging
from urllib.parse import urlparse
from urllib import robotparser
import requests
import rv_country
from recheck import parse_generic as rv_html
from flask import Flask, request
from google.cloud import bigquery, storage
from common import T, BUCKET, now, iso, iso_ms, h
from classify import classify_page, UA, BOT
import sleeps as SL

logging.basicConfig(level=logging.INFO)
app = Flask(__name__)
bq = bigquery.Client()
gcs = storage.Client().bucket(BUCKET)
_local = threading.local()
def sess():
    if not hasattr(_local, 's'):
        s = requests.Session(); s.headers.update({"User-Agent": UA, "Accept-Encoding": "gzip, deflate", "Accept": "text/html,application/xhtml+xml"})
        _local.s = s
    return _local.s
_lock = threading.Lock(); _robots = {}; _walled = {}; _last = {}
DELAY = float(os.environ.get('HOST_DELAY', '1.6'))  # start-to-start per host within an instance (queues also rate-limit)
MAX_BYTES = 3_000_000
def J(x): return json.dumps(x)

def robots_ok(host, url):
    with _lock:
        e = _robots.get(host)
    if not e or e[0] < time.time() - 6 * 3600:
        rp = robotparser.RobotFileParser()
        try:
            r = sess().get(f'https://{host}/robots.txt', timeout=(10, 20))
            if r.status_code == 200 and not BOT.search(r.text): rp.parse(r.text.splitlines())
            elif r.status_code in (401, 403): rp.parse(["User-agent: *", "Disallow: /"])
            else: rp.parse([])
        except Exception: rp.parse([])
        e = (time.time(), rp)
        with _lock: _robots[host] = e
    return e[1].can_fetch(UA, url) and e[1].can_fetch('*', url)

def wall_marker(host, day): return gcs.blob(f'state/walled/{day}/{host}')
def is_walled(host, day):
    with _lock:
        e = _walled.get(host)
    if e and e[0] > time.time() - 60: return e[1]
    try: w = wall_marker(host, day).exists()
    except Exception: w = False
    with _lock: _walled[host] = (time.time(), w)
    return w
def set_walled(host, day, detail):
    with _lock: _walled[host] = (time.time(), True)
    try: wall_marker(host, day).upload_from_string(detail[:500])
    except Exception as ex: logging.warning('wall marker failed %s %s', host, ex)

def slot(host):
    while True:
        with _lock:
            w = _last.get(host, 0) + DELAY - time.time()
            if w <= 0: _last[host] = time.time(); return
        time.sleep(min(w, 2))

def insert(table, rows, ids):
    if not rows: return
    errs = bq.insert_rows_json(T(table), rows, row_ids=ids)
    if errs: raise RuntimeError(f'{table} insert errors: {errs[:3]}')

def record(t, out, checked, http=None, final=None):
    uid = t['unitId']; run = t.get('runId'); ts = iso(checked)
    base = f"{uid}|{run}"
    res = out['result']; new = out.get('newStatus'); prev = t.get('prevStatus')
    pf = None
    if out.get('price') is not None:
        pf = {'value': out['price'], 'source': 'dealer_listing', 'confidence': 'high',
              'note': f"Dealer's current price on the unit's own listing page (read {checked.date().isoformat()}); not MSRP.",
              'sourceUrl': final or t['url'], 'observedAt': iso_ms(checked)}
    insert('freshness_results', [{'unitId': uid, 'runId': run, 'checkedAt': ts, 'host': t['host'], 'listingUrl': t['url'], 'finalUrl': final,
            'httpStatus': http, 'result': res, 'newStatus': new, 'statusReason': out.get('reason'), 'identity': out.get('identity'),
            'priceFact': json.dumps(pf) if pf else None, 'detail': (out.get('detail') or '')[:500] or None}], [base + '|fr'])
    ev = {'live': 'seen', 'gone': 'gone_404', 'sold': 'sold', 'sale_pending': 'sale_pending', 'on_order': 'on_order', 'price_held': 'price_held',
          'unconfirmed': 'unconfirmed', 'bot_wall': 'bot_wall', 'skipped_bot_wall': 'skipped_bot_wall',
          'robots_disallowed': 'robots_disallowed', 'fetch_error': 'fetch_error'}.get(res, res)
    events = [{'eventId': h(base + '|' + ev, 32), 'unitId': uid, 'eventType': ev, 'observedAt': ts, 'runId': run, 'listingUrl': t['url'], 'finalUrl': final,
               'httpStatus': http, 'oldValue': J({'status': prev}) if prev else None, 'newValue': J({'status': new}) if new else None, 'detail': (out.get('detail') or '')[:500] or None}]
    if res == 'live' and prev and prev != 'active':
        events.append({'eventId': h(base + '|back', 32), 'unitId': uid, 'eventType': 'back', 'observedAt': ts, 'runId': run, 'listingUrl': t['url'], 'finalUrl': final,
                       'httpStatus': http, 'oldValue': J({'status': prev}), 'newValue': J({'status': 'active'}), 'detail': None})
    if pf and t.get('prevPrice') is not None and float(t['prevPrice']) != float(pf['value']):
        events.append({'eventId': h(base + '|price', 32), 'unitId': uid, 'eventType': 'price_change', 'observedAt': ts, 'runId': run, 'listingUrl': t['url'], 'finalUrl': final,
                       'httpStatus': http, 'oldValue': J({'priceUsd': t['prevPrice']}), 'newValue': J({'priceUsd': pf['value']}), 'detail': out.get('priceRule')})
    insert('unit_events', events, [e['eventId'] for e in events])
    facts = []
    src_url = final or t['url']
    if res == 'live':
        for fld in ('provenance.lastSeenAt', 'provenance.verifiedAt'):
            facts.append({'unitId': uid, 'field': fld, 'value': J(ts), 'source': 'dealer_listing', 'confidence': 'high', 'sourceUrl': src_url,
                          'observedAt': ts, 'note': "unit's own listing page read and live (freshness-checker)", 'runId': run, 'insertedAt': ts})
    if new:
        facts.append({'unitId': uid, 'field': 'inventory.status', 'value': J(new), 'source': 'dealer_listing', 'confidence': 'high', 'sourceUrl': src_url,
                      'observedAt': ts, 'note': f"{out.get('reason')}: {(out.get('detail') or '')[:200]}", 'runId': run, 'insertedAt': ts})
    if pf:
        facts.append({'unitId': uid, 'field': 'priceUsd', 'value': J(pf['value']), 'source': 'dealer_listing', 'confidence': 'high', 'sourceUrl': src_url,
                      'observedAt': ts, 'note': out.get('priceRule'), 'runId': run, 'insertedAt': ts})
    if res == 'live' and out.get('rvLot'):
        facts.append({'unitId': uid, 'field': 'dealer.rvCountryLot', 'value': J(out['rvLot']),
                      'source': 'dealer_listing', 'confidence': 'high', 'sourceUrl': src_url,
                      'observedAt': ts, 'note': 'Stock-matched RV Country detail header',
                      'runId': run, 'insertedAt': ts})
    sl = out.get('sleeps')
    if sl:   # unit had no sleeps: the page the checker already fetched states it (JSON-LD or labeled spec row)
        facts.append({'unitId': uid, 'field': 'sleeps', 'value': J(sl['value']), 'source': 'dealer_listing',
                      'confidence': 'medium' if sl['method'] == 'text_conflict' else 'high', 'sourceUrl': src_url, 'observedAt': ts,
                      'note': J({'quote': sl['quote'], 'method': sl['method'], 'min': sl.get('min'), 'max': sl.get('max')}), 'runId': run, 'insertedAt': ts})
    insert('unit_facts', facts, [f"{base}|{f['field']}" for f in facts])

@app.post('/check')
def check():
    t = request.get_json(force=True)
    url = t['url']; host = t.get('host') or urlparse(url).netloc.lower(); t['host'] = host
    day = t.get('runDay') or now().strftime('%Y%m%d')
    attempt = int(request.headers.get('X-CloudTasks-TaskRetryCount', '0'))
    last_try = attempt >= int(os.environ.get('MAX_ATTEMPTS', '4')) - 1
    if is_walled(host, day):
        # Record the skip so lastCheckedAt is set. Do not fetch the dealer again today.
        record(t, {'result': 'skipped_bot_wall', 'detail': 'host already hit a bot wall this run; not fetched'}, now())
        return {'result': 'skipped_bot_wall'}, 200
    if not robots_ok(host, url):
        record(t, {'result': 'robots_disallowed', 'detail': 'robots.txt disallows our UA or *'}, now()); return {'result': 'robots_disallowed'}, 200
    slot(host)
    checked = now()
    try:
        r = sess().get(url, timeout=(15, 40), allow_redirects=True, stream=True)
        raw = r.raw.read(MAX_BYTES, decode_content=True); r.close()
        body = raw.decode(r.encoding or 'utf-8', errors='replace'); http = r.status_code; final = r.url
    except Exception as ex:
        if not last_try: return {'result': 'retry', 'error': str(ex)[:200]}, 503
        record(t, {'result': 'fetch_error', 'detail': str(ex)[:300]}, checked); return {'result': 'fetch_error'}, 200
    if http == 429:
        if not last_try: return {'result': 'retry_429'}, 429
        set_walled(host, day, f'429 after retries at {url}')
        record(t, {'result': 'bot_wall', 'detail': 'HTTP 429 after backoff'}, checked, http, final); return {'result': 'bot_wall'}, 200
    if http >= 500 and not last_try:
        return {'result': 'retry_5xx', 'http': http}, 503
    out = classify_page({'vin': t.get('vin'), 'stockNumber': t.get('stockNumber'), 'year': t.get('year'), 'make': t.get('make'), 'price': t.get('prevPrice')},
                        body, http, listing_url=url, final_url=final)
    if http == 200 and out['result'] == 'live' and urlparse(final).hostname in rv_country.HOSTS:
        visible = rv_html.txt(rv_html.strip_blocks(body[:600000]))
        out['rvLot'] = rv_country.lot_for_stock(visible, t.get('stockNumber'), final)
    if t.get('needSleeps') and http == 200 and out['result'] in ('live', 'sale_pending', 'on_order', 'price_held', 'unconfirmed') and out.get('identity'):
        try: out['sleeps'] = SL.extract(body)
        except Exception as ex: logging.warning('sleeps extract failed %s %s', url, ex)
    if out['result'] == 'bot_wall':
        set_walled(host, day, f"{out.get('detail')} at {url}")
        logging.warning('STOP host %s: bot wall/403 at %s', host, url)
    record(t, out, checked, http, final)
    return {'result': out['result'], 'http': http}, 200

@app.get('/healthz')
def healthz(): return {'ok': True}
