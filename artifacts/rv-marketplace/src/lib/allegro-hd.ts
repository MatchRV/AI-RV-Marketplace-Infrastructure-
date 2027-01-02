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

export const ALLEGRO_HD_TIMELINES = ["Exploring", "Within 90 days", "3–6 months", "6+ months"] as const;
export const PRIVACY_HREF = "https://matchrv.com/privacy";
export const TERMS_HREF = "https://matchrv.com/terms";

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ZIP_RX = /^[0-9]{5}$/;

export function validateAllegroHdPriceAlert(input: { email: string; consent: boolean }): { email?: string; consent?: string } {
  const errors: { email?: string; consent?: string } = {};
  const email = input.email.trim();
  if (!email) errors.email = "Enter your email so MatchRV can send a price alert.";
  else if (!EMAIL_RX.test(email)) errors.email = "Enter a valid email address.";
  if (!input.consent) errors.consent = "Confirm consent before requesting a price alert.";
  return errors;
}

export function validateAllegroHdInterest(input: {
  email: string;
  zip: string;
  timeline: string;
  tradeIn: string;
  consent: boolean;
}): { email?: string; zip?: string; timeline?: string; tradeIn?: string; consent?: string } {
  const errors: { email?: string; zip?: string; timeline?: string; tradeIn?: string; consent?: string } = {};
  const email = input.email.trim();
  if (!email) errors.email = "Enter your email so MatchRV can reply.";
  else if (!EMAIL_RX.test(email)) errors.email = "Enter a valid email address.";
  if (!ZIP_RX.test(input.zip.trim())) errors.zip = "Enter a 5-digit ZIP code.";
  if (!ALLEGRO_HD_TIMELINES.includes(input.timeline as (typeof ALLEGRO_HD_TIMELINES)[number])) {
    errors.timeline = "Choose a purchase timeline.";
  }
  if (input.tradeIn !== "yes" && input.tradeIn !== "no") errors.tradeIn = "Tell us whether you have a trade-in.";
  if (!input.consent) errors.consent = "Confirm consent before sending this request.";
  return errors;
}
