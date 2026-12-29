"""sleeps-resolve: one `sleeps` Fact per unit from every known source, written to inventory.sleeps_resolved (rebuilt each run)
and new evidence appended to unit_facts. Run by inventory-export before it writes the snapshot (or standalone: python sleeps_resolve.py).

Precedence (RULE: when a dealer and the manufacturer disagree, `sleeps` is the manufacturer's "up to" number):
  1 manufacturer site   inventory.mfr_specs, same model year + exact floorplan + series named in the unit's model/title   high
  2 brochure            enrich_fills (source='brochure'), same model year + exact floorplan, corroborated by a 2nd source   high
  3 dealer page         the unit's own listing (JSON-LD / labeled spec row; unit_facts dealer_listing, else the stored value)
  4 brochure, alone     same year + exact floorplan but nothing else agrees yet                                          medium
  5 sibling inference   same year/make/model/floorplan, >=3 dealer listings, >=80% agree                                 low, needs dealer confirmation
  else null (never a default).
The dealer-stated value is kept as `dealerSleeps` (with its quote and URL) whenever it differs from the value used."""
import os, re, json, collections as C
from google.cloud import bigquery
from common import T, now, iso
import sleeps as SL
ALIASES = {'forestriverrv': 'forestriver', 'keystonerv': 'keystone', 'coachmenrv': 'coachmen', 'dutchmenrv': 'dutchmen', 'primetimerv': 'primetime',
           'kzrv': 'kz', 'venturerv': 'venture', 'thor': 'thormotorcoach', 'tiffin': 'tiffinmotorhomes', 'entegra': 'entegracoach', 'granddesignrv': 'granddesign',
           'heartlandrv': 'heartland', 'jaycorv': 'jayco', 'winnebagoindustries': 'winnebago', 'winnebagoindustriestowables': 'winnebago', 'crossroadsrv': 'crossroads'}
MAKER = {'jayco': 'jayco', 'keystone': 'keystone', 'granddesign': 'granddesign', 'winnebago': 'winnebago', 'thormotorcoach': 'thor'}
def mk(m): m = re.sub(r'[^a-z]', '', (m or '').lower()); return ALIASES.get(m, m)
def md(s): return re.sub(r'[^a-z0-9]', '', (s or '').lower())
def suspicious(rv, length, v):
    if v is None: return None
    if rv in ('travel_trailer', 'fifth_wheel') and length is not None and length >= 28 and v <= 2: return f'{rv} {length:g} ft listed as sleeping {v}'
    if rv in ('travel_trailer', 'toy_hauler') and v == 1: return f'{rv} listed as sleeping 1'
    return None
SCHEMA = [bigquery.SchemaField(n, t) for n, t in [('unitId', 'STRING'), ('value', 'INT64'), ('sleepsMin', 'INT64'), ('sleepsMax', 'INT64'), ('tier', 'STRING'),
          ('factSource', 'STRING'), ('confidence', 'STRING'), ('sourceUrl', 'STRING'), ('observedAt', 'TIMESTAMP'), ('note', 'STRING'), ('quote', 'STRING'),
          ('dealerValue', 'INT64'), ('dealerConfidence', 'STRING'), ('dealerSourceUrl', 'STRING'), ('dealerQuote', 'STRING'), ('dealerObservedAt', 'TIMESTAMP'),
          ('mfrValue', 'INT64'), ('brochureValue', 'INT64'), ('siblingValue', 'INT64'), ('conflict', 'BOOL'), ('needsDealerConfirmation', 'BOOL'),
          ('flag', 'STRING'), ('corroboratedBy', 'STRING'), ('runId', 'STRING'), ('resolvedAt', 'TIMESTAMP')]]

