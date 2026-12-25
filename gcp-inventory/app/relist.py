"""Re-listing of retired units (approved by Jonathan 2026-11-18 6:22 PM PT: "re-listed retired RVs should come back automatically").

A retired row is status IN ('gone','sold'). It must not block a dealer re-listing the same RV, and it must stay retired
when the dealer has NOT re-listed it. "Re-listed" = a discovered_units row whose seededAt is AFTER the retired row's
statusChangedAt (the worker found the unit live on the dealer's site after we retired it) and that matches it by
unit ID, VIN or dealer site + stock number, with no live (non-retired) unit already holding that ID / VIN / stock.

* worker_keys_sql()  discovery-worker dedup keys: live units + discovered rows, minus anything only explained by a
                     retired unit (a discovered row older than the matching unit's retirement no longer blocks).
* revive_sql()       export step 1: UPDATE the matched retired row back to active (statusReason 'relisted') with the
                     discovered listing URL, price, dealer and doc (doc id rewritten to the retired row's unitId, so the
                     export never sees a duplicate or foreign id).
* promote_sql()      export step 2 (unchanged INSERT of brand-new units). It still checks against ALL units: after
                     step 1 a re-listed unit is live again (so it is skipped as already present), and a discovered row
                     that only matches a NOT re-listed retired row (older than the retirement) must not come back as a
                     duplicate under a new id.
Every correlated anti-join is equality-only (BigQuery restriction); time comparisons live in JOINs.
"""
RETIRED = "('gone','sold')"
WINDOW = "seededAt > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY) AND LOWER(NET.HOST(listingUrl)) = LOWER(listingHost)"
SK = "CONCAT(LOWER({a}.dealerDomain), '|', LOWER(TRIM({a}.stockNumber)))"


def worker_keys_sql(T):
    return f"""
WITH r AS (SELECT unitId, UPPER(vin) AS v, {SK.format(a='x')} AS k, statusChangedAt AS t FROM `{T('units')}` x WHERE status IN {RETIRED}),
rv AS (SELECT v, MAX(t) AS t FROM r WHERE v IS NOT NULL GROUP BY v),
rs AS (SELECT k, MAX(t) AS t FROM r WHERE k IS NOT NULL GROUP BY k)
SELECT vin, dealerDomain, stockNumber FROM `{T('units')}` WHERE status NOT IN {RETIRED}
UNION ALL
SELECT d.vin, d.dealerDomain, d.stockNumber FROM `{T('discovered_units')}` d
LEFT JOIN r ri ON ri.unitId = d.unitId
LEFT JOIN rv ON rv.v = UPPER(d.vin)
LEFT JOIN rs ON rs.k = {SK.format(a='d')}
WHERE NOT (IFNULL(d.seededAt <= ri.t, FALSE) OR IFNULL(d.seededAt <= rv.t, FALSE) OR IFNULL(d.seededAt <= rs.t, FALSE))"""


