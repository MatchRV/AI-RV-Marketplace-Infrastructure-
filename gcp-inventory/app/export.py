"""inventory-export (Cloud Run job): 1) MERGE new freshness_results into units; 2) write
gs://<bucket>/exports/inventory.snapshot.json.gz in exactly the repo snapshot shape
({schemaVersion, builtAt, datasetNote, stats, units:[CanonicalUnit...]}, ascii, compact separators, gzip -9),
containing units with status active or unverifiable (sold / gone / held are left out, as the repo re-check does);
3) round-trip validate the written file (unit count, ids, per-unit key sets, header keys) before publishing.
Env: SKIP_MERGE=1, OUT_LOCAL=<path> (write locally, no upload), BUILT_AT=<iso> (override)."""
import json, gzip, os, sys, hashlib, datetime as D, collections as C, tempfile
import rv_country
from google.cloud import bigquery, storage
from common import T, BUCKET, now, iso, iso_ms
bq = bigquery.Client(); started = now()
RUN = 'export-' + started.strftime('%Y%m%dT%H%M%SZ')
NOTE_SUFFIX = (" Since 2026-11-17 the inventory store is kept on Google Cloud (BigQuery inventory.*): each unit's own listing page is re-read"
               " daily by freshness-checker with the same rules; lastSeen/verifiedAt are refreshed where the unit is live, sold / gone (404/410)"
               " units are removed, sale-pending / on-order / price-unverified units held. Units without a listing URL are kept as unverifiable. From 2026-11-17 a discovery stage adds new units read from dealers\' own listing pages (sitemaps), with the same admission rules.")
# Prefer a decisive result (live/gone/sold/held) over a newer unconfirmed or bot-wall
# row in the same 4-day window, so a redirect-to-search 'unconfirmed' cannot hide a 'gone'.
DECISIVE = "('live','gone','sold','sale_pending','on_order','price_held')"
MERGE = f"""MERGE `{T('units')}` u USING (
  SELECT * FROM `{T('freshness_results')}` WHERE checkedAt > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 4 DAY)
  QUALIFY ROW_NUMBER() OVER (PARTITION BY unitId ORDER BY IF(result IN {DECISIVE}, 0, 1), checkedAt DESC) = 1) f
ON u.unitId = f.unitId AND (
  u.lastCheckedAt IS NULL OR f.checkedAt > u.lastCheckedAt
  OR (f.result IN {DECISIVE} AND IFNULL(u.lastCheckResult, '') NOT IN {DECISIVE}))
WHEN MATCHED THEN UPDATE SET
  lastCheckedAt = f.checkedAt, lastCheckResult = f.result, lastCheckRunId = f.runId,
  status = COALESCE(f.newStatus, u.status),
  statusReason = IF(f.newStatus IS NULL, u.statusReason, f.statusReason),
  statusChangedAt = IF(f.newStatus IS NOT NULL AND f.newStatus != u.status, f.checkedAt, u.statusChangedAt),
  lastSeenAt = IF(f.result = 'live', f.checkedAt, u.lastSeenAt),
  verifiedAt = IF(f.result = 'live', f.checkedAt, u.verifiedAt),
  verifiedVia = IF(f.result = 'live', 'recheck', u.verifiedVia),
  lastSeenBasis = IF(f.result = 'live', 'dealer_page_verified', u.lastSeenBasis),
  listingUrl = IF(f.result = 'live' AND f.finalUrl IS NOT NULL, f.finalUrl, u.listingUrl),
  listingHost = IF(f.result = 'live' AND f.finalUrl IS NOT NULL, LOWER(NET.HOST(f.finalUrl)), u.listingHost),
  priceFact = IF(f.priceFact IS NOT NULL, f.priceFact, u.priceFact),
  priceUsd = IF(f.priceFact IS NOT NULL, CAST(JSON_VALUE(f.priceFact, '$.value') AS FLOAT64), u.priceUsd),
  updatedAt = CURRENT_TIMESTAMP()"""
