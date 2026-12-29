type Spec = { label: string; value: string | number };

/** A shopping summary kept separate from the dealer's copy. Never infer equipment. */
export function RvOverview({ type, specs }: { type: string; specs: Spec[] }) {
  const values = new Map(specs.map(s => [s.label.toLowerCase(), String(s.value)]));
  const length = values.get("length");
  const beds = values.get("sleeps");
  const slides = values.get("slide-outs") ?? values.get("slides");
  const fresh = values.get("fresh water");
  const grey = values.get("grey water");
  const black = values.get("black water");
  const garage = values.get("garage (as listed)");
  const power = [...values].flatMap(([label, value]) => {
    const match = /^(lithium battery|generator|solar|inverter) \((as listed|listed option)\)$/.exec(label);
    return match ? [value + " " + match[1]] : [];
  });
  const category = type.replace(/[_-]/g, " ").toLowerCase();
  const motorhome = /class [abc]|motorhome|camper van/.test(category);
  const missing = [
    !length && "overall length",
    !beds && "sleeping capacity",
    slides == null && "slide-out count",
    motorhome && !values.has("engine") && "engine",
    !motorhome && !values.has("dry weight") && !values.has("gvwr") && !values.has("gvwr (max loaded weight)") && "weight ratings",
  ].filter(Boolean);
  const facts = [
    length && "measures " + length + " long",
    beds && "sleeps up to " + beds,
    slides != null && (slides === "0" ? "has no slide-outs" : "has " + slides + (slides === "1" ? " slide-out" : " slide-outs")),
  ].filter((s): s is string => !!s);
  const tanks = [fresh && fresh + " fresh", grey && grey + " grey", black && black + " black"].filter(Boolean);
  const question = garage ? "How much clear space is available with the ramp closed and the beds raised?"
    : category.includes("toy hauler") ? "What are the usable garage length, ramp opening width and tie-down locations?"
    : motorhome ? "What’s the current mileage, and can you share the service records and a photo of the weight label?"
    : category.includes("fifth wheel") ? "Can you send a photo of the weight label and confirm the pin weight and hitch setup?"
    : category.includes("truck camper") ? "What truck bed size does it fit, and what is its loaded weight?"
    : "Can you send the floor plan and a photo of this RV’s weight label?";
  return (
    <div className="text-sm leading-relaxed text-slate-700 space-y-2" data-testid="rv-overview">
      {facts.length > 0 && <p>This RV {new Intl.ListFormat("en-US").format(facts)}.</p>}
      {garage && <p>The dealer lists a {garage} garage. Check usable space against your equipment.</p>}
      {power.length > 0 && <p>The dealer mentions {new Intl.ListFormat("en-US").format(power)}. Confirm which items are installed on this RV.</p>}
      {tanks.length > 0 && <p>Listed tank capacities include {tanks.join(", ")} water.</p>}
      {missing.length > 0 && <p><strong>Still to confirm</strong> · {missing.join(", ")}</p>}
      <p><strong>Ask the dealer</strong> · {question}</p>
    </div>
  );
}
