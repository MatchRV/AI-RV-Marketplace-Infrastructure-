"""Build a CanonicalUnit (lib/agent-core/src/types.ts) from a dealer listing page, structured data first.
Only what the page states; unknown stays null. Same admission rules as the repo's Nov 9-10 dealer-website batch:
a unit needs year, make, model, a dealer-stated RV type, condition, a dealer-stated price, >= 1 photo, a VIN or stock
number and a determinable lot; otherwise it is rejected with a reason (never guessed)."""
import re, json, os, sys
from urllib.parse import urlparse
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'recheck'))
import parse_generic as PG  # noqa
from facts import facts      # noqa
from rvtype import norm_type, url_type  # noqa
import pp_parse              # noqa
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sleeps as SL          # noqa
VINOK = lambda v: bool(v) and re.fullmatch(r'[A-HJ-NPR-Z0-9]{17}', v.upper()) is not None
NULLF = lambda note=None: ({'value': None, 'source': None, 'confidence': None, 'note': note} if note else {'value': None, 'source': None, 'confidence': None})
NOTES = {'bunkhouse': 'Bunk layout not stated.', 'entryDoors': 'Entry-door count not stated by dealer.', 'solar': 'Dealer text does not mention solar either way.',
         'lithiumBattery': 'Battery chemistry not stated by dealer.', 'generator': 'Generator not mentioned by dealer.', 'fourSeason': 'Four-season capability not stated.',
         'outdoorKitchen': 'Outdoor kitchen not stated.'}
NUMF = ['lengthFt', 'dryWeightLbs', 'gvwrLbs', 'hitchWeightLbs', 'sleeps', 'slideouts', 'freshWaterGal', 'greyWaterGal', 'blackWaterGal']
MISSING = ["off-grid power (solar/generator)", "battery chemistry", "fresh water capacity", "grey water capacity", "black water capacity", "four-season construction"]
def slug(s): return re.sub(r'[^a-z0-9]+', '-', (s or '').lower()).strip('-')
def norm_city(s): return re.sub(r'[^a-z]', '', (s or '').lower())

def pick_dealer(refs, city, state, url=None, title=None):
    """refs: dealer refs known for this listing host. Returns (ref, how) or (None, reason)."""
    if not refs: return None, 'no_dealer_for_host'
    if state and len(state) > 2: state = next((k for k, v in STATES.items() if v == slug(state)), state)   # 'Tennessee' -> 'TN'
    if city and state:
        m = [r for r in refs if norm_city(r.get('city')) == norm_city(city) and (r.get('state') or '').upper() == state.upper()]
        if len(m) == 1: return m[0], 'lot_city_state'
    if len(refs) == 1: return refs[0], 'single_lot_host'
    # several lots: the unit's own URL path or page <title> naming exactly one lot's city (or state) decides; otherwise rejected
    path = slug(urlparse(url).path) if url else ''
    for how, hay in (('url_city', path), ('title_city', slug(title or ''))):
        if not hay: continue
        m = {r['dealerId']: r for r in refs if r.get('city') and re.search(r'(?:^|-)' + re.escape(slug(r['city'])) + r'(?:-|$)', hay)}
        if len(m) == 1: return next(iter(m.values())), how
    if path:
        m = {r['dealerId']: r for r in refs if r.get('state') and STATES.get(r['state'].upper()) and re.search(r'(?:^|-)' + STATES[r['state'].upper()] + r'(?:-|$)', path)}
        if len(m) == 1: return next(iter(m.values())), 'url_state'
    return None, 'lot_not_determined'
