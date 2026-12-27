/**
 * Lead-photo exclusions that can be decided from the URL alone.
 *
 * Request handlers must never fetch or decode an image, so a broken image can only be
 * recognised from a known-bad list recorded by an offline check, and dealer placeholders,
 * logos and building shots only from the URL or a known list.
 *
 * Sources (Roll Tide inventory audit, Dec 27, 2026):
 * - Poulsbo RV building image: images.poulsborv.com/cdn/prod/rvs.webp (86 units).
 * - Sumner RV Center logo: assets-cdn.interactcp.com/sumnerrv/images/images_202602180600095020334499.png (18 units).
 * - Dealer Spike "no image" graphic: cdn.dealerspike.com/imglib/nimg/.../no-image-generic.jpg.
 * - Interact shared stock interior (one file reused across dealers, an interior, not the unit).
 * - Broken lead URLs: 67 distinct URLs whose lead-image request returned 404, 410 or 415.
 */

const PLACEHOLDER_URLS = new Set([
  "https://images.poulsborv.com/cdn/prod/rvs.webp",
  "https://assets-cdn.interactcp.com/sumnerrv/images/images_202602180600095020334499.png",
  "https://cdn.dealerspike.com/imglib/nimg/400x300/no-image-generic.jpg",
]);

const PLACEHOLDER_PATH = /(?:^|[/_.-])(?:no[-_]?image|image[-_]?not[-_]?available|photos?[-_]?coming[-_]?soon|coming[-_]?soon|placeholder)(?:[/_.-]|$)/i;

/** Ads, membership banners, fee promos, and other text-heavy dealer graphics. */
const PROMO_PATH =
  /(?:^|[/_.-])(?:banner|promo(?:tion)?s?|advert(?:isement)?s?|membership|rv[-_]?complete|dealer[-_]?fee|doc[-_]?fee|special[-_]?offer|sale[-_]?banner|text[-_]?overlay|watermark[-_]?banner)(?:[/_.-]|$)/i;

const AMBIGUOUS_PATH =
  /(?:matterport|dollhouse|virtual[-_]?tour|360[-_]?tour|unrelated|stock[-_]?photo|stockphoto|unit_tag|brand_photo|window[-_]?sticker|spec[-_]?sheet)/i;

/** Shared stock interior reused across Interact dealers. Ranked with interiors, never used as a lead while another photo exists. */
const STOCK_INTERIOR_URLS = new Set([
  "https://assets-cdn.interactcp.com/interactrv/images/unit_photo_20160708063307440199371.jpg",
]);