import relist
REVIVE = relist.revive_sql(T)      # re-listed retired (gone/sold) units come back in place as active / 'relisted'
PROMOTE = relist.promote_sql(T)    # brand-new units (unchanged)
merged = None; promoted = None; revived = None
coverage = None
if os.environ.get('SKIP_MERGE') != '1':
    j = bq.query(REVIVE); j.result(); revived = j.num_dml_affected_rows
    print('revived re-listed units', revived, flush=True)
    bad = list(bq.query(relist.doc_id_mismatch_sql(T)).result())[0].n
    if bad: print(f'WARNING {bad} relisted rows have doc.id != unitId', flush=True)
    j = bq.query(PROMOTE); j.result(); promoted = j.num_dml_affected_rows
    print('promoted discovered units', promoted, flush=True)
    j = bq.query(MERGE); j.result(); merged = j.num_dml_affected_rows
    print('merged rows', merged, flush=True)
# Read-only coverage: units that stayed unchecked or unverified past the 30-day window.
cov_rows = list(bq.query(f"""
SELECT
  COUNTIF(status IN ('active','held') AND listingUrl IS NOT NULL AND lastCheckedAt IS NULL) AS neverChecked,
  COUNTIF(status IN ('active','held') AND listingUrl IS NOT NULL AND lastCheckedAt < TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY)) AS checkOlderThan30d,
  COUNTIF(status IN ('active','held') AND listingUrl IS NOT NULL AND lastCheckResult IN ('bot_wall','skipped_bot_wall')
          AND (lastSeenAt IS NULL OR lastSeenAt < TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY))) AS walledPastWindow,
  COUNTIF(status IN ('active','held') AND listingUrl IS NOT NULL AND lastCheckResult IN ('bot_wall','skipped_bot_wall')) AS walledUnverified,
  COUNT(DISTINCT IF(lastCheckResult IN ('bot_wall','skipped_bot_wall')
                    AND lastCheckedAt > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 7 DAY), listingHost, NULL)) AS walledHosts
FROM `{T('units')}`
""").result())
walled_hosts = [r.listingHost for r in bq.query(f"""
SELECT DISTINCT listingHost FROM `{T('units')}`
WHERE status IN ('active','held') AND lastCheckResult IN ('bot_wall','skipped_bot_wall')
  AND lastCheckedAt > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 7 DAY)
ORDER BY 1
""").result()]
c0 = cov_rows[0]
coverage = {
    'neverChecked': int(c0.neverChecked or 0),
    'checkOlderThan30d': int(c0.checkOlderThan30d or 0),
    'walledPastWindow': int(c0.walledPastWindow or 0),
    'walledUnverified': int(c0.walledUnverified or 0),
    'walledHosts': walled_hosts,
    'walledHostCount': len(walled_hosts),
    'freshnessWindowDays': 30,
}
print('freshness coverage', json.dumps({k: coverage[k] for k in coverage if k != 'walledHosts'}), flush=True)
if coverage['neverChecked'] or coverage['checkOlderThan30d'] or coverage['walledPastWindow']:
    print('WARNING units unchecked or unverified past the 30-day freshness window', flush=True)
sleeps_stats = None
if os.environ.get('SLEEPS_RESOLVE', '1') == '1':   # rebuild inventory.sleeps_resolved (manufacturer > corroborated brochure > dealer page > sibling)
    try:
        import sleeps_resolve; sleeps_stats = sleeps_resolve.run(bq)
    except Exception as ex:
        print('WARNING sleeps-resolve failed; using the previous sleeps_resolved table:', repr(ex)[:500], flush=True); sleeps_stats = {'error': repr(ex)[:300]}