STATES = {k: slug(v) for k, v in {'AL': 'Alabama', 'AK': 'Alaska', 'AZ': 'Arizona', 'AR': 'Arkansas', 'CA': 'California', 'CO': 'Colorado', 'CT': 'Connecticut', 'DE': 'Delaware',
  'FL': 'Florida', 'GA': 'Georgia', 'HI': 'Hawaii', 'ID': 'Idaho', 'IL': 'Illinois', 'IN': 'Indiana', 'IA': 'Iowa', 'KS': 'Kansas', 'KY': 'Kentucky', 'LA': 'Louisiana',
  'ME': 'Maine', 'MD': 'Maryland', 'MA': 'Massachusetts', 'MI': 'Michigan', 'MN': 'Minnesota', 'MS': 'Mississippi', 'MO': 'Missouri', 'MT': 'Montana', 'NE': 'Nebraska',
  'NV': 'Nevada', 'NH': 'New Hampshire', 'NJ': 'New Jersey', 'NM': 'New Mexico', 'NY': 'New York', 'NC': 'North Carolina', 'ND': 'North Dakota', 'OH': 'Ohio',
  'OK': 'Oklahoma', 'OR': 'Oregon', 'PA': 'Pennsylvania', 'RI': 'Rhode Island', 'SC': 'South Carolina', 'SD': 'South Dakota', 'TN': 'Tennessee', 'TX': 'Texas',
  'UT': 'Utah', 'VT': 'Vermont', 'VA': 'Virginia', 'WA': 'Washington', 'WV': 'West Virginia', 'WI': 'Wisconsin', 'WY': 'Wyoming'}.items()}

