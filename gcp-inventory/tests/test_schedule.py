"""Dry-run: bot-walled hosts stay on the freshness schedule."""
import os
import sys
import unittest
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'app'))
from schedule import (  # noqa: E402
    coverage_report,
    dry_run_schedule,
    recently_walled_hosts,
    select_enqueue_rows,
    unit_freshness_flag,
)

NOW = datetime(2026, 12, 25, 12, 0, tzinfo=timezone.utc)


class ScheduleTests(unittest.TestCase):
    def test_walled_hosts_are_not_dropped(self):
        rows = [
            {'unitId': 'a1', 'listingHost': 'walled.example'},
            {'unitId': 'b1', 'listingHost': 'open.example'},
        ]
        chosen = select_enqueue_rows(rows, {'walled.example'})
        self.assertEqual([r['unitId'] for r in chosen], ['a1', 'b1'])

    def test_recent_walls_are_reported_not_used_as_a_skip_list(self):
        walls = [
            {'host': 'walled.example', 'checkedAt': NOW - timedelta(days=2)},
            {'host': 'old.example', 'checkedAt': NOW - timedelta(days=9)},
        ]
        walled = recently_walled_hosts(walls, NOW)
        self.assertEqual(walled, {'walled.example'})
        units = {
            'walled.example': [{'unitId': 'u1', 'listingHost': 'walled.example'}],
            'open.example': [{'unitId': 'u2', 'listingHost': 'open.example'}],
        }
        report = dry_run_schedule(units.keys(), walled, units, NOW)
        self.assertEqual(report['hostsSkipped'], [])
        self.assertEqual(report['walledHostsScheduled'], ['walled.example'])
        self.assertEqual(report['walledUnitsScheduled'], 1)
        self.assertTrue(report['allWalledHostsScheduled'])

    def test_never_checked_and_past_window_are_flagged(self):
        self.assertEqual(unit_freshness_flag({'lastCheckedAt': None}, NOW), 'never_checked')
        old = NOW - timedelta(days=31)
        self.assertEqual(
            unit_freshness_flag({'lastCheckedAt': old, 'lastSeenAt': old, 'lastCheckResult': 'live'}, NOW),
            'check_older_than_window',
        )
        self.assertEqual(
            unit_freshness_flag({
                'lastCheckedAt': NOW - timedelta(days=1),
                'lastSeenAt': NOW - timedelta(days=40),
                'lastCheckResult': 'bot_wall',
            }, NOW),
            'walled_unverified_past_window',
        )

    def test_coverage_report_counts_flagged_units(self):
        units = [
            {'unitId': '1', 'listingHost': 'walled.example', 'lastCheckedAt': None},
            {'unitId': '2', 'listingHost': 'open.example', 'lastCheckedAt': NOW, 'lastSeenAt': NOW, 'lastCheckResult': 'live'},
        ]
        report = coverage_report(units, {'walled.example'}, NOW)
        self.assertEqual(report['flagCounts']['never_checked'], 1)
        self.assertEqual(report['unitsPastWindow'], 1)
        self.assertEqual(report['walledHostCount'], 1)


if __name__ == '__main__':
    unittest.main()
