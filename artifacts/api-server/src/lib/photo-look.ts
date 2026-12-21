/**
 * Cheap visual check for floorplans and spec sheets whose URLs are opaque
 * hashes (Automanager and similar). No paid classifier and no new packages.
 *
 * Real listing photos stay well below a 22% near-white share. Overhead
 * floorplans are unusually wide and lighter. Spec sheets are mostly white
 * and nearly gray. A URL that already says "exterior" is trusted as a photo.
 */
import { isFloorplanUrl, listingPhotoRole, orderListingPhotos } from "@workspace/agent-core";
import { decodeJpeg, type DecodedImage } from "./jpeg-decode";
import { decodePng } from "./png-decode";

export type PhotoLook = "photo" | "diagram" | "unknown";

export interface PhotoStats {
  width: number;
  height: number;
  whiteRatio: number;
  lowSatRatio: number;
}

const lookCache = new Map<string, { look: PhotoLook; expires: number }>();
const LOOK_TTL_OK = 6 * 60 * 60 * 1000;
const LOOK_TTL_FAIL = 10 * 60 * 1000;
const MAX_BYTES = 2_500_000;

export function statsFromImage(img: DecodedImage): PhotoStats {
  const step = Math.max(1, Math.floor(Math.min(img.width, img.height) / 64));
  let n = 0;
  let white = 0;
  let low = 0;
  for (let y = 0; y < img.height; y += step) {
    for (let x = 0; x < img.width; x += step) {
      const o = (y * img.width + x) * 3;
      const r = img.rgb[o];
      const g = img.rgb[o + 1];
      const b = img.rgb[o + 2];
      n++;
      if (r > 240 && g > 240 && b > 240) white++;
      if (Math.max(r, g, b) - Math.min(r, g, b) < 18) low++;
    }
  }
  return {
    width: img.width,
    height: img.height,
    whiteRatio: n ? white / n : 0,
    lowSatRatio: n ? low / n : 0,
  };
}

/** Overhead floorplan: unusually wide and lighter than a camera photo. */
export function looksLikeFloorplan(stats: PhotoStats): boolean {
  const aspect = stats.height > 0 ? stats.width / stats.height : 1;
  return aspect >= 2.4 && stats.whiteRatio >= 0.22;
}

/** Floorplan, tech drawing, or spec sheet — not a photo of the RV. */
export function looksLikeDiagram(stats: PhotoStats): boolean {
  if (looksLikeFloorplan(stats)) return true;
  return stats.whiteRatio >= 0.4 && stats.lowSatRatio >= 0.95;
}

export function decodeListingImage(bytes: Uint8Array): DecodedImage | null {
  try {
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8) return decodeJpeg(bytes);
    if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50) return decodePng(bytes);
  } catch {
    return null;
  }
  return null;
}

export function classifyImageBytes(bytes: Uint8Array): PhotoLook {
  const img = decodeListingImage(bytes);
  if (!img) return "unknown";
  return looksLikeDiagram(statsFromImage(img)) ? "diagram" : "photo";
}

function urlLook(url: string): PhotoLook | null {
  if (isFloorplanUrl(url)) return "diagram";
  if (listingPhotoRole(url) === "exterior") return "photo";
  try {
    const path = new URL(url).pathname.toLowerCase();
    // Interact stores camera photos in unit_photo and drawings in unit_tech_drawing.
    if (path.includes("/unit_photo/")) return "photo";
  } catch {
    /* fall through to a visual check */
  }
  return null;
}

async function imageKind(url: string): Promise<"photo" | "spec" | "floorplan" | "unknown"> {
  if (isFloorplanUrl(url)) return "floorplan";
  const known = urlLook(url);
  if (known === "photo") return "photo";
  const bytes = await fetchImageBytes(url);
  if (!bytes) return "unknown";
  const img = decodeListingImage(bytes);
  if (!img) return "unknown";
  const stats = statsFromImage(img);
  if (looksLikeFloorplan(stats)) return "floorplan";
  if (looksLikeDiagram(stats)) return "spec";
  return "photo";
}

