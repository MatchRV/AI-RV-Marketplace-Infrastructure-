/**
 * Offline lead-photo scan. URL classification and shared-banner detection only.
 * Never fetches or decodes images.
 *
 * Run: pnpm --filter @workspace/api-server exec tsx scripts/scan-lead-photos.ts
 */
import { isFloorplanUrl, isUnusableLeadPhotoUrl, photoLedLead } from "@workspace/agent-core";
import { getInventory } from "../src/services/agent-inventory";
import { presentListingPhotos, presentPhotoLedLead } from "../src/services/listing-photo-present";
import { sharedBannerUrls } from "../src/services/shared-banner-photos";

const units = getInventory().units;
const banners = sharedBannerUrls();

let valid = 0;
let excluded = 0;
let repaired = 0;
let floorplanOnly = 0;
const samples: Array<Record<string, unknown>> = [];

for (const unit of units) {
  const original = (unit.images ?? []).filter((url) => typeof url === "string");
  const originalLead = original[0];
  const presented = presentListingPhotos(original);
  const lead = presentPhotoLedLead(original);
  if (lead) {
    valid += 1;
    if (originalLead && originalLead !== lead) repaired += 1;
  } else {
    excluded += 1;
    if (presented.length === 1 && isFloorplanUrl(presented[0])) floorplanOnly += 1;
  }
  if (samples.length < 12 && originalLead && (isUnusableLeadPhotoUrl(originalLead) || isFloorplanUrl(originalLead) || banners.has(originalLead.split("?")[0].toLowerCase()) || (lead && lead !== originalLead))) {
    samples.push({
      id: unit.id,
      title: unit.title,
      dealer: unit.dealer.name,
      originalLead,
      newLead: lead ?? null,
      photoLed: Boolean(photoLedLead(original)),
    });
  }
}

const namedNeedles = [
  { label: "IROK floorplan", test: (u: { id: string; title: string; make: string; images?: string[] }) => /irok/i.test(`${u.make} ${u.title}`) && /tech_drawing|floor.?plan/i.test(u.images?.[0] ?? "") },
  { label: "dealer fee promo", test: (u: { images?: string[] }) => /nodealerfee|dealer[-_]?fee|feesbanner/i.test(u.images?.[0] ?? "") },
  { label: "Dynamax Isata 6", test: (u: { title: string; model: string }) => /isata\s*6/i.test(`${u.model} ${u.title}`) },
  { label: "Poulsbo building", test: (u: { images?: string[] }) => (u.images ?? []).some((url) => url.includes("images.poulsborv.com/cdn/prod/rvs.webp")) },
  { label: "Sumner logo", test: (u: { images?: string[] }) => (u.images ?? []).some((url) => url.includes("sumnerrv/images/images_202602180600095020334499")) },
  { label: "Apache floorplan", test: (u: { dealer: { name: string }; images?: string[] }) => /apache/i.test(u.dealer.name) && /tech_drawing|floor.?plan/i.test(u.images?.[0] ?? "") },
];
const namedHits = namedNeedles.flatMap((needle) => {
  const hits = units.filter((u) => needle.test(u)).slice(0, 4);
  return hits.map((u) => ({
    label: needle.label,
    id: u.id,
    title: u.title,
    dealer: u.dealer.name,
    originalLead: u.images?.[0] ?? null,
    newLead: presentPhotoLedLead(u.images) ?? null,
    gallery: presentListingPhotos(u.images).slice(0, 4),
  }));
});

console.log(JSON.stringify({
  units: units.length,
  valid,
  excluded,
  repaired,
  floorplanOnly,
  sharedBanners: banners.size,
  samples,
  namedHits,
}, null, 2));