def revive_sql(T):
    d_cols = "d.*"
    return f"""MERGE `{T('units')}` u USING (
  WITH d AS (
    SELECT * FROM `{T('discovered_units')}` WHERE {WINDOW}
    QUALIFY ROW_NUMBER() OVER (PARTITION BY unitId ORDER BY seededAt DESC) = 1),
  r AS (SELECT unitId, vin, dealerDomain, stockNumber, statusChangedAt FROM `{T('units')}` WHERE status IN {RETIRED}),
  live AS (SELECT unitId, UPPER(vin) AS v, {SK.format(a='x')} AS k FROM `{T('units')}` x WHERE status NOT IN {RETIRED}),
  m AS (
    SELECT {d_cols}, r.unitId AS rid, 1 AS pri, r.statusChangedAt AS rchg FROM d JOIN r ON r.unitId = d.unitId
    UNION ALL SELECT {d_cols}, r.unitId, 2, r.statusChangedAt FROM d JOIN r ON UPPER(r.vin) = UPPER(d.vin)
    UNION ALL SELECT {d_cols}, r.unitId, 3, r.statusChangedAt FROM d JOIN r ON {SK.format(a='r')} = {SK.format(a='d')}),
  ok AS (
    SELECT m.* FROM m
    WHERE m.seededAt > IFNULL(m.rchg, TIMESTAMP '1970-01-01')
      AND NOT EXISTS (SELECT 1 FROM live WHERE live.unitId = m.unitId)
      AND NOT EXISTS (SELECT 1 FROM live WHERE live.v = UPPER(m.vin))
      AND NOT EXISTS (SELECT 1 FROM live WHERE live.k = {SK.format(a='m')}))
  SELECT * FROM ok
  QUALIFY ROW_NUMBER() OVER (PARTITION BY rid ORDER BY pri, seededAt DESC, unitId) = 1
      AND ROW_NUMBER() OVER (PARTITION BY unitId ORDER BY pri, seededAt DESC, rid) = 1
) s
ON u.unitId = s.rid AND u.status IN {RETIRED}
WHEN MATCHED THEN UPDATE SET
  vin = COALESCE(s.vin, u.vin), stockNumber = COALESCE(s.stockNumber, u.stockNumber), title = s.title, year = s.year, make = s.make,
  model = s.model, trim = s.trim, floorplanCode = COALESCE(s.floorplanCode, u.floorplanCode), rvType = s.rvType, condition = s.condition,
  dealerStatus = s.dealerStatus, priceUsd = s.priceUsd, msrpUsd = s.msrpUsd, sleeps = COALESCE(s.sleeps, u.sleeps),
  dealerId = s.dealerId, dealerName = s.dealerName, dealerCity = s.dealerCity, dealerState = s.dealerState, dealerLat = s.dealerLat,
  dealerLng = s.dealerLng, dealerDomain = s.dealerDomain, listingUrl = s.listingUrl, listingHost = s.listingHost, harvestMethod = s.harvestMethod,
  lastSeenBasis = s.lastSeenBasis, lastSeenAt = s.lastSeenAt, verifiedAt = s.verifiedAt, verifiedVia = s.verifiedVia,
  status = 'active', statusReason = 'relisted', statusChangedAt = CURRENT_TIMESTAMP(),
  lastCheckedAt = s.lastCheckedAt, lastCheckResult = 'relisted', lastCheckRunId = s.lastCheckRunId, priceFact = s.priceFact,
  doc = IF(s.unitId = s.rid, s.doc, REGEXP_REPLACE(s.doc, r'^\\{{"id":"(?:[^"\\\\]|\\\\.)*"', CONCAT('{{"id":', REPLACE(TO_JSON_STRING(s.rid), '\\\\', '\\\\\\\\')))),
  updatedAt = CURRENT_TIMESTAMP()"""


def promote_sql(T):
    return f"""INSERT INTO `{T('units')}`
SELECT d.* FROM (
  SELECT * FROM `{T('discovered_units')}` WHERE seededAt > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY)
    AND LOWER(NET.HOST(listingUrl)) = LOWER(listingHost)
  QUALIFY ROW_NUMBER() OVER (PARTITION BY COALESCE(vin, unitId) ORDER BY seededAt) = 1
      AND ROW_NUMBER() OVER (PARTITION BY LOWER(dealerDomain), LOWER(IFNULL(stockNumber, unitId)) ORDER BY seededAt) = 1) d
WHERE NOT EXISTS (SELECT 1 FROM `{T('units')}` u WHERE u.unitId = d.unitId)
  AND NOT EXISTS (SELECT 1 FROM `{T('units')}` u WHERE u.vin IS NOT NULL AND UPPER(u.vin) = UPPER(d.vin))
  AND NOT EXISTS (SELECT 1 FROM `{T('units')}` u WHERE u.stockNumber IS NOT NULL
                  AND CONCAT(LOWER(u.dealerDomain), '|', LOWER(u.stockNumber)) = CONCAT(LOWER(d.dealerDomain), '|', LOWER(d.stockNumber)))"""


def doc_id_mismatch_sql(T):
    return f"SELECT COUNT(*) AS n FROM `{T('units')}` WHERE statusReason = 'relisted' AND JSON_VALUE(doc, '$.id') != unitId"


def dry_run_sql(T, retired_table=None):
    """Read-only: what revive_sql would update (optionally restricted to the ids in retired_table)."""
    src = revive_sql(T).split('USING (', 1)[1].split('\n) s\n', 1)[0]
    flt = f"WHERE rid IN (SELECT unitId FROM `{retired_table}`)" if retired_table else ''
    return f"SELECT rid, unitId AS discoveredId, pri, seededAt, rchg, listingUrl FROM ({src}) {flt}"
