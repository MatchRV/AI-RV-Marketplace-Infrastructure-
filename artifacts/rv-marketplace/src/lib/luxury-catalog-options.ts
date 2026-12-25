import { SITE } from "@/config/site";
import type { ShopCondition, ShopSort } from "@/lib/shop-state";

export const LUXURY_BRAND_CHOICES = [
  "Tiffin",
  "Newmar",
  "Foretravel",
  "Entegra Coach",
  "American Coach",
  "Newell Coach",
  "Marathon Coach",
  "Liberty Coach",
  "Millennium Luxury Coaches",
  "Featherlite Coaches",
  "Emerald Luxury Coaches",
  "LOKI Coach",
  "Country Coach",
  "Monaco",
  "Tiffin,Newmar",
  "Tiffin,Newmar,Foretravel",
] as const;

export const NEWMAR_SERIES = [
  "Bay Star",
  "Bay Star Sport",
  "Canyon Star",
  "Kountry Star",
  "Northern Star",
  "Ventana",
  "Dutch Star",
  "New Aire",
  "Mountain Aire",
  "London Aire",
  "Essex",
  "King Aire",
  "Super Star",
  "Supreme Aire",
  "Grand Star",
] as const;

export const LUXURY_SERIES = [
  "Zephyr",
  "Allegro Bus",
  "Phaeton",
  "Allegro RED",
  "Allegro Breeze",
  "Byway",
  "King Aire",
  "Essex",
  "London Aire",
  "Mountain Aire",
  "New Aire",
  "Dutch Star",
  "Ventana",
  "Kountry Star",
  "REALM",
  "Presidential",
  "IH-45",
  "Phenix",
  "Nimbus",
  "Cornerstone Reserve",
  "Cornerstone",
  "Anthem",
  "Aspire",
  "Reatta XL",
  "Reatta",
  "American Eagle",
  "American Dream",
  "American Heritage",
  "American Tradition",
  "P50",
  "H3-45",
  "X3-45",
] as const;

export const LUXURY_CONDITION_OPTIONS: ReadonlyArray<{ value: ShopCondition; label: string }> = [
  { value: "", label: "New & pre-owned" },
  { value: "new", label: "New" },
  { value: "used", label: "Pre-owned" },
];

export const LUXURY_BUDGET_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ["", "Any budget"],
  ["250000", "Up to $250,000"],
  ["400000", "Up to $400,000"],
  ["600000", "Up to $600,000"],
  ["1000000", "Up to $1 million"],
  ["1500000", "Up to $1.5 million"],
  ["2000000", "Up to $2 million"],
  ["3000000", "Up to $3 million"],
  ["5000000", "Up to $5 million"],
];

export const LUXURY_SLIDE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "", label: "Any slides" },
  { value: "2", label: "Double slide (2)" },
  { value: "3", label: "Triple slide (3)" },
  { value: "4", label: "Quad slide (4)" },
];

export const LUXURY_SORT_OPTIONS: ReadonlyArray<{ value: ShopSort; label: string }> = [
  { value: "best_match", label: "Best match" },
  { value: "priced_first", label: "Price disclosed first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "newest", label: "Newest year" },
  { value: "length_asc", label: "Length: shortest" },
  { value: "length_desc", label: "Length: longest" },
];

export function formatLuxuryBrandLabel(make: string): string {
  if (make === "Tiffin,Newmar") return "Tiffin & Newmar";
  if (make === "Tiffin,Newmar,Foretravel") return "Tiffin, Newmar & Foretravel";
  return make;
}

export const LUXURY_TRUST_CONTACT = {
  phone: SITE.phone,
  phoneHref: SITE.phoneHref,
  smsHref: "sms:+12533308317",
  email: SITE.email,
  advisorName: "Jonathan Kitchel",
  advisorTitle: "Founder, MatchRV",
  advisorPhoto: "/images/site/jonathan-kitchel.webp",
  responsePromise: "Personal response within 1 business day",
  independentDisclosure:
    "MatchRV is an independent RV marketplace and is not affiliated with, endorsed by, or an authorized representative of any coach manufacturer or conversion builder.",
} as const;
