import { useQuery } from "@tanstack/react-query";
import type { BuyerProfile } from "@workspace/api-client-react";
import { BasicMarkdown } from "@/lib/basic-markdown";
import { handoff } from "@/lib/outfitter-handoff";
import { cardTitle, cardPlace, formatPrice, radiusLabel, initialTravelRadius, type SwipeCard } from "@/lib/swipe-deck";

export function OutfitterReply({ text, profile, latest }: { text: string; profile: BuyerProfile; latest: boolean }) {
  const { message, href, filters, invitation } = handoff(text, profile);
  const ready = latest && !!(filters.rvType || filters.makes?.length);
  const { data, isError, isFetching } = useQuery({
    queryKey: ["outfitter-inventory", href],
    enabled: ready,
    staleTime: 120_000,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/swipe/deck", {
        method: "POST", signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...filters, preview: true }),
      });
      if (!response.ok) throw new Error("Inventory unavailable");
      return (await response.json()).cards as SwipeCard[];
    },
  });
  const location = filters.zip || filters.place;
  const adjust = ready && (isError || data?.length === 0);
  const start = ready && location && !adjust;
  return <>
    <BasicMarkdown text={message} />
    {(invitation || ready) && <a href={start ? href + "&start=1" : href} target="_blank" rel="noopener noreferrer"
      className="mt-2 flex min-h-11 items-center justify-center rounded-xl bg-[#0B1F3A] px-3 py-2 text-center font-bold text-white hover:underline">
      {adjust ? "Adjust my filters" : "Show my matching RVs"}
    </a>}
    {ready && <section className="mt-3 border-t pt-2 text-xs" aria-label="Inventory preview">
      <p className="font-bold">{location ? radiusLabel(initialTravelRadius(filters.radiusMiles)) + " · " + location : "Nationwide examples"}</p>
      {filters.priceTargetUsd && <p>Approximate budget only. Prices vary.</p>}
      <div role="status">
        {isError ? "Preview unavailable. Review your filters below." : !data && isFetching ? "Checking listings…" :
          !data?.length ? "No listings to preview. Adjust your filters below." : null}
      </div>
      <div className="flex gap-2 overflow-x-auto py-1">
        {data?.slice(0, 3).map(c => <a key={c.id} href={"/listing/" + encodeURIComponent(c.id)} target="_blank" rel="noopener noreferrer"
          className="w-40 shrink-0 rounded-xl border bg-white p-1.5 hover:border-teal-700">
          <img src={c.photo} alt="" className="h-20 w-full rounded-lg object-cover" />
          <span className="mt-1 line-clamp-2 font-semibold">{cardTitle(c)}</span>
          <span className="block font-bold text-teal-800">{formatPrice(c.priceUsd)}</span>
          <span className="block truncate">{cardPlace(c)}</span>
        </a>)}
      </div>
    </section>}
  </>;
}