def extract(body, url, host):
    """Structured extraction. Returns dict of page-stated values + provenance notes."""
    # schema.org vehicle subtypes the repo parser does not list (e.g. nirvc.com uses BusOrCoach) are read as Vehicle
    x = PG.parse(re.sub(r'("@type"\s*:\s*")(BusOrCoach|MotorizedVehicle|Motorcycle)(")', r'\1Vehicle\3', body), {})
    f, q = facts(x)
    ld = x.get('ld') or []
    o = next((l for l in ld if l.get('vin') or l.get('sku') or l.get('price')), ld[0] if ld else {})
    e = {'x': x, 'facts': f, 'quotes': q}
    e['parser'] = 'jsonld' if any(l.get('vin') or l.get('sku') or l.get('price') or l.get('mfg') or l.get('brand') for l in (x.get('ld') or [])) else 'page_labels'
    e['vin'] = next((l['vin'].upper() for l in ld if VINOK(l.get('vin') or '')), None)
    if not e['vin']:
        e['vin'] = next((v.upper() for lab, v in x.get('labels') or [] if lab.lower() == 'vin' and VINOK(v)), None)
    e['stock'] = next((str(l['sku']).strip() for l in ld if l.get('sku')), None) or next((v.strip() for lab, v in x.get('labels') or [] if lab.lower().startswith('stock')), None)
    ia = x.get('ia') or {}
    if not e['stock'] and ia.get('stocknumber'): e['stock'] = ia['stocknumber']
    title = next((c for c in (x.get('h1'), o.get('name'), x.get('ogTitle'), x.get('title')) if c and len(re.findall(r'[A-Za-z]', c)) >= 3), None)
    e['title'] = re.sub(r'\s+Stock\s*#.*$', '', re.sub(r'\s+', ' ', title)).strip()[:200] if title else None
    if e['title']: e['title'] = re.sub(r'^(?:new|used|pre-owned)\s+(?=(?:19|20)\d\d\b)', '', e['title'], flags=re.I)
    yr = o.get('year')
    try: yr = int(str(yr)[:4]) if yr else None
    except Exception: yr = None
    if not yr and e['title']:
        m = re.search(r'\b(19[5-9]\d|20[0-2]\d)\b', e['title']); yr = int(m.group(1)) if m else None
    e['year'] = yr
    mfg, brand, model = o.get('mfg'), o.get('brand'), o.get('model')
    e['make'] = mfg or brand
    e['model'] = (f'{brand} {model}' if model else brand) if (mfg and brand and brand.lower() != mfg.lower()) else model
    e['rvType'] = f.get('type'); e['rvTypeQuote'] = q.get('type')
    e['condition'] = f.get('cond'); e['condQuote'] = q.get('cond')
    e['price'] = f.get('price'); e['priceQuote'] = q.get('price')
    e['msrp'] = f.get('msrp')
    e['images'] = (o.get('images') or [])[:15]
    e['description'] = o.get('desc')
    e['avail'] = f.get('avail')
    lot = x.get('iaLot') or [None, None]
    sel = o.get('seller') or {}
    e['lotCity'], e['lotState'] = lot[0] or sel.get('city'), lot[1] or sel.get('state')
    if 'campingworld.com' in host:
        e['parser'] = 'jsonld+camping_world_page_data'
        cw = pp_parse.cw(body, {'finalUrl': url})
        if o.get('name'): e['title'] = re.sub(r'\s+', ' ', o['name']).strip()[:200]
        stk = e['stock'] or cw.get('h1Stock')
        # the unit's own asset record in the page data (matched by stock number), not similar-unit cards
        for m in re.finditer(r'rvClass\\":\\"([^\\]*)', body):
            w = body[max(0, m.start() - 2500):m.start() + 2500]
            kv = dict(re.findall(r'(stockNumber|make|brand|model)\\":\\"([^\\]{0,60})', w))
            if stk and kv.get('stockNumber') == str(stk):
                if kv.get('make'): e['make'] = kv['make'].upper()
                if kv.get('brand'): e['model'] = (kv['brand'] + (' ' + kv['model'] if kv.get('model') else '')).upper()
                code = m.group(1).lower()
                t = {'a': 'class_a', 'b': 'class_b', 'c': 'class_c', 'tt': 'travel_trailer', 'fw': 'fifth_wheel'}.get(code)
                if t and not e['rvType']: e['rvType'] = t; e['rvTypeQuote'] = f'Camping World unit record rvClass "{m.group(1)}"'
                break
        if not e['rvType']:
            descs = {m.group(1) for m in re.finditer(r'rvClass\\":\\"([^\\]{3,40} - [^\\]{3,40})', body)}
            ts = {norm_type(d) for d in descs} - {None}
            if len(ts) == 1: e['rvType'] = ts.pop(); e['rvTypeQuote'] = f'Camping World rvClass "{sorted(descs)[0]}"'
        e['lotCity'] = e['lotCity'] or cw.get('h1City'); e['lotState'] = e['lotState'] or cw.get('h1State')
        e['stock'] = e['stock'] or cw.get('h1Stock'); e['condition'] = e['condition'] or cw.get('h1Condition')
        if cw.get('h1Condition') and not e['condQuote']: e['condQuote'] = 'listing h1 condition word'
        if not e['price'] and cw.get('cpSale'): e['price'] = cw['cpSale']; e['priceQuote'] = 'page clearPrice salePrice'
        e['vin'] = e['vin'] or (cw.get('ldVin').upper() if VINOK(cw.get('ldVin') or '') else None)
    if ia and not ld:   # InteractRV pages without JSON-LD: page data attributes (data-*) on the unit element
        e['parser'] = 'interactrv_page_data'
        brand = (ia.get('brand') or '').strip()
        t = re.sub(r'^(?:new|used|pre-owned|certified)\s+', '', e['title'] or '', flags=re.I)
        m = re.match(r'(?:19|20)\d\d\s+(.+?)\s+' + re.escape(brand) + r'\b', t, re.I) if brand else None
        if not e['make'] and m and 0 < len(m.group(1)) <= 40:
            e['make'] = re.sub(r'\s+RVs?$', '', m.group(1).strip(), flags=re.I); e['model'] = e['model'] or brand; e['makeQuote'] = f'listing title "{e["title"]}" + InteractRV data-brand "{brand}"'
        if not e['price']:
            pl = [v for lab, v in x.get('priceLabels') or [] if v and v >= 500]
            if pl: e['price'] = min(pl); e['priceQuote'] = 'InteractRV page price label'
        if not e['images']:
            imgs = re.findall(r'<meta property="og:image" content="([^"]+)"', body) + re.findall(r'https://assets\.interactcp\.com/[^"\' ]+/unit_photo/[^"\' ]+\.(?:jpe?g|png|webp)', body)
            e['images'] = [i for i in dict.fromkeys(imgs) if '/na.jpg' not in i][:15]
    if not ia and 'campingworld.com' not in host:   # generic dealer sites: page-stated values only, unknown stays null
        if not e['price']:
            pl = x.get('priceLabels') or []
            sale = {v for lab, v in pl if v and v >= 500 and re.match(r'(?i)(sale|our|your|internet|special|clearance|cash|now)', lab)}
            plain = {v for lab, v in pl if v and v >= 500 and lab.lower() == 'price'}
            pick = sale if sale else plain
            if len(pick) == 1: e['price'] = pick.pop(); e['priceQuote'] = 'page price label' + (' (sale/our price)' if sale else ''); e['parser'] += '+price_label'
        if not e['images']:
            og = [i for i in re.findall(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)', body) + re.findall(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']', body)
                  if i.startswith('http') and not re.search(r'logo|placeholder|default|no[-_]?image|coming[-_]?soon|favicon|banner', i, re.I)]
            if og: e['images'] = list(dict.fromkeys(og))[:15]; e['parser'] += '+og_image'
    e['sleeps'] = SL.extract(body)            # page-stated only (JSON-LD additionalProperty or a labeled spec row), else None
    e['floorplanCode'] = SL.floorplan_code(e.get('model'), e.get('title'))
    e['soldText'] = x.get('soldText'); e['factoryOrder'] = x.get('factoryOrderText')
    return e

