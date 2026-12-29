import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation } from "wouter";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { useChatSession } from "@/hooks/use-chat-session";
import { dollars, interpretShopInput, inventoryUrl } from "@/lib/shop-intent";
import { defaultShopFilters, SHOP_SORT_OPTIONS, type ShopFilters } from "@/lib/shop-state";
import { RV_TYPE_LABELS, formatPrice } from "@/lib/swipe-deck";

const labels = { ...RV_TYPE_LABELS, motorhome: "All motorhomes" };
const field = "mt-1 block w-full min-w-0 rounded-xl bg-[#040B12] border border-white/20 px-3 py-2.5 text-base text-white focus:border-[#2DE2D2]";

export function InventorySearch({ filters, onSearch, focus = false }: {
  filters: ShopFilters; onSearch?: () => void; focus?: boolean;
}) {
  const [, navigate] = useLocation();
  const [input, setInput] = useState("");
  const [showAnswer, setShowAnswer] = useState(false);
  const { messages, sendMessage, isTyping } = useChatSession("answers");
  function submit(event: FormEvent) {
    event.preventDefault();
    const text = input.trim();
    if (!text) return;
    const next = interpretShopInput(text, filters, showAnswer);
    setInput("");
    if (!next) {
      setShowAnswer(true);
      void sendMessage(text);
      return;
    }
    setShowAnswer(false);
    onSearch?.();
    navigate(inventoryUrl(next));
    window.scrollTo(0, 0);
  }
  return (
    <div>
      <form onSubmit={submit} role="search" className="flex items-center gap-2 rounded-2xl bg-white p-1.5 pl-4 text-[#07131D] focus-within:ring-2 focus-within:ring-[#2DE2D2]">
        <input type="search" aria-label="Search RVs or ask a question" autoFocus={focus}
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-slate-500"
          placeholder={showAnswer ? "Ask a follow-up or find RVs" : "Search RVs or ask a question"}
          maxLength={500} value={input} onChange={e => setInput(e.target.value)} />
        <button aria-label="Search or ask" disabled={isTyping} className="flex h-11 items-center gap-2 rounded-xl bg-[#2DE2D2] px-4 font-bold disabled:opacity-60">
          <Search size={20} /><span className="hidden sm:inline">Search</span>
        </button>
      </form>
      {showAnswer && (
        <div aria-live="polite" className="mt-3 rounded-xl bg-[#0A1A27] p-4 text-sm text-white">
          <button className="float-right p-1" onClick={() => setShowAnswer(false)} aria-label="Close answer"><X size={18} /></button>
          <p className="font-semibold text-[#8FF5EA] break-words">{messages.filter(m => m.role === "user").at(-1)?.content}</p>
          <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed">{isTyping || messages.at(-1)?.role === "user" ? "Thinking…" : messages.at(-1)?.content}</p>
        </div>
      )}
    </div>
  );
}

export function filterLabels(f: ShopFilters) {
  return [f.rvType && labels[f.rvType], f.q, f.condition, f.fuel,
    f.priceMinUsd && "From " + formatPrice(f.priceMinUsd), f.priceMaxUsd && "Up to " + formatPrice(f.priceMaxUsd),
    f.lengthMinFt && f.lengthMinFt + " ft min", f.lengthMaxFt && f.lengthMaxFt + " ft max",
    f.sleepsMin && "Sleeps " + f.sleepsMin + "+", (f.zip || f.place) && (f.zip || f.place) + " · " + (f.radiusMiles === 3000 ? "Nationwide" : (f.radiusMiles ?? 150) + " mi"),
  ].filter(Boolean).join(" · ");
}

