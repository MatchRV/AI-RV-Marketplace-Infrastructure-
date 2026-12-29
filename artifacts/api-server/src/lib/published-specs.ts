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
