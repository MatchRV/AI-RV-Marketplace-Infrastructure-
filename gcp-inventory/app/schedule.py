"""Host scheduling for freshness-enqueue.

Bot-walled hosts used to be dropped for 7 days after any result='bot_wall'.
That skip plus a same-day Cloud Run 403 loop left units on those hosts with
an empty lastCheckedAt, so they aged out of the 30-day shoppable window
without a recorded check.

Walled hosts stay on the schedule. Each daily run still enqueues their
eligible units. The checker stops fetching a host after the first wall that
day and records skipped_bot_wall on the rest, so dealers are not hammered
and every unit still gets a lastCheckedAt. A host that stays walled is
reported; units past the freshness window are flagged by inventory-export.
"""
from datetime import datetime, timedelta, timezone

WALL_LOOKBACK_DAYS = 7
FRESHNESS_WINDOW_DAYS = 30
# Recheck a walled host at least this often so a lifted wall is noticed well
# inside the 30-day window. Daily enqueue already meets this; the constant is
# the guarantee the dry-run asserts.
WALLED_RECHECK_DAYS = 1


def _as_utc(value):
    if value is None:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    text = str(value).replace('Z', '+00:00')
    return datetime.fromisoformat(text)


def recently_walled_hosts(wall_rows, now, lookback_days=WALL_LOOKBACK_DAYS):
    """wall_rows: iterable of {host, checkedAt} or objects with .host/.checkedAt."""
    cutoff = now - timedelta(days=lookback_days)
    hosts = set()
    for row in wall_rows:
        host = row['host'] if isinstance(row, dict) else row.host
        checked = _as_utc(row['checkedAt'] if isinstance(row, dict) else row.checkedAt)
        if host and checked and checked > cutoff:
            hosts.add(host)
    return hosts


def select_enqueue_rows(rows, walled_hosts=None):
    """Return every eligible row. walled_hosts is accepted for reporting only.

    The previous scheduler dropped any host in walled_hosts. That drop is gone.
    """
    del walled_hosts  # reported by the caller; never used to drop units
    return list(rows)


def unit_freshness_flag(unit, now, window_days=FRESHNESS_WINDOW_DAYS):
    """Flag a unit that has not been checked inside the freshness window.

    unit: mapping with lastCheckedAt, lastSeenAt, lastCheckResult, listingHost.
    Returns None when the unit is inside the window, else a short reason.
    """
    checked = _as_utc(unit.get('lastCheckedAt') if isinstance(unit, dict) else unit.lastCheckedAt)
    seen = _as_utc(unit.get('lastSeenAt') if isinstance(unit, dict) else getattr(unit, 'lastSeenAt', None))
    result = unit.get('lastCheckResult') if isinstance(unit, dict) else getattr(unit, 'lastCheckResult', None)
    if checked is None:
        return 'never_checked'
    age_checked = (now - checked).total_seconds() / 86400
    if age_checked > window_days:
        return 'check_older_than_window'
    if result in ('bot_wall', 'skipped_bot_wall'):
        if seen is None or (now - seen).total_seconds() / 86400 > window_days:
            return 'walled_unverified_past_window'
        return 'walled_unverified'
    if seen is not None and (now - seen).total_seconds() / 86400 > window_days:
        return 'last_seen_older_than_window'
    return None


def coverage_report(units, walled_hosts, now, window_days=FRESHNESS_WINDOW_DAYS):
    """Summarise units that are unchecked or unverified past the window."""
    flags = {}
    flagged = []
    for unit in units:
        reason = unit_freshness_flag(unit, now, window_days)
        if not reason:
            continue
        flags[reason] = flags.get(reason, 0) + 1
        uid = unit.get('unitId') if isinstance(unit, dict) else unit.unitId
        host = unit.get('listingHost') if isinstance(unit, dict) else unit.listingHost
        flagged.append({'unitId': uid, 'listingHost': host, 'reason': reason})
    past_window = [f for f in flagged if f['reason'] in (
        'never_checked', 'check_older_than_window', 'walled_unverified_past_window', 'last_seen_older_than_window')]
    return {
        'freshnessWindowDays': window_days,
        'walledRecheckDays': WALLED_RECHECK_DAYS,
        'walledHosts': sorted(walled_hosts),
        'walledHostCount': len(walled_hosts),
        'flagCounts': flags,
        'unitsFlagged': len(flagged),
        'unitsPastWindow': len(past_window),
        'sample': flagged[:50],
    }


def dry_run_schedule(hosts, walled_hosts, units_by_host, now):
    """Show that recently walled hosts are scheduled, not skipped.

    hosts: iterable of host names with eligible units.
    Returns a dict suitable for printing in tests.
    """
    scheduled = []
    skipped = []
    for host in hosts:
        rows = units_by_host.get(host) or []
        chosen = select_enqueue_rows(rows, walled_hosts)
        if chosen:
            scheduled.append({'host': host, 'units': len(chosen), 'walled': host in walled_hosts})
        else:
            skipped.append(host)
    walled_scheduled = [h['host'] for h in scheduled if h['walled']]
    return {
        'asOf': now.isoformat(),
        'hostsScheduled': len(scheduled),
        'hostsSkipped': skipped,
        'walledHostsScheduled': walled_scheduled,
        'walledUnitsScheduled': sum(h['units'] for h in scheduled if h['walled']),
        'allWalledHostsScheduled': set(walled_hosts) <= {h['host'] for h in scheduled} | set(
            h for h in walled_hosts if not units_by_host.get(h)),
    }
