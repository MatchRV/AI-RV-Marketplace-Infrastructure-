import type { CanonicalUnit } from "@workspace/agent-core";

/** One turn per dealer domain, retaining the supplied ranking within each group. */
export function rotateDealers(units: CanonicalUnit[]): CanonicalUnit[] {
  const groups = new Map<string, CanonicalUnit[]>();
  for (const u of units) {
    const key = (u.provenance.dealerDomain || u.dealer.id.split(":")[0] || u.dealer.name)
      .toLowerCase().replace(/^www\./, "");
    const group = groups.get(key);
    if (group) group.push(u);
    else groups.set(key, [u]);
  }
  const result: CanonicalUnit[] = [];
  let active = Array.from(groups.values());
  for (let i = 0; active.length; i++) {
    const next: CanonicalUnit[][] = [];
    for (const group of active) {
      result.push(group[i]);
      if (i + 1 < group.length) next.push(group);
    }
    active = next;
  }
  return result;
}