const BROKEN_URLS = new Set([
  "https://assets-cdn.interactcp.com/apachecamping/unit_photo/imgh_900x675-wm_apachecamping_com-m0417202619154469/unit_photo_20251203061404378972683.jpg",
  "https://assets-cdn.interactcp.com/apachecamping/unit_photo/imgh_900x675-wm_apachecamping_com-m0509202619332485/unit_photo_202605090733248520470698.png",
  "https://assets-cdn.interactcp.com/sumnerrv/unit_photo/imgh_800x600-wm_sumnerrv_com-m0926202612593954/unit_photo_202609261259395395671472.jpg",
  "https://automanager.blob.core.windows.net/wmphotos/022091/442df6c676e9db45934206e1239e00ab/c05f14b2d6_800_overlay.jpg",
  "https://automanager.blob.core.windows.net/wmphotos/022091/47ad26ed78b26b42bd1303c32ab9cc19/935ee87229_800_overlay.jpg",
  "https://automanager.blob.core.windows.net/wmphotos/022091/560d4101bdd19b4483eed9f256dca828/bc803ac7d9_800.jpg",
  "https://automanager.blob.core.windows.net/wmphotos/022091/74cf4196afb7f340a962078b5181703f/6bc9123b44_800_overlay.jpg",
  "https://automanager.blob.core.windows.net/wmphotos/022091/acd7e39387221443980f9824f1a8fe2b/b1fdf960ce_800_overlay.jpg",
  "https://automanager.blob.core.windows.net/wmphotos/022091/da3c3ac4eb51c749a6a1acd15c2a547d/706e593b06_800.jpg",
  "https://automanager.blob.core.windows.net/wmphotos/022091/fd34103f05993e4c840774a025656d40/5a3d1d8c84_800_overlay.jpg",
  "https://cdn-2.matterport.com/apifs/models/2nCfxBfGy3D/images/SzajaGZYsPh/05.20.2024_14.01.40.jpg",
  "https://cdn-2.matterport.com/apifs/models/6Coav2mm6RG/images/eeoMMhSrAvb/11.15.2024_10.40.17.jpg",
  "https://cdn-2.matterport.com/apifs/models/9YAUd2xhcwx/images/SacmniBbW3r/01.05.2026_14.24.19.jpg",
  "https://cdn-2.matterport.com/apifs/models/Cg6auMmQe8t/images/QP8nzxkS2WK/QP8nzxkS2WK-Living_Room.jpg",
  "https://cdn-2.matterport.com/apifs/models/Ljp1hLouFev/images/9nyLStED7Dr/9nyLStED7Dr-Dollhouse_View.jpg",
  "https://cdn-2.matterport.com/apifs/models/MP4phREzKuL/images/aD5LR2EGsRm/aD5LR2EGsRm-Living_Room.jpg",
  "https://cdn-2.matterport.com/apifs/models/NAMC2ET462F/images/YcCZTUsCG7g/YcCZTUsCG7g-Dollhouse_View.jpg",
  "https://cdn-2.matterport.com/apifs/models/NtdtzoBtwHe/images/mnyUojWd5vF/mnyUojWd5vF-Living_Room.jpg",
  "https://cdn-2.matterport.com/apifs/models/SatnGcsis4V/images/gP5XTSZ2bnd/gP5XTSZ2bnd-Dollhouse_View.jpg",
  "https://cdn-2.matterport.com/apifs/models/XWqjN6524sy/images/dDGyMPwpi5h/06.03.2025_11.43.52.jpg",
  "https://cdn-2.matterport.com/apifs/models/ZuqBeKzT5ai/images/g4KXzawSbGu/08.19.2024_15.32.18.jpg",
  "https://cdn-2.matterport.com/apifs/models/Zvp88rEmx3R/images/sL2P6MTqX31/sL2P6MTqX31-Living_Room.jpg",
  "https://cdn-2.matterport.com/apifs/models/fxj6aiGwWXW/images/HLe1TLG81kB/HLe1TLG81kB-Living_Room.jpg",
  "https://cdn-2.matterport.com/apifs/models/gYFEL1dWsaN/images/oGnAMmdBCBM/oGnAMmdBCBM-Dollhouse_View.jpg",
  "https://cdn-2.matterport.com/apifs/models/hqfxeFZBcKR/images/Safj9BdSDdv/06.16.2025_11.11.10.jpg",
  "https://cdn-2.matterport.com/apifs/models/ifBkZWBx9E7/images/TSm6rZSvyZ1/10.21.2024_15.54.42.jpg",
  "https://cdn-2.matterport.com/apifs/models/kJyq5K386M7/images/GevWhUePu1w/GevWhUePu1w-Dollhouse_View.jpg",
  "https://cdn-2.matterport.com/apifs/models/pEa5UkBTXgT/images/JKavKT2FddS/JKavKT2FddS-Dollhouse_View.jpg",
  "https://cdn-2.matterport.com/apifs/models/uTgCcGyPf3R/images/y8RuoL1g9TN/12.30.2025_13.25.49.jpg",
  "https://cdn-2.matterport.com/apifs/models/vSFeY8niCq7/images/bS3yzqHDQTM/11.04.2025_14.04.02.jpg",
  "https://cdn.coasttechnology.org/vehicle_images/0a0e1c037addc7c87af8be3c047cbc41/2026_EntegraCoach_Condor.jpg",
  "https://images.poulsborv.com/cdn/prod/1-16047388-6acee51b1b6d6_l.jpg",
  "https://images.poulsborv.com/cdn/prod/1-23443976-6941d2b2e8a9a_l.jpg",
  "https://images.poulsborv.com/cdn/prod/1-24012103-68a923997f595_l.jpg",
  "https://images.poulsborv.com/cdn/prod/1-24549637-68bbbbc81b3b1_l.jpg",
  "https://images.poulsborv.com/cdn/prod/1-25456885-691cce21ddfe6_l.jpg",
  "https://images.poulsborv.com/cdn/prod/1-27817175-69fa4c394b0e4_l.jpg",
  "https://images.poulsborv.com/cdn/prod/1-28654054-6a4dc1dcd20ee_l.jpg",
  "https://images.poulsborv.com/cdn/prod/1-28775187-6a47318672c4d_l.jpg",
  "https://images.poulsborv.com/cdn/prod/1-29433909-6aa4a88fe0863_l.jpg",
  "https://images.poulsborv.com/cdn/prod/1-29747580-6ab44e7235f0e_l.jpg",
  "https://images.poulsborv.com/cdn/prod/1-29773314-6abf11f175379_l.jpg",
  "https://images.poulsborv.com/cdn/prod/2018-Tiffin-Motorhomes-Wayfarer-24QW-Class-C-Diesel-Stock-K6276A-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2023-Forest-River-Sunseeker-LE-3250DSLE-Class-C-Stock-BC5575-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2025-Dynamax-Isata-3-24FW-Class-C-Diesel-Stock-E5770-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2026-Coachmen-Cross-Trail-Ev-20XG-Class-C-Stock-M3619-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2026-Crossroads-Sunset-Trail-253RB-Travel-Trailer-Stock-K6290-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2026-Crossroads-Sunset-Trail-253RB-Travel-Trailer-Stock-M3752-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2026-Dutchmen-Kodiak-280BHSL-Travel-Trailer-Stock-E5986-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2026-Forest-River-Lost-Pines-Hemlock-Travel-Trailer-Stock-M3741-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2026-Forest-River-No-Boundaries-NB18.3-Travel-Trailer-Stock-M3862-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2026-Keystone-Hideout-Mini-199BHS-Travel-Trailer-Stock-M3846A-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2026-Keystone-Passport-Super-Lite-2450RKWE-Travel-Trailer-Stock-S1007-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2026-Keystone-Springdale-2620BHS-Travel-Trailer-Stock-S1023-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2026-Keystone-Springdale-Max-3100XBR-Travel-Trailer-Stock-S1025-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2026-Pleasure-way-Ontour-2.2-Class-B-Stock-K6134-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2026-Tiffin-Motorhomes-Wayfarer-25XRW-Class-C-Diesel-Stock-E5961-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2027-Forest-River-Sabre-36EST-Fifth-Wheel-Stock-S1095-on-sale-at-Poulsbo-RV.jpg",
  "https://images.poulsborv.com/cdn/prod/2027-Keystone-Springdale-2880BRSWE-Travel-Trailer-Stock-M3887-on-sale-at-Poulsbo-RV.jpg",
  "https://images.scout-rv.com/bb7b4423-4803-4c27-86c4-dd150841577b/inventory/1791222922438-53u24.jpg",
  "https://images.scout-rv.com/bb7b4423-4803-4c27-86c4-dd150841577b/media/1791918719919-i09i1g.jpg",
  "https://www.poulsborv.com/wp-content/uploads/2026/10/1-20710530-6ae3fbb6c76f5_l.jpg",
  "https://www.poulsborv.com/wp-content/uploads/2026/10/1-27844699-6ae3fb9be4fef_l.jpg",
  "https://www.poulsborv.com/wp-content/uploads/2026/10/1-30283628-6ae3fbeea50b0_l.jpg",
  "https://www.poulsborv.com/wp-content/uploads/2026/11/2021-Newmar-Bay-Star-Sport-2813-Class-A-Stock-CC5614A-on-sale-at-Poulsbo-RV-scaled.jpg",
  "https://www.poulsborv.com/wp-content/uploads/2026/12/1-13903612-6b1a0b00d5a35-scaled.jpg",
  "https://www.poulsborv.com/wp-content/uploads/2026/12/1-13903621-6b1a0b53ba061-scaled.jpg",
]);