def ms(x): return iso_ms(D.datetime.fromisoformat(x.replace('Z', '+00:00'))) if x else None
def overlay_sleeps(u, s):
    """sleeps Fact from the resolver; additive optional fields: dealerSleeps, sleepsNeedsDealerConfirmation, sleepsRange."""
    if s.get('value') is not None:
        f = {'value': s['value'], 'source': s['factSource'], 'confidence': s['confidence'], 'note': s['note']}
        if s.get('sourceUrl'): f['sourceUrl'] = s['sourceUrl']
        if s.get('observedAt'): f['observedAt'] = ms(s['observedAt'])
        u['sleeps'] = f
        if s.get('sleepsMin') and s.get('sleepsMax'): u['sleepsRange'] = {'min': s['sleepsMin'], 'max': s['sleepsMax']}
    if s.get('conflict') and s.get('dealerValue') is not None:
        d = {'value': s['dealerValue'], 'source': 'dealer_listing', 'confidence': s.get('dealerConfidence') or 'medium',
             'note': "Dealer-stated on the listing page" + (f": \"{s['dealerQuote']}\"" if s.get('dealerQuote') else '') + f"; differs from the {s['tier'].replace('_', ' ')} value used for sleeps ({s['value']})."}
        if s.get('dealerSourceUrl'): d['sourceUrl'] = s['dealerSourceUrl']
        if s.get('dealerObservedAt'): d['observedAt'] = ms(s['dealerObservedAt'])
        u['dealerSleeps'] = d
    if s.get('needsDealerConfirmation'): u['sleepsNeedsDealerConfirmation'] = True
meta = list(bq.query(f"SELECT header FROM `{T('snapshot_meta')}` WHERE id='source'").result())[0]
src_hdr = json.loads(meta.header)
rows = bq.query(f"""SELECT unitId, doc, status, lastSeenAt, verifiedAt, verifiedVia, lastSeenBasis, listingUrl, priceFact, TO_JSON_STRING(s) AS sr, lotFact
  FROM `{T('units')}` LEFT JOIN `{T('sleeps_resolved')}` s USING (unitId)
  LEFT JOIN (
    SELECT unitId, TO_JSON_STRING(value) AS lotFact
    FROM `{T('unit_facts')}`
    WHERE field = 'dealer.rvCountryLot'
      AND observedAt >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 4 DAY)
    QUALIFY ROW_NUMBER() OVER (PARTITION BY unitId ORDER BY observedAt DESC, insertedAt DESC) = 1
  ) USING (unitId)
  WHERE status IN ('active','unverifiable') ORDER BY seedOrder NULLS LAST, unitId""").result(page_size=20000)
built = os.environ.get('BUILT_AT') or iso_ms(started)
builtdt = D.datetime.fromisoformat(built.replace('Z', '+00:00'))
tmp = os.environ.get('OUT_LOCAL') or os.path.join(tempfile.gettempdir(), 'inventory.snapshot.json.gz')
stats = dict(src_hdr['stats']); keys = {}; vins = []; wl = ws = 0; ls = []; n = 0; overlaid = 0; status_ct = C.Counter(); tier_ct = C.Counter()
units_tmp = tmp + '.units'
with open(units_tmp, 'wb') as uf:
    for r in rows:
        u = json.loads(r.doc); status_ct[r.status] += 1
        if r.verifiedVia == 'recheck' and r.verifiedAt is not None:
            p = u['provenance']; p['lastSeenAt'] = iso_ms(r.lastSeenAt); p['listingUrl'] = r.listingUrl
            p['lastSeenBasis'] = r.lastSeenBasis or 'dealer_page_verified'; p['verifiedAt'] = iso_ms(r.verifiedAt); p['verifiedVia'] = 'recheck'
            overlaid += 1
        if r.priceFact: u['priceUsd'] = json.loads(r.priceFact)
        rv_country.apply_lot(u, r.lotFact)
        if r.sr and r.sr != 'null':
            sj = json.loads(r.sr); overlay_sleeps(u, sj); tier_ct[sj.get('tier') or 'none'] += 1
        keys[u['id']] = tuple(sorted(u.keys()))
        if u.get('vin'): vins.append(u['vin'])
        wl += (u.get('lengthFt') or {}).get('value') is not None; ws += (u.get('sleeps') or {}).get('value') is not None
        ls.append(u['provenance']['lastSeenAt'])
        uf.write((b',' if n else b'') + json.dumps(u, ensure_ascii=True, separators=(',', ':')).encode('ascii')); n += 1