export function InventoryFilters({ filters, autoOpen, onCommit }: {
  filters: ShopFilters; autoOpen: boolean; onCommit: (next: ShopFilters) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(filters);
  const [error, setError] = useState("");
  function open() {
    ref.current?.querySelector("form")?.reset();
    setDraft(filters);
    setError("");
    ref.current?.showModal();
  }
  useEffect(() => {
    if (autoOpen) open();
    else ref.current?.close();
  }, [autoOpen, filters]);
  function finish(next: ShopFilters) {
    ref.current?.close();
    onCommit(next);
  }
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const price = (name: string) => {
      const raw = String(data.get(name) ?? "").trim();
      return raw ? dollars(raw) : null;
    };
    const low = price("min"), high = price("max");
    if ([low, high].some(n => n != null && (!Number.isFinite(n) || n < 1000 || n > 2000000))) {
      setError("Enter a price from $1,000 to $2,000,000 or leave it blank.");
      return;
    }
    if ((low && high && low > high) || (draft.lengthMinFt && draft.lengthMaxFt && draft.lengthMinFt > draft.lengthMaxFt)) {
      setError("Check that each minimum is below its maximum.");
      return;
    }
    const location = (draft.zip || draft.place).trim();
    const zip = /^\d{5}$/.test(location);
    if (location && !zip && (!/^[a-z .,'-]{2,80}$/i.test(location) || !/[a-z]/i.test(location))) {
      setError("Enter a city, state or five-digit ZIP.");
      return;
    }
    finish({ ...draft, q: draft.q.trim(), zip: zip ? location : "", place: zip ? "" : location,
      radiusMiles: location ? draft.radiusMiles ?? 150 : null, priceMinUsd: low, priceMaxUsd: high, page: 1 });
  }
  const radii = [...new Set([10, 25, 50, 100, 150, 250, 500, 3000, draft.radiusMiles ?? 150])].sort((a,b) => a-b);
  return (
    <>
      <button type="button" data-testid="toggle-more-filters" onClick={open} aria-haspopup="dialog"
        className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-3 py-2.5 text-sm font-bold hover:border-[#2DE2D2]">
        <SlidersHorizontal size={17} className="text-[#2DE2D2]" /> Filters
      </button>
      <dialog ref={ref} aria-label="Filter RVs" onCancel={() => { if (autoOpen) onCommit(filters); }}
        className="fixed inset-0 m-auto mb-0 w-full max-w-lg max-h-[90dvh] rounded-t-3xl bg-[#081925] text-white backdrop:bg-black/65 sm:mb-auto sm:rounded-3xl">
        <form onSubmit={apply} className="flex max-h-[90dvh] flex-col">
          <div className="flex items-center justify-between px-5 py-3 border-b border-white/10">
            <h2 className="font-bold text-xl">Filter RVs</h2>
            <button type="button" aria-label="Close filters" onClick={() => finish(filters)} className="p-2"><X size={22} /></button>
          </div>
          <div className="grid grid-cols-2 gap-3 overflow-y-auto overscroll-contain p-5 text-sm text-slate-200">
            <label className="col-span-2">Make, model or keywords
              <input className={field} data-testid="filter-q" value={draft.q} maxLength={120} onChange={e => setDraft({...draft, q:e.target.value})} placeholder="Any make or model" />
            </label>
            <label className="col-span-2">RV type
              <select className={field} data-testid="filter-type" value={draft.rvType} onChange={e => setDraft({...draft, rvType:e.target.value as ShopFilters["rvType"]})}>
                <option value="">All RVs</option>{Object.entries(labels).map(([v,label]) => <option key={v} value={v}>{label}</option>)}
              </select>
            </label>
            {(["min","max"] as const).map(k => (
              <label key={k}>{k === "min" ? "Min price" : "Max budget"}
                <input className={field} name={k} data-testid={"filter-price-" + k} inputMode="numeric" placeholder="Any"
                  key={String(k === "min" ? filters.priceMinUsd : filters.priceMaxUsd)}
                  defaultValue={(k === "min" ? filters.priceMinUsd : filters.priceMaxUsd) ?? ""} />
              </label>
            ))}
            <label>City or ZIP
              <input className={field} data-testid="filter-place" value={draft.zip || draft.place} placeholder="Anywhere" maxLength={80} onChange={e => setDraft({...draft, place:e.target.value, zip:""})} />
            </label>
            <label>Distance
              <select className={field} data-testid="filter-radius" disabled={!draft.place && !draft.zip} value={draft.radiusMiles ?? 150} onChange={e => setDraft({...draft, radiusMiles:Number(e.target.value)})}>
                {radii.map(r => <option key={r} value={r}>{r === 3000 ? "Nationwide" : r + " miles"}</option>)}
              </select>
            </label>
            <label>Condition
              <select className={field} data-testid="filter-condition" value={draft.condition} onChange={e => setDraft({...draft, condition:e.target.value as ShopFilters["condition"]})}>
                <option value="">Any</option><option value="new">New</option><option value="used">Used</option>
              </select>
            </label>
            <label>Fuel
              <select className={field} value={draft.fuel ?? ""} onChange={e => setDraft({...draft, fuel:e.target.value as ShopFilters["fuel"]})}>
                <option value="">Any</option><option value="diesel">Diesel</option><option value="gas">Gas</option>
              </select>
            </label>
            {(["lengthMinFt","lengthMaxFt","sleepsMin"] as const).map((k, i) => (
              <label key={k}>{["Min length (ft)", "Max length (ft)", "Sleeps at least"][i]}
                <input type="number" inputMode="decimal" className={field} placeholder="Any" min={i === 2 ? 1 : 8} max={i === 2 ? 12 : 60}
                  step={i === 2 ? 1 : 0.1} value={draft[k] ?? ""} onChange={e => setDraft({...draft, [k]: e.target.value ? Number(e.target.value) : null})} />
              </label>
            ))}
            <label>Sort by
              <select className={field} data-testid="filter-sort" value={draft.sort} onChange={e => setDraft({...draft, sort:e.target.value as ShopFilters["sort"]})}>
                {SHOP_SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          </div>
          <div className="border-t border-white/10 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {error && <p role="alert" className="mb-2 text-sm text-rose-200">{error}</p>}
            <div className="flex items-center gap-5">
              <button type="button" className="p-2 text-sm font-bold" onClick={() => finish(defaultShopFilters(filters.view))}>Clear all</button>
              <button type="submit" data-testid="filter-apply" className="flex-1 rounded-xl bg-[#2DE2D2] p-3 font-bold text-[#040B12]">Show RVs</button>
            </div>
          </div>
        </form>
      </dialog>
    </>
  );
}
