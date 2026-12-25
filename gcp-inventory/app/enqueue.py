"""freshness-enqueue (Cloud Run job): one Cloud Tasks task per unit that has a listingUrl (status active or held).
One queue per listing host (fr-h-<sha1(host)[:16]>); hosts with fewer than DEDICATED_MIN eligible units share
GROUPS hash-bucketed queues (fr-g-NN) so the project stays far below the 1,000-queue soft limit. Each queue:
~1 dispatch per DELAY seconds (repo fetch.py: >=1.6 s start-to-start per host), <=2 in flight, retries with backoff.
Hosts that hit a bot wall in the last 7 days stay scheduled (never bypassed). The checker
stops fetching a host after the first wall that day and records skipped_bot_wall on the rest.
Env: CHECKER_URL, INVOKER_SA.
Optional smoke-test env: SAMPLE_HOSTS=a.com,b.com SAMPLE_PER_HOST=10 (or LIMIT=n)."""
import json, os, sys, time, collections as C, datetime as D
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo
from google.cloud import bigquery, tasks_v2
from google.api_core import exceptions as gex
from google.protobuf import duration_pb2, field_mask_pb2
from common import PROJECT, REGION, T, now, iso, h
from schedule import recently_walled_hosts, select_enqueue_rows, WALLED_RECHECK_DAYS, FRESHNESS_WINDOW_DAYS

CHECKER_URL = os.environ['CHECKER_URL'].rstrip('/'); INVOKER_SA = os.environ['INVOKER_SA']
DEDICATED_MIN = int(os.environ.get('DEDICATED_MIN', '100')); GROUPS = int(os.environ.get('GROUPS', '24'))
MAX_QUEUES = int(os.environ.get('MAX_QUEUES', '900'))
DEFAULT_RATE = float(os.environ.get('RATE_PER_SEC', '0.6')); DEFAULT_INFLIGHT = int(os.environ.get('MAX_INFLIGHT', '2'))
MAX_ATTEMPTS = int(os.environ.get('MAX_ATTEMPTS', '4'))
SAMPLE_HOSTS = [x.strip() for x in os.environ.get('SAMPLE_HOSTS', '').split(',') if x.strip()]
SLEEPS_BACKFILL = os.environ.get('SLEEPS_BACKFILL') == '1'   # one-off: only units with no sleeps; skip blockedGoogleIp dealers
SAMPLE_PER_HOST = int(os.environ.get('SAMPLE_PER_HOST', '0') or 0); LIMIT = int(os.environ.get('LIMIT', '0') or 0)
bq = bigquery.Client(); ct = tasks_v2.CloudTasksClient()
PARENT = f'projects/{PROJECT}/locations/{REGION}'
started = now(); day_pt = started.astimezone(ZoneInfo('America/Los_Angeles')).strftime('%Y%m%d')
RUN = os.environ.get('RUN_ID') or (('sleeps-backfill-' if SLEEPS_BACKFILL else 'fresh-') + started.strftime('%Y%m%dT%H%M%SZ') + ('-smoke' if (SAMPLE_HOSTS or LIMIT) else ''))
def q(sql, **params):
    cfg = bigquery.QueryJobConfig(query_parameters=[bigquery.ScalarQueryParameter(k, 'STRING', v) for k, v in params.items()])
    return list(bq.query(sql, job_config=cfg).result())

ELIG = f"FROM `{T('units')}` WHERE listingUrl IS NOT NULL AND status IN ('active','held')"
counts = {r.listingHost: r.n for r in q(f"SELECT listingHost, COUNT(*) n {ELIG} GROUP BY 1")}
walled = recently_walled_hosts(
    q(f"SELECT DISTINCT host, MAX(checkedAt) AS checkedAt FROM `{T('freshness_results')}` WHERE result='bot_wall' AND checkedAt > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 7 DAY) GROUP BY host"),
    started)
