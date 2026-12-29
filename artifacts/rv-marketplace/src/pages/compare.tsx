import { publicListingId } from "@workspace/agent-core";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Layout } from "@/components/layout";
import { SEO } from "@/components/seo";
import { compareFact, loadCompare, saveCompare, type CompareItem } from "@/lib/compare-store";
import { classifyHost } from "@/lib/site-host";
import { formatPrice } from "@/lib/swipe-deck";

const BASE = import.meta.env.BASE_URL || "/";

interface UnitDetail {
  dealer: { name: string; city: string; state: string };
  specs: Array<{ label: string; value: string }>;
}

interface ListingFacts {
  sleeps?: number | null;
  length?: number | null;
}

export function ComparePage() {
  const [items, setItems] = useState<CompareItem[]>([]);
  const [details, setDetails] = useState<Record<string, UnitDetail | null>>({});
  const [listings, setListings] = useState<Record<string, ListingFacts | null>>({});

  useEffect(() => {
    setItems(loadCompare());
  }, []);

  useEffect(() => {
    let cancelled = false;
    for (const item of items) {
      fetch(`${BASE}api/swipe/units/${encodeURIComponent(item.id)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((body: UnitDetail | null) => {
          if (!cancelled) setDetails((prev) => ({ ...prev, [item.id]: body }));
        })
        .catch(() => {
          if (!cancelled) setDetails((prev) => ({ ...prev, [item.id]: null }));
        });
      fetch(`${BASE}api/listings/${encodeURIComponent(item.id)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((body: ListingFacts | null) => {
          if (!cancelled) setListings((prev) => ({ ...prev, [item.id]: body }));
        })
        .catch(() => {
          if (!cancelled) setListings((prev) => ({ ...prev, [item.id]: null }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [items]);

  const remove = (id: string) => {
    setItems(saveCompare(items.filter((item) => item.id !== id)));
  };

  const specFor = (id: string, label: string) => details[id]?.specs.find((spec) => spec.label === label)?.value;
  const specLabels = Array.from(new Set(items.flatMap((item) => (details[item.id]?.specs ?? []).map((spec) => spec.label)))).filter((label) => !["Length", "Sleeps"].includes(label));

  return (
    <Layout>
      <SEO title="Compare RVs" description="Compare up to four RVs side by side. No account required." noIndex />
      <div className="max-w-6xl mx-auto px-4 py-10 text-[#EAF2F5]">
        <h1 className="font-app-display font-extrabold text-3xl mb-2">Compare RVs</h1>
        <p className="text-[#A3B5C1] mb-6">Side-by-side specs from the live listings. Guests can compare without signing in.</p>
        {items.length > 0 && <button className="mb-4 rounded-xl bg-[#2DE2D2] p-3 text-black font-bold print:hidden" onClick={()=>window.print()}>Print or save comparison as PDF</button>}
        {items.length > 0 && <div className="mb-6">
          <a className="inline-flex min-h-11 items-center px-4 rounded-xl bg-[#2DE2D2] text-[#040B12] font-bold"
            href={"mailto:?subject=My%20MatchRV%20comparison&body=" + encodeURIComponent(items.map(item => [
              [item.year, item.make, item.model].join(" "),
              formatPrice(item.priceUsd) + " · " + item.city + ", " + item.state,
              "https://matchrv.com/listing/" + encodeURI(publicListingId(item.id)),
            ].join("\n")).join("\n\n"))}>Email my comparison</a>
          <p className="text-sm mt-2 text-[#A3B5C1]">Opens a draft in your email app. You choose who receives it.</p>
        </div>}
        {items.length === 0 ? (
          <p className="rounded-2xl border border-white/10 bg-[#07131D] p-6" data-testid="compare-empty">
            No RVs in compare yet. Add one from the grid, the swipe deck, or a listing.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-white/10" data-testid="compare-table">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-[#07131D]">
                  <th className="p-3 text-left text-[#A3B5C1]"> </th>
                  {items.map((item) => (
                    <th key={item.id} className="p-3 text-left align-bottom min-w-44">
                      <div className="font-app-display font-bold">{item.year} {item.make} {item.model}</div>
                      <button type="button" className="mt-2 text-xs font-bold text-[#2DE2D2]" onClick={() => remove(item.id)} data-testid="compare-remove">
                        Remove
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-white/10">
                  <td className="p-3 text-[#A3B5C1]">Price</td>
                  {items.map((item) => <td key={item.id} className="p-3 font-bold text-[#2DE2D2]">{formatPrice(item.priceUsd)}</td>)}
                </tr>
                <tr className="border-t border-white/10">
                  <td className="p-3 text-[#A3B5C1]">Length</td>
                  {items.map((item) => {
                    const listingLength = listings[item.id]?.length;
                    const length = compareFact(
                      specFor(item.id, "Length"),
                      item.lengthFt != null ? `${item.lengthFt} ft` : undefined,
                      listingLength != null ? `${listingLength} ft` : undefined,
                    );
                    return <td key={item.id} className="p-3">{length}</td>;
                  })}
                </tr>
                <tr className="border-t border-white/10">
                  <td className="p-3 text-[#A3B5C1]">Sleeps</td>
                  {items.map((item) => {
                    const sleeps = compareFact(specFor(item.id, "Sleeps"), item.sleeps, listings[item.id]?.sleeps);
                    return <td key={item.id} className="p-3">{sleeps}</td>;
                  })}
                </tr>
                <tr className="border-t border-white/10">
                  <td className="p-3 text-[#A3B5C1]">Dealer</td>
                  {items.map((item) => <td key={item.id} className="p-3">{details[item.id]?.dealer.name ?? "Loading…"}</td>)}
                </tr>
                <tr className="border-t border-white/10">
                  <td className="p-3 text-[#A3B5C1]">Location</td>
                  {items.map((item) => <td key={item.id} className="p-3">{item.city}, {item.state}</td>)}
                </tr>
                {specLabels.map((label) => (
                  <tr key={label} className="border-t border-white/10">
                    <td className="p-3 text-[#A3B5C1]">{label}</td>
                    {items.map((item) => (
                      <td key={item.id} className="p-3">{details[item.id]?.specs.find((spec) => spec.label === label)?.value ?? "Unknown"}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-6"><Link href={typeof window !== "undefined" && classifyHost(window.location.hostname) === "tiffin" ? "/" : "/shop"} className="text-[#2DE2D2] font-bold">Back to shopping</Link></p>
      </div>
    </Layout>
  );
}
