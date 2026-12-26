"""Redirect from a unit URL onto a search/brand/index page is gone, not unconfirmed."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'app'))
from classify import classify_page, index_like_url, redirected  # noqa: E402

UNIT = {'vin': '1FUJBBCK57LX12345', 'stockNumber': 'A100', 'year': 2022, 'make': 'Keystone', 'price': 40000}
SEARCH_HTML = '<html><head><title>Travel Trailers for Sale</title></head><body><h1>Search inventory</h1></body></html>'
UNIT_HTML = '''<html><head><title>2022 Keystone Cougar</title>
<script type="application/ld+json">{"@type":"Vehicle","vin":"1FUJBBCK57LX12345","sku":"A100"}</script>
</head><body><h1>2022 Keystone Cougar</h1></body></html>'''


class RedirectClassifyTests(unittest.TestCase):
    def test_search_and_brand_urls_are_index_like(self):
        self.assertTrue(index_like_url('https://www.bishs.com/search?q=cougar'))
        self.assertTrue(index_like_url('https://www.campingworld.com/rvs'))
        self.assertTrue(index_like_url('https://rv.campingworld.com/rvs-for-sale'))
        self.assertTrue(index_like_url('https://rv.campingworld.com/new-rvs-for-sale'))
        self.assertTrue(index_like_url('https://rv.campingworld.com/used-rvs-for-sale/'))
        self.assertTrue(index_like_url('https://dealer.example/rv-inventory'))
        self.assertTrue(index_like_url('https://dealer.example/all-inventory/'))
        self.assertTrue(index_like_url('https://dealer.example/'))
        self.assertTrue(index_like_url('https://dealer.example/brand/keystone'))
        self.assertFalse(index_like_url('https://dealer.example/inventory/unit/A100'))
        self.assertFalse(index_like_url('https://rv.campingworld.com/rvs-for-sale/2022-keystone-cougar-29bhs'))

    def test_www_and_slash_are_not_a_redirect(self):
        self.assertFalse(redirected('https://dealer.example/unit/A100', 'https://www.dealer.example/unit/A100/'))
        self.assertFalse(redirected('https://rv.campingworld.com/rvs-for-sale', 'https://www.rv.campingworld.com/rvs-for-sale/'))

    def test_redirect_to_search_is_gone(self):
        out = classify_page(
            UNIT, SEARCH_HTML, 200,
            listing_url='https://dealer.example/inventory/unit/A100',
            final_url='https://dealer.example/search?q=cougar',
        )
        self.assertEqual(out['result'], 'gone')
        self.assertEqual(out['newStatus'], 'gone')
        self.assertEqual(out['reason'], 'dead_page_gone')

    def test_redirect_to_rvs_for_sale_is_gone(self):
        out = classify_page(
            UNIT, SEARCH_HTML, 200,
            listing_url='https://rv.campingworld.com/rv/2022-keystone-cougar-29bhs-12345',
            final_url='https://rv.campingworld.com/rvs-for-sale',
        )
        self.assertEqual(out['result'], 'gone')
        self.assertEqual(out['newStatus'], 'gone')
        self.assertEqual(out['reason'], 'dead_page_gone')

    def test_unit_page_under_rvs_for_sale_prefix_stays_live(self):
        out = classify_page(
            UNIT, UNIT_HTML, 200,
            listing_url='https://rv.campingworld.com/rvs-for-sale/2022-keystone-cougar-29bhs',
            final_url='https://rv.campingworld.com/rvs-for-sale/2022-keystone-cougar-29bhs',
        )
        self.assertEqual(out['result'], 'live')
        self.assertIn(out['identity'], ('vin', 'stock'))

    def test_unit_page_under_rvs_for_sale_prefix_without_identity_stays_unconfirmed(self):
        out = classify_page(
            UNIT, SEARCH_HTML, 200,
            listing_url='https://rv.campingworld.com/rvs-for-sale/2022-keystone-cougar-29bhs',
            final_url='https://rv.campingworld.com/rvs-for-sale/2022-keystone-cougar-29bhs',
        )
        self.assertEqual(out['result'], 'unconfirmed')
        self.assertIsNone(out.get('newStatus'))

    def test_redirect_to_brand_index_is_gone(self):
        out = classify_page(
            UNIT, SEARCH_HTML, 200,
            listing_url='https://www.bishs.com/rv/unit-a100',
            final_url='https://www.bishs.com/brand/keystone',
        )
        self.assertEqual(out['result'], 'gone')

    def test_identity_on_canonical_unit_url_stays_live_or_classified(self):
        out = classify_page(
            UNIT, UNIT_HTML, 200,
            listing_url='http://dealer.example/inventory/unit/A100',
            final_url='https://dealer.example/inventory/unit/A100',
        )
        self.assertEqual(out['result'], 'live')
        self.assertIn(out['identity'], ('vin', 'stock'))

    def test_no_identity_without_index_redirect_stays_unconfirmed(self):
        out = classify_page(
            UNIT, SEARCH_HTML, 200,
            listing_url='https://dealer.example/inventory/unit/A100',
            final_url='https://dealer.example/inventory/unit/A100',
        )
        self.assertEqual(out['result'], 'unconfirmed')
        self.assertIsNone(out.get('newStatus'))


if __name__ == '__main__':
    unittest.main()
