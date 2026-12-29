"""Export MERGE prefers a decisive gone over a newer unconfirmed."""
import os
import re
import unittest

EXPORT = os.path.join(os.path.dirname(__file__), '..', 'app', 'export.py')


class ExportMergeSqlTests(unittest.TestCase):
    def setUp(self):
        with open(EXPORT, encoding='utf-8') as fh:
            self.src = fh.read()

    def test_merge_prefers_decisive_results(self):
        self.assertIn("IF(result IN {DECISIVE}, 0, 1), checkedAt DESC", self.src)
        self.assertIn("('live','gone','sold','sale_pending','on_order','price_held')", self.src)
        self.assertNotRegex(self.src, r'ORDER BY checkedAt DESC\) = 1\) f')

    def test_merge_can_apply_decisive_row_after_unconfirmed(self):
        self.assertIn("f.result IN {DECISIVE} AND IFNULL(u.lastCheckResult, '') NOT IN {DECISIVE}", self.src)

    def test_enqueue_no_longer_drops_walled_hosts(self):
        with open(os.path.join(os.path.dirname(__file__), '..', 'app', 'enqueue.py'), encoding='utf-8') as fh:
            src = fh.read()
        self.assertNotIn("rows = [r for r in rows if r.listingHost not in walled]", src)
        self.assertIn('select_enqueue_rows(rows, walled)', src)

    def test_coverage_report_is_emitted(self):
        self.assertIn('freshnessCoverage', self.src)
        self.assertIn('exports/freshness-coverage.json', self.src)
        self.assertIn('neverChecked', self.src)


if __name__ == '__main__':
    unittest.main()
