"""Classify one unit from ITS OWN listing page. Rules mirror the 2026-11-10 dealer re-check
(MatchRV/AI-RV-Marketplace-Infrastructure- lib/agent-core/scripts/recheck-2026-11-10/apply_gen.py + fetch.py):
 - HTTP 404/410 on the unit's stored listing URL -> gone (dead_page_gone).
 - 403 / 429-after-backoff / Cloudflare / captcha / bot wall -> bot_wall (never bypassed; host stopped for the run).
 - Identity: page VIN == stored VIN, or page stock/sku == stored stock, or (stored URL, no VIN conflict, year + make in
   h1/og:title/title). A VIN conflict never matches. Redirect off the unit URL onto a search, brand, or index page
   -> gone (dead_page_gone). No identity without that redirect -> unconfirmed, no change.
 - Visible "sale pending"/"pending sale" without sold wording -> held (sale_pending). Explicit sold wording or schema.org
   SoldOut/OutOfStock/Discontinued -> sold (dead_sold). On-order / arriving-soon / factory-order -> held (on_order).
 - Price = the unit's own price only (facts.py); MSRP/list is never the price. Own price > 60% off ours -> held
   (price_conflict_large); page price equal to the only MSRP -> held (price_unverified); no own price but MAP / unlock /
   call-for-price / MSRP-only -> held (price_unverified).
 - Otherwise live: lastSeenAt = verifiedAt = page read time (basis dealer_page_verified)."""
import re, os, sys
from urllib.parse import urlparse
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'recheck'))
import parse_generic as PG  # noqa: E402  (copied verbatim from the repo)
from facts import facts      # noqa: E402

UA = "Mozilla/5.0 (compatible; MatchRV-collector/1.0; +https://matchrv.com)"
BOT = re.compile(r'cf-chl|<title>\s*Just a moment|Attention Required! \| Cloudflare|/cdn-cgi/challenge-platform/h/|_Incapsula_Resource|px-captcha|captcha-delivery|datadome|<title>\s*One moment, please', re.I)
def walled(body):
    return bool(BOT.search(body[:200000])) or (len(body) < 30000 and re.search(r'challenges\.cloudflare\.com|g-recaptcha|hcaptcha', body, re.I) is not None)
VINOK = lambda v: bool(v) and re.fullmatch(r'[A-HJ-NPR-Z0-9]{17}', v.upper()) is not None
def pvin(x):
    for o in x.get('ld') or []:
        if VINOK(o.get('vin') or ''): return o['vin'].upper()
    for lab, v in x.get('labels') or []:
        if lab.lower() == 'vin' and VINOK(v): return v.upper()
    return None
def pstock(x):
    for o in x.get('ld') or []:
        if o.get('sku'): return str(o['sku']).strip().lower()
    for lab, v in x.get('labels') or []:
        if lab.lower().startswith('stock'): return v.strip().lower()
    return None

INDEX_PATH = re.compile(
    r'(?i)^(?:/|/index(?:\.html?)?|/home/?|/search(?:/|$)|/rv-search(?:/|$)|/inventory/?$|'
    r'/rvs/?$|/new-rvs/?$|/used-rvs/?$|/all-rvs/?$|/showroom/?$|'
    r'/(?:new-|used-)?rvs-for-sale/?$|/rv-inventory/?$|/all-inventory/?$|'
    r'/brands?(?:/|$)|/makes?(?:/|$)|/manufacturers?(?:/|$)|'
    r'/(?:new|used)-(?:rv|inventory)s?/?)$'
)
INDEX_QUERY = re.compile(r'(?i)(?:^|&)(?:q|query|search|keyword|keywords|s|make|brand|model)=')
UNITISH_PATH = re.compile(
    r'(?i)/(?:unit|detail|vehicle|product|inventory/unit)s?/|'
    r'stock[-=/][a-z0-9]|-i\d{3,}(?:/|$)|--x?inventorydetail|/(?:19|20)\d{2}-[a-z0-9-]{4,}'
)


def _norm_url(url):
    if not url:
        return None
    p = urlparse(url)
    host = (p.netloc or '').lower()
    if host.startswith('www.'):
        host = host[4:]
    path = p.path or '/'
    if path != '/' and path.endswith('/'):
        path = path[:-1]
    return host, path, p.query or ''


def redirected(listing_url, final_url):
    a, b = _norm_url(listing_url), _norm_url(final_url)
    return bool(a and b and a != b)


def index_like_url(url):
    """True when the landed URL is a homepage, search, brand, or inventory index."""
    n = _norm_url(url)
    if not n:
        return False
    _host, path, query = n
    if path in ('', '/'):
        return True
    if UNITISH_PATH.search(path):
        return False
    if INDEX_PATH.search(path):
        return True
    if query and INDEX_QUERY.search(query) and not UNITISH_PATH.search(path):
        return True
    # /rvs/travel-trailers, /inventory/new, brand slugs with no unit id
    parts = [x for x in path.split('/') if x]
    if parts and parts[0].lower() in ('search', 'brand', 'brands', 'make', 'makes', 'showroom'):
        return True
    if len(parts) <= 2 and parts and parts[0].lower() in ('inventory', 'rvs', 'rv', 'new', 'used') and not UNITISH_PATH.search(path):
        return True
    return False