function keyOf(url: string): string {
  return url.split("#")[0].split("?")[0].trim().toLowerCase();
}

/** Dealer building image, logo, or "no photo" placeholder. */
export function isPlaceholderPhotoUrl(url: string): boolean {
  if (!url) return false;
  const key = keyOf(url);
  if (PLACEHOLDER_URLS.has(key)) return true;
  try {
    return PLACEHOLDER_PATH.test(new URL(url).pathname);
  } catch {
    return PLACEHOLDER_PATH.test(key);
  }
}

/** Recorded by an offline check as not loading (404/410/415). */
export function isKnownBrokenPhotoUrl(url: string): boolean {
  return !!url && BROKEN_URLS.has(keyOf(url));
}

/** A shared stock interior, not a photo of this unit. */
export function isStockInteriorUrl(url: string): boolean {
  return !!url && STOCK_INTERIOR_URLS.has(keyOf(url));
}

function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

/** Dealer ad, membership banner, fee promo, or other text-heavy graphic. */
export function isPromoOrBannerUrl(url: string): boolean {
  if (!url) return false;
  const path = pathOf(url);
  return PROMO_PATH.test(path) || PROMO_PATH.test(url) || /\/(?:banners?|promos?|ads?)\//i.test(path)
    || /nodealerfees?|dealerfees|feesbanners?/i.test(path) || /nodealerfees?|dealerfees|feesbanners?/i.test(url);
}

/** Not a photo of this unit: virtual-tour frames, dollhouse views, stock shots. */
export function isAmbiguousPhotoUrl(url: string): boolean {
  if (!url) return false;
  const path = pathOf(url);
  return AMBIGUOUS_PATH.test(path) || AMBIGUOUS_PATH.test(url);
}

/** Never a lead photo and never shown in the gallery: placeholders, known-broken images, ads and banners. */
export function isUnusableLeadPhotoUrl(url: string): boolean {
  return isPlaceholderPhotoUrl(url) || isKnownBrokenPhotoUrl(url) || isPromoOrBannerUrl(url) || isAmbiguousPhotoUrl(url);
}