cfg = {r.domain: r for r in q(f"SELECT domain, rateLimitPerSec, maxConcurrent, platform FROM `{T('dealers')}`")}
# queue plan (stable: depends only on host names and sizes)
thr = DEDICATED_MIN
while sum(1 for n in counts.values() if n >= thr) + GROUPS > MAX_QUEUES: thr *= 2
plan = {}
for host, n in counts.items():
    plan[host] = (f'fr-h-{h(host)}', 'dedicated') if n >= thr else (f'fr-g-{int(h(host, 8), 16) % GROUPS:02d}', 'group')
queues = {}
for host, (qn, kind) in plan.items():
    c = cfg.get(host); rate = (c.rateLimitPerSec if c and c.rateLimitPerSec else DEFAULT_RATE); inflight = (c.maxConcurrent if c and c.maxConcurrent else DEFAULT_INFLIGHT)
    if qn in queues: queues[qn] = (min(queues[qn][0], rate), min(queues[qn][1], inflight))
    else: queues[qn] = (rate, inflight)
existing = {x.name.rsplit('/', 1)[-1]: x for x in ct.list_queues(parent=PARENT)}
def ensure(qn, rate, inflight):
    want = tasks_v2.Queue(name=f'{PARENT}/queues/{qn}',
        rate_limits=tasks_v2.RateLimits(max_dispatches_per_second=rate, max_concurrent_dispatches=inflight, max_burst_size=1),
        retry_config=tasks_v2.RetryConfig(max_attempts=MAX_ATTEMPTS, min_backoff=duration_pb2.Duration(seconds=120),
                                          max_backoff=duration_pb2.Duration(seconds=1200), max_doublings=3,
                                          max_retry_duration=duration_pb2.Duration(seconds=6 * 3600)))
    ex = existing.get(qn)
    if ex is None:
        try: ct.create_queue(parent=PARENT, queue=want); return 'created'
        except gex.AlreadyExists: pass
    ct.update_queue(queue=want, update_mask=field_mask_pb2.FieldMask(paths=['rate_limits.max_dispatches_per_second', 'rate_limits.max_concurrent_dispatches', 'retry_config']))
    if ex is not None and ex.state == tasks_v2.Queue.State.PAUSED: ct.resume_queue(name=want.name)
    return 'updated'
needed = set()
sel = f"SELECT unitId, listingUrl, listingHost, vin, stockNumber, year, make, priceUsd, status, JSON_VALUE(doc, '$.sleeps.value') IS NULL AS needSleeps, NET.REG_DOMAIN(listingHost) AS rd {ELIG}"
if SLEEPS_BACKFILL:
    sel += f""" AND JSON_VALUE(doc, '$.sleeps.value') IS NULL
  AND NOT EXISTS (SELECT 1 FROM `{T('unit_facts')}` f WHERE f.unitId = `{T('units')}`.unitId AND f.field = 'sleeps')"""
if SAMPLE_HOSTS:
    sel += " AND listingHost IN UNNEST(SPLIT(@hosts)) QUALIFY ROW_NUMBER() OVER (PARTITION BY listingHost ORDER BY FARM_FINGERPRINT(unitId)) <= " + str(SAMPLE_PER_HOST or 10)
    rows = q(sel, hosts=','.join(SAMPLE_HOSTS))
else:
    rows = q(sel + (f" ORDER BY FARM_FINGERPRINT(unitId) LIMIT {LIMIT}" if LIMIT else ""))
# Keep walled hosts on the daily schedule. Dropping them for 7 days left units unchecked.
rows = select_enqueue_rows(rows, walled)
blocked_skipped = 0
if SLEEPS_BACKFILL:   # never fetch dealers that block Google IPs
    bl = set()
    for r in q(f"SELECT LOWER(domain) d, LOWER(NET.REG_DOMAIN(domain)) rd FROM `{T('dealers')}` WHERE blockedGoogleIp"): bl |= {r.d, r.rd}
    n0 = len(rows); rows = [r for r in rows if r.listingHost.lower() not in bl and (r.rd or '').lower() not in bl]; blocked_skipped = n0 - len(rows)