async function fetchImageBytes(url: string): Promise<Uint8Array | null> {
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(3500),
      headers: { Accept: "image/jpeg,image/png,image/*;q=0.8" },
    });
    if (!response.ok) return null;
    const buf = new Uint8Array(await response.arrayBuffer());
    if (buf.byteLength < 24 || buf.byteLength > MAX_BYTES) return null;
    return buf;
  } catch {
    return null;
  }
}

export async function inspectPhotoLook(url: string): Promise<PhotoLook> {
  const known = urlLook(url);
  if (known) return known;
  const cached = lookCache.get(url);
  if (cached && cached.expires > Date.now()) return cached.look;
  const bytes = await fetchImageBytes(url);
  const look = bytes ? classifyImageBytes(bytes) : "unknown";
  if (lookCache.size > 8000) lookCache.clear();
  lookCache.set(url, { look, expires: Date.now() + (look === "unknown" ? LOOK_TTL_FAIL : LOOK_TTL_OK) });
  return look;
}

const visualChecksOff = () => process.env.VITEST === "true";

/**
 * URL order first, then move a visually detected diagram off the lead when a
 * later image looks like a photo. Stored arrays are not mutated.
 * Vitest stays on URL order so suites do not fetch dealer CDNs.
 */
export async function orderListingPhotosVisually(
  urls: readonly string[] | null | undefined,
  opts: { inspectRest?: boolean } = {},
): Promise<string[]> {
  const ordered = orderListingPhotos(urls);
  if (ordered.length <= 1 || visualChecksOff()) return ordered;

  const looks: PhotoLook[] = [];
  let lead = 0;
  while (lead < ordered.length) {
    const look = await inspectPhotoLook(ordered[lead]);
    looks[lead] = look;
    if (look !== "diagram") break;
    lead++;
  }
  if (lead >= ordered.length) {
    // No camera photo. Prefer a spec sheet over a floorplan. The floorplan
    // leads only when every image is a floorplan.
    const kinds = await Promise.all(ordered.map((url) => imageKind(url)));
    const spec = kinds.findIndex((kind) => kind === "spec");
    if (spec >= 0) {
      const leadUrl = ordered[spec];
      const rest = ordered.filter((_, index) => index !== spec);
      const kindOf = new Map(ordered.map((url, index) => [url, kinds[index]]));
      return [
        leadUrl,
        ...rest.filter((url) => kindOf.get(url) !== "floorplan"),
        ...rest.filter((url) => kindOf.get(url) === "floorplan"),
      ];
    }
    return ordered;
  }

  const diagrams: string[] = [];
  const photos: string[] = [];
  for (let i = 0; i < ordered.length; i++) {
    if (i === lead) continue;
    const url = ordered[i];
    let look = looks[i];
    if (!look && (opts.inspectRest || i < lead || isFloorplanUrl(url))) {
      look = i < lead || isFloorplanUrl(url) ? "diagram" : await inspectPhotoLook(url);
    }
    if (look === "diagram" || isFloorplanUrl(url)) diagrams.push(url);
    else photos.push(url);
  }
  return [ordered[lead], ...photos, ...diagrams];
}

export async function leadListingPhotoVisually(urls: readonly string[] | null | undefined): Promise<string | undefined> {
  return (await orderListingPhotosVisually(urls))[0];
}

/** Copy a unit with photos reordered for display. The stored unit is unchanged. */
export async function unitWithLeadPhotos<T extends { images?: string[] | null }>(unit: T): Promise<T> {
  return { ...unit, images: await orderListingPhotosVisually(unit.images ?? [], { inspectRest: true }) };
}

/** Test helper: drop cached visual classifications. */
export function clearPhotoLookCache() {
  lookCache.clear();
}
