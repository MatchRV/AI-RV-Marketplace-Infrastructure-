-- RV Market Pulse history export (read-only).
-- One row per unit: first day MatchRV saw an asking price, the asking-price
-- change points (day, price), how many times the unit came back after the
-- dealer marked it sold or the page went 404, and whether its last
-- lifecycle event is a dealer "sold" label.
-- Source: inventory.unit_facts (field = priceUsd, dealer_listing source) and
-- inventory.unit_events. Nothing is estimated: a price exists only where a
-- dealer page stated it on that day.
WITH prices AS (
  SELECT
    unitId,
    DATE(observedAt) AS day,
    SAFE_CAST(JSON_VALUE(value) AS NUMERIC) AS price,
    observedAt
  FROM `inventory.unit_facts`
  WHERE field = 'priceUsd'
    AND source = 'dealer_listing'
),
daily AS (
  -- Last price the dealer showed on each day.
  SELECT unitId, day, ARRAY_AGG(price ORDER BY observedAt DESC LIMIT 1)[OFFSET(0)] AS price
  FROM prices
  WHERE price IS NOT NULL AND price > 0
  GROUP BY unitId, day
),
changes AS (
  SELECT unitId, day, price,
         LAG(price) OVER (PARTITION BY unitId ORDER BY day) AS prev
  FROM daily
),
history AS (
  SELECT
    unitId,
    MIN(day) AS firstPriceDay,
    MAX(day) AS lastPriceDay,
    ARRAY_AGG(STRUCT(FORMAT_DATE('%Y-%m-%d', day) AS d, CAST(price AS INT64) AS p) ORDER BY day) AS points
  FROM changes
  WHERE prev IS NULL OR prev != price
  GROUP BY unitId
),
-- Only lifecycle events, so routine "seen" checks between a sale and a
-- return do not hide the return.
lifecycleEvents AS (
  SELECT unitId, eventType, observedAt,
         LAG(eventType) OVER (PARTITION BY unitId ORDER BY observedAt) AS prevType
  FROM `inventory.unit_events`
  WHERE eventType IN ('sold', 'gone_404', 'back')
),
relist AS (
  SELECT
    unitId,
    COUNTIF(eventType = 'back' AND prevType IN ('sold', 'gone_404')) AS relists,
    ARRAY_AGG(eventType ORDER BY observedAt DESC LIMIT 1)[OFFSET(0)] AS lastLifecycle
  FROM lifecycleEvents
  GROUP BY unitId
),
seen AS (
  SELECT unitId, MIN(DATE(observedAt)) AS firstSeenDay
  FROM `inventory.unit_events`
  WHERE eventType IN ('seen', 'seeded', 'discovered')
  GROUP BY unitId
),
lifecycle AS (
  SELECT unitId, r.relists, r.lastLifecycle, s.firstSeenDay
  FROM seen s
  FULL OUTER JOIN relist r USING (unitId)
)
SELECT
  h.unitId AS id,
  FORMAT_DATE('%Y-%m-%d', LEAST(h.firstPriceDay, COALESCE(l.firstSeenDay, h.firstPriceDay))) AS first,
  FORMAT_DATE('%Y-%m-%d', h.lastPriceDay) AS last,
  h.points AS pts,
  COALESCE(l.relists, 0) AS relists,
  l.lastLifecycle = 'sold' AS soldLabel
FROM history h
LEFT JOIN lifecycle l USING (unitId)
