"""Dealer website platform detection from a homepage (or any page) HTML + URL. Signature-based; 'custom' when nothing matches."""
import re
SIGS = [
    ('camping_world_family', r'campingworld\.com|gander rv', None),   # CW-affiliated site; only rv.campingworld.com itself is harvested
    ('interactrv', r'interactrv|interact rv|data-unitid="\d+"|/wp-content/plugins/interact|ia-unit|price-sheet-unit-type', None),
    ('dealer_spike', r'dealerspike|dealer spike|cdn\.dealerspike\.com|dsstatic|ds-inventory', None),
    ('dealeron', r'dealeron|cdn\.dlron\.us', None),
    ('rvusa', r'rvusa\.com|rv usa dealer|rvusadealer', None),
    ('dealer_inspire', r'dealerinspire|dealer inspire', None),
    ('dealer_fire', r'dealerfire', None),
    ('dealer_car_search', r'dealercarsearch', None),
    ('dealer_com', r'dealer\.com|ddc-site|static\.dealer\.com', None),
    ('rvt_websites', r'rvtrader.*dealer websites|rvt\.com|traderinteractive', None),
    ('arcane', r'arcane|arcanedigital', None),
    ('foxdealer', r'foxdealer', None),
    ('dealer_venom', r'dealervenom', None),
    ('wordpress', r'wp-content|wp-includes', None),
    ('shopify', r'cdn\.shopify\.com', None),
    ('wix', r'wix\.com|wixstatic', None),
    ('squarespace', r'squarespace', None),
]
def detect(html, url=''):
    h = (html or '')[:400000]
    low = h.lower()
    if re.match(r'https?://rv\.campingworld\.com', url or ''): return 'camping_world', 'host'
    if re.search(r'/product/[a-z0-9-]+-\d{6,}-\d+', low) and re.search(r'wp-content|interact', low): return 'interactrv', '/product/<slug>-<id>-<n> links'
    for name, pat, _ in SIGS:
        m = re.search(pat, low)
        if m: return name, m.group(0)[:60]
    return 'custom', None
