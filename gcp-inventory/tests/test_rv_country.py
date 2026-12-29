import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'app'))
from rv_country import apply_lot, lot_for_stock
from recheck import parse_generic as page

URL = "https://rvcountry.com/inventory/2027-forest-river-impression-47504"
HEADER = """<nav>Fife WA · Mt. Vernon WA</nav><h1>2027 Forest River Impression 360MYR</h1>
<b>NEW</b><span>Stock # 47504</span> &middot; <span>Fifth Wheel</span> ·
<span>Fresno CA</span> · (559) 486-1000 <script>Stock # 47504 · Fifth Wheel · Mesa AZ</script>"""


class TestCountry(unittest.TestCase):
    def setUp(self):
        self.u = dict(stockNumber="47504", provenance=dict(dealerDomain="rvcountry.com"),
                      dealer=dict(name="RV Country - Mt. Vernon", state="WA", city="", lat=None, lng=None),
                      description="New 2027 Forest River Impression 360MYR for sale at RV Country - $99,731 in Unknown Location.")
        self.visible = page.txt(page.strip_blocks(HEADER))

    def test_unit_header_replaces_default(self):
        fact = lot_for_stock(self.visible, "47504", URL)
        apply_lot(self.u, json.dumps(fact))
        self.assertEqual(self.u["dealer"], dict(id="rvcountry.com:fresno", name="RV Country",
                        city="Fresno", state="CA", lat=None, lng=None))
        self.assertIsNone(self.u["description"])

    def test_wrong_or_missing_stock_never_locates(self):
        for stock in ("444", None, ""):
            self.assertIsNone(lot_for_stock(self.visible, stock, URL))
        self.assertIsNone(lot_for_stock(self.visible, "47504", URL.replace("rvcountry.com", "other.com")))
        self.assertIsNone(lot_for_stock(self.visible.replace("Fresno CA", "Fife CA"), "47504", URL))
        apply_lot(self.u, '{"city":"Fife","state":"WA","stock":"wrong"}')
        self.assertEqual(self.u["dealer"]["name"], "RV Country")
        self.assertEqual(self.u["dealer"]["state"], "")
        self.assertIsNone(self.u["dealer"]["lat"])

    def test_sale_price_remains_single_source(self):
        self.u.update(stockNumber="URD9751", description="Used 2023 Forest River FR3 32DS for sale at RV Country - $99,995 in Fife WA.",
                      priceUsd=dict(value=89995), dealer=dict(city="Fife", state="WA", lat=47.23))
        apply_lot(self.u, None)
        self.assertIsNone(self.u["description"])
        self.assertEqual(self.u["priceUsd"]["value"], 89995)
        self.assertEqual(self.u["dealer"]["lat"], 47.23)

    def test_other_dealers_and_real_copy_unchanged(self):
        self.u["provenance"]["dealerDomain"] = "example.com"
        before = json.dumps(self.u)
        apply_lot(self.u, None)
        self.assertEqual(json.dumps(self.u), before)
        self.u["provenance"]["dealerDomain"] = "rvcountry.com"
        self.u["description"] = "Rear kitchen with $2,000 in recent upgrades."
        apply_lot(self.u, None)
        self.assertIn("$2,000", self.u["description"])

    def test_valid_lot_alias_and_class(self):
        self.assertEqual(lot_for_stock("Stock # URD9751 · Class A · Fife WA", "urd9751", URL)["city"], "Fife")
        self.assertEqual(lot_for_stock("Stock # 77 • Travel Trailer • Mt. Vernon WA", "77", URL)["city"], "Mount Vernon")