def classify_page(unit, body, http, listing_url=None, final_url=None):
    """unit: {vin, stockNumber, year, make, price}. Returns dict(result, newStatus, reason, identity, price, priceRule, detail)."""
    if http in (404, 410):
        return dict(result='gone', newStatus='gone', reason='dead_page_gone', detail=f'HTTP {http}')
    if http == 403 or walled(body):
        return dict(result='bot_wall', detail=f'HTTP {http}')
    if http >= 500:
        return dict(result='fetch_error', detail=f'HTTP {http}')
    x = PG.parse(body, {})
    v = pvin(x); s = pstock(x)
    uvin = (unit.get('vin') or '').upper(); ustk = str(unit.get('stockNumber') or '').strip().lower()
    if v and VINOK(uvin) and v != uvin:
        return dict(result='unconfirmed', detail='vin_conflict_no_change')
    ident = None
    if v and uvin and v == uvin: ident = 'vin'
    elif s and ustk and s == ustk: ident = 'stock'
    else:
        names = ' '.join(filter(None, [x.get('h1'), x.get('ogTitle'), x.get('title')])).lower()
        mk = (unit.get('make') or '').lower().split()[0] if unit.get('make') else ''
        if unit.get('year') and str(unit['year']) in names and mk and mk in names: ident = 'title_year_make'
    if not ident:
        landed = final_url or listing_url
        if redirected(listing_url, final_url) and index_like_url(landed):
            return dict(result='gone', newStatus='gone', reason='dead_page_gone',
                        detail=f'redirected off the unit page to {landed}')
        return dict(result='unconfirmed', detail='identity_unconfirmed_no_change')
    ld = x.get('ld') or []
    vis = PG.txt(PG.strip_blocks(body[:600000]))
    vis = re.sub(r'(?i)view our\s+sold\s*-\s*sale pending\s+inventory|sold\s*-\s*sale pending\s+inventory', '', vis)
    hh = (x.get('h1') or '')[:60]; hi = vis.find(hh) if hh else -1
    win = vis[max(0, hi - 400):hi + 4000] if hi >= 0 else ''
    pend = re.search(r'(?i)\b(?:sale pending|pending sale)\b', win) if win else None
    soldx = re.search(r'(?i)\b(?:this (?:vehicle|unit|rv|coach|trailer|camper) (?:has been|is|was) sold\b(?!\s*[\"\u201c\u201d]?\s*as[\s-]*is)|has been sold\b|sold!)', win) if win else None
    avs = [o.get('avail') for o in ld][:2]; ldgone = any(o.get('avail') in ('SoldOut', 'OutOfStock', 'Discontinued') for o in ld)
    if pend and not soldx:
        return dict(result='sale_pending', newStatus='held', reason='sale_pending', identity=ident, detail=f"own page text {pend.group(0)!r}; schema avail {avs}")
    if soldx or ldgone:
        return dict(result='sold', newStatus='sold', reason='dead_sold', identity=ident, detail=f"own page text {soldx.group(0) if soldx else None!r}; schema avail {avs}")
    badges = ' '.join((x.get('unitTags') or []) + (x.get('photoBadges') or []) + [str(x.get('lotStatus') or '')])
    if x.get('factoryOrderText') or re.search(r'(?i)on\s*order|available\s+to\s+order|arriving\s+soon|in\s*transit|coming\s+soon|pre-?order', badges):
        return dict(result='on_order', newStatus='held', reason='on_order', identity=ident, detail=(x.get('factoryOrderText') or badges)[:100])
    f, q = facts(x); old = unit.get('price')
    p = f.get('price'); ambig = False
    if not p:
        SL = {'sale price','our price','your price','internet price','special price','now','cash price','clearance price','price'}
        vals = {pv for l, pv in (x.get('priceLabels') or []) if l.lower() in SL and pv and pv >= 500}
        if len(vals) == 1: p = list(vals)[0]; q['price'] = 'single labelled sale/our/internet price on the page'
        elif len(vals) > 1: ambig = True
    price = None
    if p and p >= 500:
        if old and abs(p - old) / old > 0.6:
            return dict(result='price_held', newStatus='held', reason='price_conflict_large', identity=ident, detail=f'page own price {p} vs stored {old}')
        if f.get('pageMsrps') and any(abs(m - p) < 0.5 for m in f['pageMsrps']):
            return dict(result='price_held', newStatus='held', reason='price_unverified', identity=ident, detail=f'page price {p} equals the only MSRP/list shown')
        price = int(p) if float(p).is_integer() else round(p, 2)
    elif not ambig:
        mapish = re.search(r'(?i)\bMAP\b(?:\s*price)?\s*:?\s*\$|unlock\s+(?:your\s+|the\s+)?(?:pricing|price)|see\s+(?:the\s+)?price\s+in\s+cart|get\s+(?:your\s+)?(?:e-?price|internet\s+price)|call\s+for\s+(?:price|pricing)|request\s+(?:a\s+)?(?:price|quote)', vis)
        listonly = [1 for l, pv in (x.get('priceLabels') or []) if l.lower() in ('msrp', 'list price', 'retail price') and pv]
        if mapish or listonly:
            return dict(result='price_held', newStatus='held', reason='price_unverified', identity=ident,
                        detail=('MAP/unlock/call text: ' + mapish.group(0)[:60]) if mapish else 'page shows only MSRP/List Price')
    return dict(result='live', newStatus='active', reason='dealer_page_verified', identity=ident, price=price,
                priceRule=q.get('price') if price else None, detail='price_ambiguous_left' if ambig else None)
