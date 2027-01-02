/**
 * Verified 2027 Tiffin Allegro HD 32 UD facts for the Luxury Tampa landing page.
 * Only the fields listed here may appear in HTML, JSON-LD, or inventory matching.
 * No price, stock, MSRP, dealer, or unverified equipment.
 */
import { publicListingId, type CanonicalUnit } from "@workspace/agent-core";
import { escapeHtml, safeJsonLd } from "./listing-seo";
import { classifyLuxuryPhotos } from "./luxury-photos";
import { getCachedPhotoVerdicts, getFailedLuxuryPhotoUrls } from "../services/luxury-photo-validator";
import { getScreenedInventory } from "../services/screened-inventory";

export const ALLEGRO_HD_PATH = "/tiffin/allegro-hd-32-ud";
export const ALLEGRO_HD_CANONICAL = "https://luxury.matchrv.com/tiffin/allegro-hd-32-ud";
export const ALLEGRO_HD_TITLE = "2027 Tiffin Allegro HD 32 UD";
export const ALLEGRO_HD_DESCRIPTION =
  "Verified facts for the 2027 Tiffin Allegro HD 32 UD: Ford F-600 4x4 chassis, 6.7L diesel, 330 hp, 2 slides, 84-inch ceiling, 600W solar, 85 gal fresh water, and Starlink prep. Request a MatchRV price alert.";
export const ALLEGRO_HD_MODEL = "Allegro HD 32 UD";
export const ALLEGRO_HD_YEAR = 2027;
export const ALLEGRO_HD_MAKE = "Tiffin";

export const ALLEGRO_HD_SPECS = [
  { label: "Chassis", value: "Ford F-600 4x4" },
  { label: "Engine", value: "6.7L diesel" },
  { label: "Horsepower", value: "330 hp" },
  { label: "Slides", value: "2 slides" },
  { label: "Ceiling", value: '84" ceiling' },
  { label: "Solar", value: "600W solar" },
  { label: "Fresh water", value: "85 gal fresh water" },
  { label: "Connectivity", value: "Starlink prep" },
] as const;

const IMAGE = "https://matchrv.com/home-assets/hero-night.webp";

export function allegroHdJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["Product", "Vehicle"],
        name: ALLEGRO_HD_TITLE,
        brand: { "@type": "Brand", name: ALLEGRO_HD_MAKE },
        manufacturer: { "@type": "Organization", name: "Tiffin Motorhomes" },
        model: ALLEGRO_HD_MODEL,
        vehicleModelDate: String(ALLEGRO_HD_YEAR),
        additionalProperty: ALLEGRO_HD_SPECS.map((spec) => ({
          "@type": "PropertyValue",
          name: spec.label,
          value: spec.value,
        })),
        url: ALLEGRO_HD_CANONICAL,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "MatchRV Luxury", item: "https://luxury.matchrv.com/" },
          { "@type": "ListItem", position: 2, name: "Tiffin diesel coaches", item: "https://luxury.matchrv.com/tiffin-diesel" },
          { "@type": "ListItem", position: 3, name: ALLEGRO_HD_TITLE, item: ALLEGRO_HD_CANONICAL },
        ],
      },
    ],
  };
}

export function renderAllegroHdPage(html: string): string {
  const title = escapeHtml(`${ALLEGRO_HD_TITLE} | MatchRV Luxury`);
  const description = escapeHtml(ALLEGRO_HD_DESCRIPTION);
  const specs = ALLEGRO_HD_SPECS.map(
    (spec) => `<div><dt>${escapeHtml(spec.label)}</dt><dd>${escapeHtml(spec.value)}</dd></div>`,
  ).join("");
  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    `<link rel="canonical" href="${ALLEGRO_HD_CANONICAL}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="MatchRV">',
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${ALLEGRO_HD_CANONICAL}">`,
    `<meta property="og:image" content="${IMAGE}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${title}">`,
    `<meta name="twitter:description" content="${description}">`,
    `<meta name="twitter:image" content="${IMAGE}">`,
    `<script type="application/ld+json" id="matchrv-luxury-ssr-jsonld">${safeJsonLd(allegroHdJsonLd())}</script>`,
  ].join("\n");
  const root = `<div id="root"><main><nav><a href="https://luxury.matchrv.com/">MatchRV Luxury</a> · <a href="https://luxury.matchrv.com/tiffin-diesel">Tiffin diesel coaches</a></nav><h1>${escapeHtml(ALLEGRO_HD_TITLE)}</h1><p>${description}</p><dl>${specs}</dl><p>MatchRV does not publish a price for this coach. Request a price alert for verified pricing updates.</p><p><a href="https://matchrv.com/privacy">Privacy</a> · <a href="https://matchrv.com/terms">Terms</a></p></main></div>`;
  return html
    .replace(/<title>[^<]*<\/title>/gi, "")
    .replace(/<meta\s+(?:data-rh="true"\s+)?(?:name="description"|property="og:(?:type|site_name|title|description|url|image)"|name="twitter:(?:card|title|description|image)")[^>]*>/gi, "")
    .replace(/<link\s+(?:data-rh="true"\s+)?rel="canonical"[^>]*>/gi, "")
    .replace(/<\/head>/i, `${tags}\n</head>`)
    .replace(/<div id="root"><\/div>/i, root);
}

function unitText(unit: CanonicalUnit): string {
  return [unit.make, unit.model, unit.trim, unit.floorplanCode, unit.title].filter(Boolean).join(" ");
}

/** True only when the stored identity names Allegro HD and the 32 UD floorplan. */
export function isAllegroHd32UdUnit(unit: Pick<CanonicalUnit, "make" | "model" | "trim" | "floorplanCode" | "title">): boolean {
  const make = String(unit.make ?? "");
  const blob = unitText(unit as CanonicalUnit);
  if (!/\btiffin\b/i.test(make) && !/\btiffin\b/i.test(blob)) return false;
  if (!/\ballegro\s*hd\b/i.test(blob)) return false;
  return /\b32\s*ud\b/i.test(blob);
}

export type AllegroHdPublicUnit = {
  id: string;
  year: number | null;
  make: string;
  model: string;
  title: string;
  photo: string;
  listingPath: string;
};

export function publicAllegroHdUnit(unit: CanonicalUnit): AllegroHdPublicUnit | null {
  if (!isAllegroHd32UdUnit(unit)) return null;
  const photos = classifyLuxuryPhotos(unit.images, {
    failedUrls: getFailedLuxuryPhotoUrls(),
    verdicts: getCachedPhotoVerdicts(),
  });
  if (!photos.leadExterior) return null;
  const year = typeof unit.year === "number" && Number.isInteger(unit.year) ? unit.year : null;
  const model = String(unit.model ?? ALLEGRO_HD_MODEL).trim() || ALLEGRO_HD_MODEL;
  const title = String(unit.title ?? "").trim() || [year, unit.make, model].filter(Boolean).join(" ");
  return {
    id: unit.id,
    year,
    make: String(unit.make ?? ALLEGRO_HD_MAKE),
    model,
    title,
    photo: photos.leadExterior,
    listingPath: `/listing/${encodeURIComponent(publicListingId(unit.id))}`,
  };
}

export function listPublicAllegroHdUnits(units?: readonly CanonicalUnit[]): AllegroHdPublicUnit[] {
  let corpus = units;
  if (!corpus) {
    try {
      corpus = getScreenedInventory().units;
    } catch {
      return [];
    }
  }
  const out: AllegroHdPublicUnit[] = [];
  for (const unit of corpus) {
    const pub = publicAllegroHdUnit(unit);
    if (pub) out.push(pub);
  }
  return out;
}