stats['units'] = n; stats['uniqueVins'] = len(vins)  # build-harvest-snapshot.ts: units.filter(u => u.vin).length; stats['withLength'] = wl; stats['withSleeps'] = ws
if ls: stats['lastSeenRange'] = {'oldest': min(ls), 'newest': max(ls)}
def within(d): return sum(1 for x in ls if (builtdt - D.datetime.fromisoformat(x.replace('Z', '+00:00'))).total_seconds() <= d * 86400)
if 'seenWithinDaysOfBuiltAt' in stats: stats['seenWithinDaysOfBuiltAt'] = {k: within(int(k[:-1])) for k in stats['seenWithinDaysOfBuiltAt']}
note = src_hdr['datasetNote'] if os.environ.get('KEEP_NOTE') == '1' else src_hdr['datasetNote'] + NOTE_SUFFIX
hdr = {'schemaVersion': src_hdr['schemaVersion'], 'builtAt': built, 'datasetNote': note, 'stats': stats, 'units': []}
hj = json.dumps(hdr, ensure_ascii=True, separators=(',', ':'))
with gzip.open(tmp, 'wb', compresslevel=9) as f, open(units_tmp, 'rb') as uf:
    f.write(hj[:-2].encode('ascii'))
    while True:
        b = uf.read(1 << 22)
        if not b: break
        f.write(b)
    f.write(b']}')
os.remove(units_tmp)
# round-trip validation of the written file
back = json.load(gzip.open(tmp))
errs = []
if list(back.keys()) != [k for k in src_hdr.keys() if k != 'units'] + ['units']: errs.append(f'header keys {list(back.keys())} != source {list(src_hdr.keys())}')
if len(back['units']) != n or back['stats']['units'] != n: errs.append(f"unit count {len(back['units'])} != written {n}")
seen = set()
for u in back['units']:
    if u['id'] in seen: errs.append('duplicate id ' + u['id'])
    seen.add(u['id'])
    if tuple(sorted(u.keys())) != keys.get(u['id']): errs.append('keys differ ' + u['id'])
    if len(errs) > 20: break
if seen != set(keys): errs.append('id set differs')
del back
sha = hashlib.sha256(open(tmp, 'rb').read()).hexdigest(); size = os.path.getsize(tmp)
result = {'runId': RUN, 'units': n, 'statusCounts': dict(status_ct), 'overlaidFromRecheck': overlaid, 'mergedRows': merged, 'promotedDiscovered': promoted, 'revivedRelisted': revived,
          'sleepsTiers': dict(tier_ct), 'sleepsResolve': sleeps_stats, 'builtAt': built, 'bytes': size, 'sha256': sha, 'errors': errs[:20],
          'freshnessCoverage': coverage}
print(json.dumps(result), flush=True)
if not os.environ.get('OUT_LOCAL'):
    b = storage.Client().bucket(BUCKET)
    if not errs:
        b.blob('exports/inventory.snapshot.json.gz').upload_from_filename(tmp, content_type='application/gzip')
        b.blob(f"exports/history/inventory.snapshot.{started.strftime('%Y%m%dT%H%M%SZ')}.json.gz").upload_from_filename(tmp, content_type='application/gzip')
        b.blob('exports/inventory.snapshot.manifest.json').upload_from_string(json.dumps(result, indent=1), content_type='application/json')
        if coverage is not None:
            b.blob('exports/freshness-coverage.json').upload_from_string(json.dumps(coverage, indent=1), content_type='application/json')
    bq.insert_rows_json(T('runs'), [{'runId': RUN, 'kind': 'export', 'startedAt': iso(started), 'finishedAt': iso(now()),
                                     'status': 'ok' if not errs else 'validation_failed', 'stats': json.dumps(result), 'note': None}])
if errs: sys.exit(2)
