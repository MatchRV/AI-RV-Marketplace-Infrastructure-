import { cleanDescriptionText } from "./description-boilerplate";
import type { CanonicalUnit, Fact } from "@workspace/agent-core";

const allowed = new Set(["dealer_listing", "derived_text", "manufacturer_spec"]);

export function additionalSpecs(u: CanonicalUnit) {
  const rows: Array<{ label: string; value: string; source: "dealer_listing" | "derived_text" | "manufacturer_spec" }> = [];
  function add(label: string, f?: Fact<string | number>, suffix = "") {
    if (f?.value == null || !f.source || !allowed.has(f.source) || (f.source === "manufacturer_spec" && !f.sourceUrl)) return;
    if (typeof f.value === "number" && (!Number.isFinite(f.value) || f.value <= 0)) return;
    const text = typeof f.value === "number" ? f.value.toLocaleString("en-US") : f.value.trim();
    if (!text) return;
    const value = label === "Fuel" ? text.charAt(0).toUpperCase() + text.slice(1) : text + suffix;
    rows.push({ label, value, source: f.source as typeof rows[number]["source"] });
  }
  if (u.rvType === "toy_hauler" && u.description && /\bgarage\b/i.test(u.description)) {
    const text = cleanDescriptionText(u.description) ?? "";
    const sizes = new Set<string>();
    for (const match of text.matchAll(/\b(\d{1,2})\s*['′]\s*(\d{1,2})\s*["″]\s*(?:cargo\s+)?garage\b(?!\s+(?:height|width|door|opening|ceiling))/gi)) {
      const feet = Number(match[1]), inches = Number(match[2]);
      if (feet >= 6 && feet <= 30 && inches < 12) sizes.add(feet + " ft " + inches + " in");
    }
    if (sizes.size === 1) rows.push({ label: "Garage (as listed)", value: [...sizes][0], source: "derived_text" });
  }
  // These are references in the dealer's copy, not verified installations.
  // Keep option lists distinct and suppress conflicting or prep-only mentions.
  const copy = cleanDescriptionText(u.description);
  if (copy) {
    const ratings = [
      ["Lithium battery", /\b(\d{2,4})\s*ah\s+lithium(?:[ -]ion)?\s+(?:battery|batteries|system)\b/gi, " Ah", 20, 3000],
      ["Solar", /\b(\d{2,4})\s*[- ]?w(?:atts?)?\s+(?:roof(?:top)?\s+)?solar\b/gi, " W", 20, 5000],
      ["Inverter", /\b(\d{3,4})\s*[- ]?w(?:atts?)?\s+(?:pure sine(?: wave)?\s+)?inverter\b/gi, " W", 100, 9999],
      ["Generator", /\b(\d{1,2}(?:\.\d+)?)\s*kw\s+(?:onan\s+)?(?:(?:lp|gas|propane|diesel)\s+)?generator\b/gi, " kW", 1, 30],
    ] as const;
    for (const [name, pattern, suffix, min, max] of ratings) {
      const values = new Set<number>();
      let option = false;
      for (const match of copy.matchAll(pattern)) {
        const before = copy.slice(0, match.index).split(/[;!\n]|\.\s/).pop() ?? "";
        const after = copy.slice(match.index! + match[0].length, match.index! + match[0].length + 36);
        if (/\b(?:no|without|not|prep(?:ped)? for|up to|requires|ready for|available with)\s*$/i.test(before) ||
            /^\s*[- ]?(?:panel[s]?\s+)?(?:prep|ready|not included|sold separately|capable)/i.test(after) ||
            /[.\d,/-]$/.test(before)) continue;
        option ||= /\b(?:optional|options?)\b/i.test(before) || /^\s+option/i.test(after);
        values.add(Number(match[1]));
      }
      const [value] = values;
      if (values.size === 1 && value >= min && value <= max) {
        rows.push({ label: name + (option ? " (listed option)" : " (as listed)"), value: value + suffix, source: "derived_text" });
      }
    }
  }
  add("Entry doors", u.entryDoors);
  const pt = u.powertrain;
  add("Fuel", pt?.fuelType);
  add("Engine", pt?.engine);
  add("Chassis", pt?.chassis);
  add("Horsepower", pt?.horsepower, " hp");
  add("Torque", pt?.torqueLbFt, " lb-ft");
  add("Transmission", pt?.transmission);
  add("Hitch tow rating", u.towing?.hitchTowRatingLbs, " lbs");
  add("GCWR", u.towing?.gcwrLbs, " lbs");
  add("Cargo capacity", u.towing?.cargoCapacityLbs, " lbs");
  return rows;
}