for r in rows: needed.add(plan[r.listingHost][0])
qstat = C.Counter(ensure(qn, *queues[qn]) for qn in sorted(needed))
# record queue assignment per host
rowsj = json.dumps([{'domain': hst, 'q': qn, 'k': kind, 'n': counts[hst]} for hst, (qn, kind) in plan.items()])
bq.query(f"""MERGE `{T('dealers')}` d USING (
  SELECT JSON_VALUE(x,'$.domain') domain, JSON_VALUE(x,'$.q') q, JSON_VALUE(x,'$.k') k, CAST(JSON_VALUE(x,'$.n') AS INT64) n
  FROM UNNEST(JSON_QUERY_ARRAY(@j)) x) s ON d.domain = s.domain
WHEN MATCHED THEN UPDATE SET queueName = s.q, queueKind = s.k, unitsWithUrl = s.n, updatedAt = CURRENT_TIMESTAMP()
WHEN NOT MATCHED THEN INSERT (domain, unitsWithUrl, rateLimitPerSec, maxConcurrent, queueName, queueKind, updatedAt)
  VALUES (s.domain, s.n, {DEFAULT_RATE}, {DEFAULT_INFLIGHT}, s.q, s.k, CURRENT_TIMESTAMP())""",
  job_config=bigquery.QueryJobConfig(query_parameters=[bigquery.ScalarQueryParameter('j', 'STRING', rowsj)])).result()
st = C.Counter()
def make(r):
    qn = plan[r.listingHost][0]
    body = {'unitId': r.unitId, 'url': r.listingUrl, 'host': r.listingHost, 'vin': r.vin, 'stockNumber': r.stockNumber, 'year': r.year,
            'make': r.make, 'prevPrice': r.priceUsd, 'prevStatus': r.status, 'runId': RUN, 'runDay': day_pt, 'needSleeps': bool(r.needSleeps)}
    task = tasks_v2.Task(name=f'{PARENT}/queues/{qn}/tasks/u{h(r.unitId, 24)}-{day_pt}' + ('-s' if (SAMPLE_HOSTS or LIMIT) else '') + ('-sl' if SLEEPS_BACKFILL else ''),
        http_request=tasks_v2.HttpRequest(http_method=tasks_v2.HttpMethod.POST, url=CHECKER_URL + '/check',
            headers={'Content-Type': 'application/json'}, body=json.dumps(body).encode(),
            oidc_token=tasks_v2.OidcToken(service_account_email=INVOKER_SA, audience=CHECKER_URL)),
        dispatch_deadline=duration_pb2.Duration(seconds=180))
    for i in range(5):
        try: ct.create_task(parent=f'{PARENT}/queues/{qn}', task=task); return 'created'
        except gex.AlreadyExists: return 'already_exists'
        except (gex.ResourceExhausted, gex.ServiceUnavailable, gex.DeadlineExceeded): time.sleep(2 ** i)
    return 'failed'
with ThreadPoolExecutor(int(os.environ.get('THREADS', '32'))) as ex:
    for i, res in enumerate(ex.map(make, rows)):
        st[res] += 1
        if i % 5000 == 0: print(f'{i}/{len(rows)} {dict(st)}', flush=True)
stats = {'runId': RUN, 'runDayPT': day_pt, 'eligibleUnits': sum(counts.values()), 'hosts': len(counts), 'tasks': dict(st), 'selected': len(rows),
         'queuesNeeded': len(needed), 'queuesPlanned': len(queues), 'queueOps': dict(qstat), 'dedicatedThreshold': thr,
         'walledHostsSkipped': [], 'walledHostsScheduled': sorted(walled)[:50], 'walledHostCount': len(walled),
         'walledRecheckDays': WALLED_RECHECK_DAYS, 'freshnessWindowDays': FRESHNESS_WINDOW_DAYS,
         'sampleHosts': SAMPLE_HOSTS, 'sleepsBackfill': SLEEPS_BACKFILL, 'blockedSkipped': blocked_skipped}
bq.insert_rows_json(T('runs'), [{'runId': RUN, 'kind': 'sleeps-backfill-enqueue' if SLEEPS_BACKFILL else 'freshness-enqueue', 'startedAt': iso(started), 'finishedAt': iso(now()),
                                 'status': 'ok' if not st['failed'] else 'partial', 'stats': json.dumps(stats), 'note': None}])
print(json.dumps(stats))
if st['failed']: sys.exit(1)