def run(bq=None, run_id=None):
    bq = bq or bigquery.Client(); started = now(); RUN = run_id or 'sleeps-' + started.strftime('%Y%m%dT%H%M%SZ')
    q = lambda s: bq.query(s).result(page_size=50000)
    units = list(q(f"""SELECT unitId, year, make, model, title, floorplanCode, rvType, status, listingUrl,
        SAFE_CAST(JSON_VALUE(doc,'$.lengthFt.value') AS FLOAT64) lengthFt,
        SAFE_CAST(JSON_VALUE(doc,'$.sleeps.value') AS FLOAT64) dsv, JSON_VALUE(doc,'$.sleeps.source') dss, JSON_VALUE(doc,'$.sleeps.confidence') dsc,
        JSON_VALUE(doc,'$.sleeps.sourceUrl') dsu, JSON_VALUE(doc,'$.sleeps.note') dsn, JSON_VALUE(doc,'$.sleeps.observedAt') dso,
        JSON_VALUE(doc,'$.provenance.lastSeenAt') seen FROM `{T('units')}`"""))
    # dealer page facts (unitbuild at harvest, freshness-checker when the unit had none); latest per unit
    dfact = {r.unitId: r for r in q(f"""SELECT unitId, SAFE_CAST(JSON_VALUE(value) AS INT64) v, confidence, sourceUrl, observedAt, note FROM `{T('unit_facts')}`
        WHERE field = 'sleeps' AND source = 'dealer_listing' QUALIFY ROW_NUMBER() OVER (PARTITION BY unitId ORDER BY observedAt DESC) = 1""")}
    mfr = C.defaultdict(list)
    for r in q(f"""SELECT * FROM `{T('mfr_specs')}` WHERE year IS NOT NULL QUALIFY ROW_NUMBER() OVER (PARTITION BY sourceUrl ORDER BY fetchedAt DESC) = 1"""):
        mfr[(r.maker, r.year, r.fpNorm)].append(r)
    bro = {r.unitId: r for r in q(f"""SELECT unitId, CAST(value AS INT64) v, sourceUrl, createdAt, brochureSlug, floorplan FROM `{T('enrich_fills')}`
        WHERE field = 'sleeps' AND yearDelta = 0 AND matchedFrom = 'exact' AND value BETWEEN 1 AND 14
        QUALIFY ROW_NUMBER() OVER (PARTITION BY unitId ORDER BY createdAt DESC) = 1""")}
    # per unit: floorplan + dealer-stated value
    info = {}
    for u in units:
        fp = SL.fp_norm(u.floorplanCode) or SL.fp_norm(SL.floorplan_code(u.model, u.title))
        d = None; f = dfact.get(u.unitId)
        if f is not None and f.v:
            try: nj = json.loads(f.note or '{}')
            except Exception: nj = {}
            d = dict(v=f.v, conf=f.confidence, url=f.sourceUrl, quote=nj.get('quote'), min=nj.get('min'), max=nj.get('max'), at=f.observedAt)
        elif u.dsv and u.dss in ('dealer_listing', 'derived_text'):
            d = dict(v=int(u.dsv), conf=u.dsc, url=u.dsu or u.listingUrl, quote=None, min=None, max=None, at=u.dso or u.seen)
        info[u.unitId] = (fp, d)
    # sibling consensus over dealer-stated values
    grp = C.defaultdict(C.Counter)
    for u in units:
        fp, d = info[u.unitId]
        if fp and d and u.year: grp[(u.year, mk(u.make), md(u.model), fp)][d['v']] += 1
    def sibling(u, fp):
        c = grp.get((u.year, mk(u.make), md(u.model), fp)) if fp and u.year else None
        if not c: return None
        n = sum(c.values()); v, k = c.most_common(1)[0]
        return (v, k, n) if n >= 3 and k / n >= 0.8 else None
    def mfr_match(u, fp):
        m = MAKER.get(mk(u.make))
        if not m or not fp or not u.year: return None
        cands = mfr.get((m, int(u.year), fp)) or []
        hay = md(f'{u.model} {u.title}')
        ok = [r for r in cands if md(r.series) and md(r.series) in hay]
        if not ok: return None
        best = max(len(md(r.series)) for r in ok); ok = [r for r in ok if len(md(r.series)) == best]
        if len({r.sleepsMax for r in ok}) > 1: return None      # same code, same series length, different values: don't guess
        return ok[0]
    out = []; st = C.Counter(); ts = iso(started)
    for u in units:
        fp, d = info[u.unitId]; m = mfr_match(u, fp); b = bro.get(u.unitId); s = sibling(u, fp)
        dv = d['v'] if d else None; bv = b.v if b else None; sv = s[0] if s else None; mv = m.sleepsMax if m else None
        r = dict(unitId=u.unitId, dealerValue=dv, mfrValue=mv, brochureValue=bv, siblingValue=sv, runId=RUN, resolvedAt=ts, conflict=False,
                 needsDealerConfirmation=False, flag=None, corroboratedBy=None, value=None, tier=None, sleepsMin=None, sleepsMax=None,
                 factSource=None, confidence=None, sourceUrl=None, observedAt=None, note=None, quote=None)
        if d: r.update(dealerConfidence=d['conf'], dealerSourceUrl=d['url'], dealerQuote=d['quote'], dealerObservedAt=str(d['at']) if d['at'] else None)
        agree = lambda v: [n for n, x in (('dealer page', dv), ('brochure', bv), ('sibling listings', sv), ('manufacturer site', mv)) if x is not None and x == v]
        if m is not None:
            others = [x for x in agree(mv) if x != 'manufacturer site']
            r.update(value=mv, sleepsMin=m.sleepsMin, sleepsMax=mv if m.sleepsMin else None, tier='manufacturer_site', factSource='manufacturer_spec', confidence='high',
                     sourceUrl=m.sourceUrl, observedAt=str(m.fetchedAt), quote=m.quote, corroboratedBy=','.join(others) or None,
                     note=f"Manufacturer's published sleeping capacity for the {m.year} {m.series.replace('-', ' ').title()} {m.floorplan}: \"{m.quote}\" (\"up to\" value).")
        elif b is not None and [x for x in agree(bv) if x != 'brochure']:
            others = [x for x in agree(bv) if x != 'brochure']
            r.update(value=bv, tier='brochure', factSource='manufacturer_spec', confidence='high', sourceUrl=b.sourceUrl, observedAt=str(b.createdAt),
                     corroboratedBy=','.join(others), note=f"Manufacturer brochure for this model year, floorplan {b.floorplan} (\"up to\" value); agrees with {', '.join(others)}.")
        elif d is not None:
            r.update(value=dv, sleepsMin=d['min'] if d['min'] and d['max'] else None, sleepsMax=d['max'] if d['min'] and d['max'] else None, tier='dealer_page',
                     factSource='dealer_listing', confidence=d['conf'] or 'medium', sourceUrl=d['url'], observedAt=str(d['at']) if d['at'] else None, quote=d['quote'],
                     corroboratedBy=','.join(x for x in agree(dv) if x != 'dealer page') or None,
                     note="Stated on the dealer's listing page" + (f': "{d["quote"]}"' if d['quote'] else '') + '.')
            if bv is not None and bv != dv: r['note'] += f' A same-year brochure lists {bv} (not yet corroborated).'
        elif b is not None:
            r.update(value=bv, tier='brochure_uncorroborated', factSource='manufacturer_spec', confidence='medium', sourceUrl=b.sourceUrl, observedAt=str(b.createdAt),
                     note=f"Manufacturer brochure for this model year, floorplan {b.floorplan} (\"up to\" value); not yet corroborated by a second source.")
        elif s is not None:
            r.update(value=sv, tier='sibling_inference', factSource='computed', confidence='low', needsDealerConfirmation=True,
                     note=f"Inferred: {s[1]} of {s[2]} dealer listings of the same {u.year} {u.make} {u.model} {fp} state {sv}. Needs dealer confirmation.")
        if r['value'] is not None and dv is not None and dv != r['value']:
            r['conflict'] = True; st['conflict_' + r['tier']] += 1
            r['note'] += f' The dealer listing states {dv}' + (f' ("{d["quote"]}")' if d.get('quote') else '') + '; the manufacturer value is used.'
            if dv > r['value'] or abs(dv - r['value']) >= 3:    # dealer claims more than the maker's "up to", or a large gap: confirm
                r['needsDealerConfirmation'] = True; r['flag'] = f'dealer {dv} vs {r["tier"]} {r["value"]}'
        sus = suspicious(u.rvType, u.lengthFt, dv)
        if sus:
            st['suspicious_dealer_values'] += 1
            if r['tier'] == 'dealer_page': r['needsDealerConfirmation'] = True; r['flag'] = 'suspicious: ' + sus; r['note'] += f' Flagged: {sus}; needs dealer confirmation.'
            else: st['suspicious_replaced_by_' + r['tier']] += 1
        st['tier_' + (r['tier'] or 'none')] += 1; st['flagged'] += r['needsDealerConfirmation']
        out.append(r)
    cfg = bigquery.LoadJobConfig(write_disposition='WRITE_TRUNCATE', schema=SCHEMA, source_format=bigquery.SourceFormat.NEWLINE_DELIMITED_JSON)
    bq.load_table_from_json(out, T('sleeps_resolved'), job_config=cfg).result()
    # new evidence -> unit_facts (sleeps only; explicit column list; one row per unit/source/value)
    if os.environ.get('SKIP_FACTS') == '1': st['factsInserted'] = 'skipped'
    else:
     j = bq.query(f"""INSERT INTO `{T('unit_facts')}` (unitId, field, value, source, confidence, sourceUrl, observedAt, note, runId, insertedAt)
      SELECT s.unitId, 'sleeps', TO_JSON(s.value), x.src, s.confidence, s.sourceUrl, COALESCE(s.observedAt, CURRENT_TIMESTAMP()), s.note, s.runId, CURRENT_TIMESTAMP()
      FROM `{T('sleeps_resolved')}` s JOIN UNNEST([STRUCT('manufacturer_site' AS tier, 'manufacturer_spec' AS src), ('brochure', 'brochure'),
           ('brochure_uncorroborated', 'brochure'), ('sibling_inference', 'computed')]) x ON x.tier = s.tier
      WHERE NOT EXISTS (SELECT 1 FROM `{T('unit_facts')}` f WHERE f.unitId = s.unitId AND f.field = 'sleeps' AND f.source = x.src
                        AND SAFE_CAST(JSON_VALUE(f.value) AS INT64) = s.value)""")
     j.result(); st['factsInserted'] = j.num_dml_affected_rows
    stats = {'runId': RUN, 'units': len(units), 'mfrSpecRows': sum(len(v) for v in mfr.values()), 'brochureUnits': len(bro), **st}
    if os.environ.get('SKIP_FACTS') != '1': bq.insert_rows_json(T('runs'), [{'runId': RUN, 'kind': 'sleeps-resolve', 'startedAt': ts, 'finishedAt': iso(now()), 'status': 'ok', 'stats': json.dumps(stats), 'note': None}])
    print(json.dumps(stats), flush=True)
    return stats
if __name__ == '__main__': run()