def missing_core(e):
    return [k for k in ('year', 'make', 'model', 'rvType', 'condition') if not e.get(k)]

def build(e, url, host, refs, observed, run_id, gem=None, method='gcp_discovery_dealer_sitemap'):
    """Returns (unit_doc, facts_rows, None) or (None, None, reject_reason)."""
    if e.get('avail') in ('SoldOut', 'OutOfStock', 'Discontinued') or e.get('soldText'): return None, None, 'sold_or_pending_on_page'
    if e.get('factoryOrder'): return None, None, 'factory_order'
    src = {}
    for k in ('year', 'make', 'model', 'rvType', 'condition'):
        if e.get(k): src[k] = 'structured'
        elif gem and gem.get(k): e[k] = gem[k]; src[k] = 'gemini'
    if e.get('rvType'): e['rvType'] = norm_type(e['rvType'])
    if e.get('condition') not in ('new', 'used'): e['condition'] = None
    miss = missing_core(e)
    if miss: return None, None, 'missing_' + '_'.join(miss)
    if not (e.get('price') and e['price'] >= 500): return None, None, 'no_dealer_price'
    if not e.get('images'): return None, None, 'no_photo'
    if not (e.get('vin') or e.get('stock')): return None, None, 'no_vin_or_stock'
    ref, how = pick_dealer(refs, e.get('lotCity'), e.get('lotState'), url, (e.get('x') or {}).get('title'))
    if not ref: return None, None, how
    if ref.get('state') and ref['state'].upper() not in STATES and ref['state'].upper() != 'DC': return None, None, 'non_us_dealer'   # prices would not be USD
    dealer = {'id': ref['dealerId'], 'name': ref['name'], 'city': ref['city'], 'state': ref['state'], 'lat': ref.get('lat'), 'lng': ref.get('lng'), 'website': ref.get('website')}
    did = ref['dealerId']
    uid = f"vin:{e['vin']}" if e.get('vin') else f"stk:{did}:{e['stock']}"
    obs = observed
    def F(v, source, conf, note=None):
        d = {'value': v, 'source': source, 'confidence': conf}
        if note: d['note'] = note
        d['sourceUrl'] = url; d['observedAt'] = obs
        return d
    price = int(e['price']) if float(e['price']).is_integer() else round(e['price'], 2)
    msrp = e.get('msrp')
    u = {'id': uid, 'vin': e.get('vin'), 'stockNumber': e.get('stock'), 'title': e.get('title') or f"{e['year']} {e['make']} {e['model']}",
         'year': e['year'], 'make': e['make'], 'model': e['model'], 'trim': None, 'floorplanCode': e.get('floorplanCode'), 'rvType': e['rvType'], 'condition': e['condition'],
         'status': 'available' if e.get('avail') == 'InStock' else 'unknown',
         'priceUsd': F(price, 'dealer_listing', 'high', f"Dealer's price on the unit's own listing page ({e.get('priceQuote') or 'own price'}); not MSRP."),
         'msrpUsd': F(int(msrp), 'dealer_listing', 'high', 'unit element MSRP') if msrp else NULLF()}
    for k in NUMF: u[k] = NULLF()
    sl = e.get('sleeps')
    if sl:
        rng = f"; range {sl['min']}-{sl['max']}" if sl.get('min') and sl.get('max') else ''
        u['sleeps'] = F(sl['value'], 'dealer_listing', 'medium' if sl['method'] == 'text_conflict' else 'high',
                        f"Stated on the dealer's listing page: \"{sl['quote']}\"{rng}.")
    for k, n in NOTES.items(): u[k] = NULLF(n)
    u['boondocking'] = {'score': None, 'knownInputs': [], 'missingInputs': list(MISSING)}
    u['dealer'] = dealer; u['images'] = e['images']; u['description'] = (e.get('description') or None); u['features'] = []
    u['provenance'] = {'sourceKind': 'dealer_website_snapshot', 'dealerDomain': ref.get('dealerDomain') or host.replace('www.', ''), 'firstSeenAt': obs, 'lastSeenAt': obs,
                       'listingUrl': url, 'harvestMethod': method, 'lastSeenBasis': 'dealer_page_verified'}
    facts_rows = []
    def fr(field, value, source, conf, note):
        facts_rows.append({'unitId': uid, 'field': field, 'value': json.dumps(value), 'source': source, 'confidence': conf, 'sourceUrl': url,
                           'observedAt': obs, 'note': note, 'runId': run_id, 'insertedAt': obs})
    fr('priceUsd', price, 'dealer_listing', 'high', e.get('priceQuote'))
    if msrp: fr('msrpUsd', int(msrp), 'dealer_listing', 'high', 'unit element MSRP')
    for k in ('year', 'make', 'model', 'rvType', 'condition'):
        g = src.get(k) == 'gemini'
        fr(k, e[k], 'derived_text' if g else 'dealer_listing', 'medium' if g else 'high',
           ('Vertex Gemini read from the page text (fallback)' if g else {'rvType': e.get('rvTypeQuote'), 'condition': e.get('condQuote')}.get(k) or 'schema.org / page structured data'))
    if e.get('vin'): fr('vin', e['vin'], 'dealer_listing', 'high', 'page structured data')
    if e.get('stock'): fr('stockNumber', e['stock'], 'dealer_listing', 'high', 'page structured data')
    if sl: fr('sleeps', sl['value'], 'dealer_listing', 'medium' if sl['method'] == 'text_conflict' else 'high',
              json.dumps({'quote': sl['quote'], 'method': sl['method'], 'min': sl.get('min'), 'max': sl.get('max')}))
    if e.get('floorplanCode'): fr('floorplanCode', e['floorplanCode'], 'derived_model_code', 'medium', 'parsed from the model/title text')
    fr('provenance.lastSeenAt', obs, 'dealer_listing', 'high', 'discovered: own listing page read and live')
    fr('dealer.id', did, 'dealer_listing', 'high', f'lot by {how}')
    fr('provenance.harvest', {'source': method, 'url': url, 'fetched_at': obs, 'parser': e.get('parser') + ('+gemini' if gem else '')}, 'dealer_listing', 'high',
       'how this unit was found and read')
    return u, facts_rows, None
