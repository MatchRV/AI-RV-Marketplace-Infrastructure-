"""Read RV Country's own stock header. Neither the chain menu nor a default
dealer name locates a unit. Use only the confirmed detail page from this check.
"""
import json
import re
from urllib.parse import urlsplit

HOSTS = {"rvcountry.com", "www.rvcountry.com"}
LOTS = {
    "WA": ("Buckley", "Fife", "Mount Vernon", "Sequim"),
    "OR": ("Coburg", "Tualatin", "Klamath Falls"),
    "CA": ("Fresno", "Clovis"),
    "AZ": ("Mesa", "Flagstaff", "Show Low", "Lakeside"),
    "NV": ("Sparks", "Laughlin"),
}
ALLOWED = {f"{city} {st}".lower(): (city, st) for st, cities in LOTS.items() for city in cities}
ALLOWED["mt vernon wa"] = ("Mount Vernon", "WA")
HEADER = re.compile(
    r"\bstock\s*#\s*([a-z0-9_-]+)\s*[·•|]?\s*"
    r"(?:class [abc]\+?|fifth wheel|toy hauler|travel trailer|truck camper|"
    r"motor home [abc]|folding camper|pop[- ]?up camper|destination trailer|camper van)"
    r"\s*[·•|]?\s*([a-z. ]{2,32}?),?\s+([a-z]{2})\b", re.I)
SUMMARY = re.compile(
    r"^(?:used|new)\s+.{1,180}?\s+for sale at RV Country\s*[-–—]\s*\$[\d,.]+"
    r"(?:\s+in\s+[a-z., ]{1,65})?\.?$", re.I)


def lot_for_stock(visible, stock, url):
    link = urlsplit(url)
    if link.hostname not in HOSTS or not link.path.startswith('/inventory/') or not stock:
        return None
    first = HEADER.search(visible)
    if not first or first[1].upper() != str(stock).strip().upper():
        return None
    place = ALLOWED.get(f"{first[2]} {first[3]}".lower().replace('.', ''))
    if not place:
        return None
    return dict(city=place[0], state=place[1], stock=first[1].upper())


def apply_lot(unit, fact):
    """Overlay current, stock-matched location or remove the unverified WA default."""
    if (unit.get("provenance", {}).get("dealerDomain") or "").lower() not in HOSTS:
        return
    d = unit["dealer"]
    # Recheck updates priceUsd independently. Discard only the synthetic one-line
    # summary, never the actual dealer's narrative or the structured price.
    if SUMMARY.fullmatch((unit.get("description") or "").strip()):
        unit["description"] = None
    lot = json.loads(fact) if fact else {}
    if not isinstance(lot, dict):
        lot = {}
    city, state = lot.get("city"), lot.get("state")
    if (isinstance(state, str) and city in LOTS.get(state, ()) and lot.get("stock")
            and lot["stock"] == str(unit.get("stockNumber") or "").strip().upper()):
        if (d.get("city"), d.get("state")) == (city, state):
            return
        slug = "mt.-vernon" if city == "Mount Vernon" else city.lower().replace(" ", "-")
        d.update(id="rvcountry.com:" + slug, name="RV Country", city=city, state=state,
                 lat=None, lng=None)
    elif not (d.get("city") or "").strip() or d["city"].strip().lower() in ("unknown", "unknown location"):
        d.update(id="rvcountry.com:unlocated", name="RV Country", city="", state="",
                 lat=None, lng=None)
