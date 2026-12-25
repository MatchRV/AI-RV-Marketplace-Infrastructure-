#!/usr/bin/env python3
"""Dry-run: show that recently bot-walled hosts are scheduled, not skipped.

Does not call BigQuery, Cloud Tasks, or dealer sites.
"""
import json
import os
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'app'))
from schedule import coverage_report, dry_run_schedule, recently_walled_hosts

NOW = datetime(2026, 12, 25, 18, 0, tzinfo=timezone.utc)


def main():
    walls = [
        {'host': 'bishs.example', 'checkedAt': NOW - timedelta(days=5)},
        {'host': 'campingworld.example', 'checkedAt': NOW - timedelta(days=5)},
        {'host': 'open.example', 'checkedAt': NOW - timedelta(days=20)},
    ]
    walled = recently_walled_hosts(walls, NOW)
    units = {
        'bishs.example': [{'unitId': f'b{i}', 'listingHost': 'bishs.example', 'lastCheckedAt': None} for i in range(4)],
        'campingworld.example': [{'unitId': f'c{i}', 'listingHost': 'campingworld.example', 'lastCheckedAt': None} for i in range(3)],
        'open.example': [{'unitId': 'o1', 'listingHost': 'open.example',
                          'lastCheckedAt': NOW - timedelta(days=1), 'lastSeenAt': NOW - timedelta(days=1),
                          'lastCheckResult': 'live'}],
    }
    schedule = dry_run_schedule(units.keys(), walled, units, NOW)
    flat = [u for rows in units.values() for u in rows]
    coverage = coverage_report(flat, walled, NOW)
    out = {'schedule': schedule, 'coverage': coverage}
    print(json.dumps(out, indent=2, default=str))
    if schedule['hostsSkipped'] or not schedule['allWalledHostsScheduled']:
        return 1
    if schedule['walledUnitsScheduled'] != 7:
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
