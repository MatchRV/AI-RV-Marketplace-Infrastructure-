/**
 * Database-free candidate source for the AI Outfitter.
 *
 * The Outfitter normally selects candidates with a raw SQL query against the
 * `listings` table. On a deployment that runs without a database
 * (DISABLE_DB=1 — see lib/db DB_MODE), that table does not exist, so the
 * chat would 503 the moment the conversation reached the matching stage.
 *
 * The listings table is itself seeded from the committed inventory snapshot
 * (see lib/seed-embedded.ts), so the honest fix is to read the same snapshot
 * directly and project it into the exact snake_case row shape the raw query
 * returns. The mapping below mirrors seed-embedded's `toRow` field for field,
 * plus the column defaults the database would have applied — so both paths
 * feed the ranking pipeline identical data.
 *
 * Honesty rules carried over unchanged: no fabricated market values, deal
 * scores, or days-on-market. Expanded inventory can lack photos or dealer
 * coordinates; preserve empty photos and null coordinates without fabrication.
 */

import { listingDescription, type CanonicalUnit } from "@workspace/agent-core";
import { perSnapshot } from "./agent-inventory";

/** A row shaped like `SELECT * FROM listings` returns it. */
export type ListingRow = Record<string, unknown>;

function toRow(u: CanonicalUnit, dealerId: number): ListingRow {
  return {
    // Canonical snapshot id (a string) rather than a serial — this deployment
    // has no listings table for a numeric id to refer to.
    id: u.id,
    title: u.title,
    make: u.make,
    model: u.model,
    year: u.year,
    type: u.rvType,
    price: u.orderOnly === true ? 0 : (u.priceUsd.value ?? 0),
    market_value: u.orderOnly === true ? 0 : (u.priceUsd.value ?? 0),
    deal_savings: 0,
    length: u.lengthFt.value,
    // Unknown slides and sleeps stay null. A missing count is not 0 slides or 2 sleeps.
    slides: u.slideouts.value ?? null,
    sleeps: u.sleeps.value ?? null,
    length_source: u.lengthFt.source,
    length_source_url: u.lengthFt.sourceUrl ?? u.provenance.listingUrl ?? null,
    sleeps_source: u.sleeps.source,
    sleeps_source_url: u.sleeps.sourceUrl ?? u.provenance.listingUrl ?? null,
    dry_weight_source: u.dryWeightLbs.source,
    dry_weight_source_url: u.dryWeightLbs.sourceUrl ?? u.provenance.listingUrl ?? null,
    gvwr_source: u.gvwrLbs.source,
    gvwr_source_url: u.gvwrLbs.sourceUrl ?? u.provenance.listingUrl ?? null,
    slides_source: u.slideouts.source,
    listing_url: u.provenance.listingUrl ?? null,
    location: u.dealer.id === "rvcountry.com:unlocated" ? "Confirm location with dealer" : `${u.dealer.city}, ${u.dealer.state}`,
    state: u.dealer.state,
    dealer_name: u.dealer.name,
    dealer_id: dealerId,
    images: u.images,
    condition: u.condition,
    is_new: u.condition === "new",
    vin: u.vin,
    order_only: u.orderOnly === true,
    description: listingDescription(u.description),
    features: u.features,
    bunkhouse: u.bunkhouse.value,
    dry_weight: u.dryWeightLbs.value,
    gvwr: u.gvwrLbs.value,
    hitch_weight: u.hitchWeightLbs.value,
    fresh_water: u.freshWaterGal.value,
    grey_water: u.greyWaterGal.value,
    black_water: u.blackWaterGal.value,
    // Tri-state: unknown stays null (never shown as "no generator").
    generator: u.generator.value ?? null,
    solar: u.solar.value === null ? null : u.solar.value === "installed",
    solar_installed: u.solar.value === null ? null : u.solar.value === "installed",
    solar_ready: u.solar.value === null ? null : u.solar.value !== "none",
    four_season: u.fourSeason.value,
    // Unknown stays unknown. A missing amenity is not "no outdoor kitchen".
    outdoor_kitchen: u.outdoorKitchen.value ?? null,
    boondocking_score: u.boondocking.score,
    latitude: u.dealer.lat,
    longitude: u.dealer.lng,
    // Column defaults the database would supply (schema/listings.ts).
    deal_score: "fair_deal",
    days_on_market: 0,
    is_featured: false,
    // Not in the snapshot: unknown, not assumed.
    awning: null,
    washer_dryer: null,
  };
}

/** The snapshot projected into listing rows, built once per loaded snapshot and cached. */
export const getListingRows = perSnapshot((inv): ListingRow[] => {
  // Dealer ids mirror seed-embedded: 1-based order of first appearance.
  const dealerIds = new Map<string, number>();
  const rows = inv.units.map((u) => {
    let id = dealerIds.get(u.dealer.id);
    if (id === undefined) {
      id = dealerIds.size + 1;
      dealerIds.set(u.dealer.id, id);
    }
    return toRow(u, id);
  });
  console.log(
    `[outfitter] no database — matching against ${rows.length} snapshot listings`,
  );
  return rows;
});
