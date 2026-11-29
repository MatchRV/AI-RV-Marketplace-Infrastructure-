import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import {
  ArrowRight,
  Check,
  GitCompare,
  Heart,
  LayoutGrid,
  Layers,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Truck,
  X,
} from "lucide-react";

export interface PreviewListingInput {
  id: number | string;
  title: string;
  make?: string;
  model?: string;
  year?: number;
  type?: string;
  price?: number;
  sleeps?: number;
  dryWeight?: number | null;
  length?: number | null;
  images?: string[];
  location?: string;
  dealerName?: string;
}

interface PreviewCard {
  id: string;
  title: string;
  rvType: string;
  condition: string;
  price: number;
  sleeps: number;
  lengthFt: number;
  dryWeightLbs: number | null;
  dealerLabel: string;
  image: string;
  matchScore: number;
  verified: boolean;
  isLive: boolean;
}

const EXAMPLE_CARDS: PreviewCard[] = [
  {
    id: "example-1",
    title: "2026 Grand Design Imagine 2400BH",
    rvType: "Travel Trailer",
    condition: "New",
    price: 36995,
    sleeps: 8,
    lengthFt: 28,
    dryWeightLbs: 5725,
    dealerLabel: "Example preview · 42 mi away",
    image: "/rv-images/travel_trailer_1.png",
    matchScore: 96,
    verified: true,
    isLive: false,
  },
  {
    id: "example-2",
    title: "2025 Forest River Rockwood Mini Lite 2509S",
    rvType: "Travel Trailer",
    condition: "New",
    price: 33490,
    sleeps: 6,
    lengthFt: 26,
    dryWeightLbs: 5340,
    dealerLabel: "Example preview · 68 mi away",
    image: "/rv-images/fifth_wheel_1.png",
    matchScore: 93,
    verified: true,
    isLive: false,
  },
  {
    id: "example-3",
    title: "2024 Winnebago Minnie Winnie 25B",
    rvType: "Class C",
    condition: "Used",
    price: 58900,
    sleeps: 6,
    lengthFt: 26,
    dryWeightLbs: null,
    dealerLabel: "Example preview · 95 mi away",
    image: "/rv-images/class_c_1.png",
    matchScore: 91,
    verified: true,
    isLive: false,
  },
  {
    id: "example-4",
    title: "2025 Jayco Swift 20T Camper Van",
    rvType: "Class B",
    condition: "New",
    price: 94500,
    sleeps: 2,
    lengthFt: 21,
    dryWeightLbs: null,
    dealerLabel: "Example preview · 110 mi away",
    image: "/rv-images/class_b_1.png",
    matchScore: 89,
    verified: false,
    isLive: false,
  },
];

const AI_PRESETS = [
  {
    label: "Family bunkhouse · F-150",
    prompt: "Travel trailer that sleeps 6, under 30 ft, towed by a 2022 Ford F-150",
    filters: ["Travel Trailer", "Sleeps 6+", "≤ 30 ft", "Half-ton tow fit"],
    summary: "Curated 18 live matches under 6,500 lbs dry weight with bunk beds and verified hitch specs.",
    cardIdx: [0, 1],
  },
  {
    label: "Class C under $60k",
    prompt: "Class C under $60k within 200 miles with a slide-out and sleeps 6",
    filters: ["Class C", "Under $60,000", "Slide-out", "Sleeps 6+"],
    summary: "Found 11 in-stock Class C motorhomes with published floorplan specs and dealer pricing.",
    cardIdx: [2, 0],
  },
  {
    label: "Easy-park camper van",
    prompt: "Class B camper van under 22 ft for national parks and weekend trips",
    filters: ["Class B", "≤ 22 ft", "Easy park", "2+ sleepers"],
    summary: "Narrowed to 9 compact camper vans with full hookup specs and transparent asking prices.",
    cardIdx: [3, 2],
  },
] as const;

const TOW_VEHICLES = [
  {
    name: "2022 Ford F-150 3.5L EcoBoost",
    maxTow: 11200,
    payload: 1840,
    hitchEst: 760,
    loadedTrailer: 6850,
    marginPct: 61,
    verdict: "Good fit",
    tone: "good" as const,
    note: "61% of tow capacity used. Door-sticker payload still has room for family & gear.",
  },
  {
    name: "2024 Toyota Tacoma TRD",
    maxTow: 6400,
    payload: 1230,
    hitchEst: 760,
    loadedTrailer: 6850,
    marginPct: 100,
    verdict: "Exceeds limit",
    tone: "danger" as const,
    note: "Loaded trailer exceeds tow rating and eats 62% of payload before passengers. MatchRV flags ultralights instead.",
  },
  {
    name: "2023 Ram 2500 6.4L HEMI",
    maxTow: 15040,
    payload: 3050,
    hitchEst: 760,
    loadedTrailer: 6850,
    marginPct: 46,
    verdict: "Comfortable fit",
    tone: "good" as const,
    note: "46% of tow rating with generous payload margin for bikes, water, and highway wind.",
  },
] as const;

type ShowcaseTab = "discover" | "ask" | "compare" | "tow" | "inquire";

const TABS: Array<{ id: ShowcaseTab; label: string; shortLabel: string; icon: typeof Layers }> = [
  { id: "discover", label: "Discover", shortLabel: "Discover", icon: Layers },
  { id: "ask", label: "Ask AI", shortLabel: "Ask AI", icon: Sparkles },
  { id: "compare", label: "Compare", shortLabel: "Compare", icon: GitCompare },
  { id: "tow", label: "Tow Fit", shortLabel: "Tow Fit", icon: Truck },
  { id: "inquire", label: "Ask Dealer", shortLabel: "Dealer", icon: MessageSquare },
];

function formatTypeName(raw?: string): string {
  if (!raw) return "RV";
  return raw.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function toPreviewCards(live?: PreviewListingInput[]): PreviewCard[] {
  if (!live || live.length === 0) return EXAMPLE_CARDS;
  const mapped: PreviewCard[] = live
    .filter((item) => item.images && item.images.length > 0 && item.price && item.price > 0)
    .slice(0, 4)
    .map((item, i) => ({
      id: String(item.id),
      title: item.title || `${item.year ?? ""} ${item.make ?? ""} ${item.model ?? ""}`.trim(),
      rvType: formatTypeName(item.type),
      condition: "Live unit",
      price: item.price ?? 0,
      sleeps: item.sleeps ?? 4,
      lengthFt: item.length ?? 28,
      dryWeightLbs: item.dryWeight ?? null,
      dealerLabel: item.location || item.dealerName || "Live dealer inventory",
      image: item.images![0],
      matchScore: 96 - i * 2,
      verified: true,
      isLive: true,
    }));
  return mapped.length >= 2 ? mapped : EXAMPLE_CARDS;
}

export function AppShowcase({ liveListings }: { liveListings?: PreviewListingInput[] }) {
  const cards = useMemo(() => toPreviewCards(liveListings), [liveListings]);
  const [activeTab, setActiveTab] = useState<ShowcaseTab>("discover");
  const [autoPlay, setAutoPlay] = useState(true);
  const [browseMode, setBrowseMode] = useState<"swipe" | "grid">("swipe");
  const [cardIdx, setCardIdx] = useState(0);
  const [swipeAnim, setSwipeAnim] = useState<"save" | "pass" | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>(() => [cards[0]?.id ?? "example-1", cards[1]?.id ?? "example-2"]);
  const [aiPresetIdx, setAiPresetIdx] = useState(0);
  const [towIdx, setTowIdx] = useState(0);
  const [inquirySent, setInquirySent] = useState(false);

  const currentCard = cards[cardIdx % cards.length];
  const nextCard = cards[(cardIdx + 1) % cards.length];
  const usingExamples = !cards[0]?.isLive;

  // Respect prefers-reduced-motion: pause automatic cycling if the user prefers reduced motion.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setAutoPlay(false);
    }
  }, []);

  // Auto-cycle showcase tabs so visitors immediately see the app come alive.
  useEffect(() => {
    if (!autoPlay) return;
    const timer = window.setInterval(() => {
      setActiveTab((prev) => {
        const idx = TABS.findIndex((t) => t.id === prev);
        return TABS[(idx + 1) % TABS.length].id;
      });
    }, 6500);
    return () => window.clearInterval(timer);
  }, [autoPlay]);

  // Subtle auto-swipe pulse while viewing Discover in auto-play mode.
  useEffect(() => {
    if (!autoPlay || activeTab !== "discover" || browseMode !== "swipe") return;
    const t1 = window.setTimeout(() => {
      setSwipeAnim("save");
    }, 2800);
    const t2 = window.setTimeout(() => {
      setSwipeAnim(null);
      setCardIdx((i) => (i + 1) % cards.length);
    }, 3150);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [autoPlay, activeTab, browseMode, cardIdx, cards.length]);

  function selectTab(id: ShowcaseTab) {
    setAutoPlay(false);
    setActiveTab(id);
  }

  function handleSwipe(direction: "save" | "pass") {
    setAutoPlay(false);
    if (swipeAnim) return;
    setSwipeAnim(direction);
    if (direction === "save" && currentCard) {
      setSavedIds((prev) => (prev.includes(currentCard.id) ? prev : [...prev, currentCard.id]));
    }
    window.setTimeout(() => {
      setSwipeAnim(null);
      setCardIdx((i) => (i + 1) % cards.length);
    }, 310);
  }

  function handleUndo() {
    setAutoPlay(false);
    setCardIdx((i) => (i - 1 + cards.length) % cards.length);
  }

  const aiPreset = AI_PRESETS[aiPresetIdx];
  const towVehicle = TOW_VEHICLES[towIdx];

  return (
    <div className="w-full max-w-[440px] mx-auto lg:ml-auto" aria-label="Interactive MatchRV App sneak peek">
      {/* Top interactive tour strip */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="inline-flex items-center gap-2 text-xs font-app-mono text-[#8FF5EA] tracking-wide uppercase">
          <span className="w-2 h-2 rounded-full bg-[#2DE2D2] animate-pulse" />
          <span>MatchRV App · Interactive Sneak Peek</span>
        </div>
        <button
          type="button"
          onClick={() => setAutoPlay((p) => !p)}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0A1A27] px-2.5 py-1 text-[11px] font-medium text-[#A3B5C1] hover:border-[#2DE2D2]/50 hover:text-white transition-colors"
          aria-pressed={autoPlay}
        >
          {autoPlay ? <Pause className="w-3 h-3 text-[#2DE2D2]" /> : <Play className="w-3 h-3 text-[#2DE2D2]" />}
          <span>{autoPlay ? "Auto-tour on" : "Paused"}</span>
        </button>
      </div>

      {/* Feature selector pills above phone */}
      <div className="flex flex-wrap gap-1.5 mb-3" role="tablist" aria-label="MatchRV App preview screens">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all border ${
                active
                  ? "bg-[#2DE2D2] text-[#040B12] border-[#2DE2D2] shadow-[0_0_20px_rgba(45,226,210,0.28)]"
                  : "bg-[#07131D]/90 text-[#A3B5C1] border-white/10 hover:border-[#2DE2D2]/40 hover:text-white"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Authentic MatchRV-APP dark phone frame (#040B12 / #07131D / #2DE2D2) */}
      <div className="relative rounded-[2.25rem] p-[6px] bg-gradient-to-b from-[#2DE2D2]/40 via-white/15 to-[#0E2231] shadow-[0_28px_80px_rgba(0,0,0,0.65)]">
        <div className="rounded-[1.95rem] bg-[#040B12] overflow-hidden border border-white/10">
          {/* Status bar + dynamic notch */}
          <div className="flex items-center justify-between px-5 pt-3 pb-2 bg-[#040B12]">
            <span className="font-app-mono text-[11px] text-[#A3B5C1]">9:41</span>
            <div className="w-20 h-4 rounded-full bg-[#0A1A27] border border-white/10" aria-hidden="true" />
            <span className="font-app-mono text-[10px] text-[#2DE2D2]">LIVE</span>
          </div>

          {/* Auto-play progress rail */}
          <div className="h-[2px] w-full bg-white/5 overflow-hidden" aria-hidden="true">
            {autoPlay && <div key={activeTab} className="h-full bg-[#2DE2D2] mrv-progress-bar" />}
          </div>

          {/* App screen viewport */}
          <div className="min-h-[452px] px-4 pt-3 pb-3 flex flex-col justify-between bg-[#040B12]">
            {activeTab === "discover" && (
              <div className="flex flex-col flex-1">
                {/* MatchRV App header: wordmark + Swipe/Grid chips */}
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="font-app-display font-extrabold text-base tracking-tight text-[#EAF2F5]">
                      Match<span className="text-[#2DE2D2]">RV</span>
                    </span>
                    <span className="rounded-full bg-[#04211F] border border-[#086A63] px-2 py-0.5 font-app-mono text-[10px] text-[#8FF5EA]">
                      {usingExamples ? "Preview" : "Live"}
                    </span>
                  </div>
                  <div className="inline-flex rounded-full bg-[#0A1A27] p-0.5 border border-white/10">
                    <button
                      type="button"
                      onClick={() => { setAutoPlay(false); setBrowseMode("swipe"); }}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        browseMode === "swipe" ? "bg-[#2DE2D2] text-[#040B12]" : "text-[#A3B5C1]"
                      }`}
                    >
                      <Layers className="w-3 h-3" /> Swipe
                    </button>
                    <button
                      type="button"
                      onClick={() => { setAutoPlay(false); setBrowseMode("grid"); }}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        browseMode === "grid" ? "bg-[#2DE2D2] text-[#040B12]" : "text-[#A3B5C1]"
                      }`}
                    >
                      <LayoutGrid className="w-3 h-3" /> Grid
                    </button>
                  </div>
                </div>

                {browseMode === "swipe" && currentCard ? (
                  <>
                    {/* Stacked deck */}
                    <div className="relative flex-1 min-h-[322px]">
                      {/* Back peek card */}
                      {nextCard && (
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-2 top-2 bottom-0 rounded-[1.35rem] bg-[#07131D] border border-white/10 scale-[0.96] opacity-55 overflow-hidden"
                        >
                          <img src={nextCard.image} alt="" className="w-full h-40 object-cover opacity-60" />
                        </div>
                      )}

                      {/* Active card */}
                      <div
                        key={`${currentCard.id}-${cardIdx}`}
                        className={`relative h-full rounded-[1.35rem] bg-[#07131D] border border-white/15 overflow-hidden flex flex-col shadow-xl ${
                          swipeAnim === "save"
                            ? "mrv-anim-save border-[#2DE2D2]"
                            : swipeAnim === "pass"
                              ? "mrv-anim-pass border-[#FF6B57]"
                              : "mrv-anim-enter"
                        }`}
                      >
                        <div className="relative h-44 bg-[#0E2231] overflow-hidden">
                          <img
                            src={currentCard.image}
                            alt={currentCard.title}
                            width={400}
                            height={260}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#07131D] via-transparent to-transparent" />
                          {swipeAnim === "save" && (
                            <div className="absolute top-3 left-3 rounded-lg border-2 border-[#2DE2D2] bg-[#04211F]/90 px-2.5 py-1 font-app-mono text-xs font-bold text-[#2DE2D2] uppercase">
                              Saved ♥
                            </div>
                          )}
                          {swipeAnim === "pass" && (
                            <div className="absolute top-3 right-3 rounded-lg border-2 border-[#FF6B57] bg-[#040B12]/90 px-2.5 py-1 font-app-mono text-xs font-bold text-[#FF6B57] uppercase">
                              Passed ✕
                            </div>
                          )}
                          <div className="absolute bottom-2.5 left-3 flex flex-wrap gap-1.5">
                            <span className="rounded-full bg-[#0E2231]/90 border border-white/15 px-2 py-0.5 font-app-mono text-[10px] text-[#EAF2F5]">
                              {currentCard.rvType}
                            </span>
                            <span className="rounded-full bg-[#04211F]/95 border border-[#086A63] px-2 py-0.5 font-app-mono text-[10px] text-[#8FF5EA]">
                              {currentCard.matchScore}% fit
                            </span>
                          </div>
                        </div>

                        <div className="p-3.5 flex flex-col gap-1 flex-1">
                          <h3 className="font-app-display font-bold text-[15px] leading-snug text-[#EAF2F5] line-clamp-2">
                            {currentCard.title}
                          </h3>
                          <p className="font-app-display font-bold text-xl text-[#2DE2D2]">
                            ${currentCard.price.toLocaleString("en-US")}
                          </p>
                          <p className="text-xs text-[#A3B5C1]">
                            Sleeps {currentCard.sleeps} · {currentCard.lengthFt} ft
                            {currentCard.dryWeightLbs ? ` · ${currentCard.dryWeightLbs.toLocaleString("en-US")} lbs dry` : ""}
                          </p>
                          <p className="text-[11px] text-[#A3B5C1]/80 mt-auto pt-1 truncate">
                            {currentCard.dealerLabel}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Interactive Swipe action buttons matching mobile/src/app/(tabs)/index.tsx */}
                    <div className="flex items-center gap-2 mt-3">
                      <button
                        type="button"
                        onClick={handleUndo}
                        className="rounded-xl border border-white/15 bg-[#0A1A27] px-2.5 py-2 text-xs font-semibold text-[#A3B5C1] hover:text-white hover:border-white/30 transition-colors"
                        aria-label="Undo last card"
                        title="Undo"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwipe("pass")}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#FF6B57]/15 border border-[#FF6B57]/40 py-2 text-xs font-bold text-[#FF6B57] hover:bg-[#FF6B57]/25 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" /> Pass
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwipe("save")}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#2DE2D2] py-2 text-xs font-bold text-[#040B12] hover:brightness-110 transition-all"
                      >
                        <Heart className="w-3.5 h-3.5" /> Save
                      </button>
                    </div>
                  </>
                ) : (
                  /* Grid mode inside phone */
                  <div className="grid grid-cols-2 gap-2.5 flex-1">
                    {cards.slice(0, 4).map((item) => (
                      <div key={item.id} className="rounded-xl bg-[#07131D] border border-white/10 overflow-hidden flex flex-col">
                        <img src={item.image} alt={item.title} className="w-full h-24 object-cover bg-[#0E2231]" />
                        <div className="p-2 flex flex-col gap-0.5">
                          <p className="text-[11px] font-semibold text-[#EAF2F5] line-clamp-2 leading-tight">{item.title}</p>
                          <p className="text-xs font-bold text-[#2DE2D2]">${item.price.toLocaleString("en-US")}</p>
                          <p className="font-app-mono text-[10px] text-[#A3B5C1]">Sleeps {item.sleeps} · {item.lengthFt} ft</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "ask" && (
              <div className="flex flex-col gap-3 flex-1">
                <div>
                  <p className="font-app-display font-bold text-lg text-[#EAF2F5]">Ask MatchRV AI</p>
                  <p className="text-xs text-[#A3B5C1]">Plain words turn into live inventory filters.</p>
                </div>

                <div className="rounded-2xl bg-[#0A1A27] border border-[#2DE2D2]/40 p-3">
                  <p className="font-app-mono text-[10px] uppercase text-[#2DE2D2] mb-1">Shopper prompt</p>
                  <p className="text-xs text-[#EAF2F5] leading-relaxed">“{aiPreset.prompt}”</p>
                </div>

                {/* Preset chips */}
                <div className="flex flex-wrap gap-1.5">
                  {AI_PRESETS.map((preset, i) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => { setAutoPlay(false); setAiPresetIdx(i); }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium border transition-colors ${
                        i === aiPresetIdx
                          ? "bg-[#04211F] border-[#2DE2D2] text-[#8FF5EA]"
                          : "bg-[#07131D] border-white/10 text-[#A3B5C1] hover:text-white"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {/* Parsed filter pills + curated matches */}
                <div className="rounded-2xl bg-[#07131D] border border-white/10 p-3 flex flex-col gap-2.5 flex-1">
                  <div className="flex flex-wrap gap-1.5">
                    {aiPreset.filters.map((f) => (
                      <span
                        key={f}
                        className="rounded-md bg-[#0E2231] border border-[#2DE2D2]/30 px-2 py-0.5 font-app-mono text-[10px] text-[#8FF5EA]"
                      >
                        ✓ {f}
                      </span>
                    ))}
                  </div>
                  <p className="text-[11px] text-[#A3B5C1] leading-relaxed">{aiPreset.summary}</p>
                  <div className="space-y-2 mt-auto">
                    {aiPreset.cardIdx.map((idx) => {
                      const unit = cards[idx % cards.length];
                      return (
                        <div key={unit.id} className="flex items-center gap-2.5 rounded-xl bg-[#0A1A27] p-2 border border-white/10">
                          <img src={unit.image} alt={unit.title} className="w-14 h-11 rounded-lg object-cover shrink-0" />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-[#EAF2F5] truncate">{unit.title}</p>
                            <p className="text-xs font-bold text-[#2DE2D2]">${unit.price.toLocaleString("en-US")}</p>
                          </div>
                          <span className="font-app-mono text-[10px] text-[#8FF5EA] shrink-0">{unit.matchScore}%</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <Link
                  href="/outfitter"
                  className="w-full rounded-xl bg-[#2DE2D2] text-[#040B12] py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-110 transition-all"
                >
                  Try Ask AI Live <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}

            {activeTab === "compare" && (
              <div className="flex flex-col gap-3 flex-1">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-app-display font-bold text-lg text-[#EAF2F5]">Compare Saved</p>
                    <p className="text-xs text-[#A3B5C1]">Unknown specs stay honest — never guessed.</p>
                  </div>
                  <span className="rounded-full bg-[#04211F] border border-[#086A63] px-2.5 py-0.5 font-app-mono text-[10px] text-[#8FF5EA]">
                    {savedIds.length} saved
                  </span>
                </div>

                <div className="rounded-2xl bg-[#07131D] border border-white/10 overflow-hidden flex-1">
                  <div className="grid grid-cols-3 border-b border-white/10 bg-[#0A1A27] p-2.5 gap-2">
                    <div className="font-app-mono text-[10px] uppercase text-[#A3B5C1] self-end">Spec</div>
                    {cards.slice(0, 2).map((u) => (
                      <div key={u.id} className="min-w-0">
                        <img src={u.image} alt={u.title} className="w-full h-14 object-cover rounded-lg mb-1" />
                        <p className="text-[11px] font-semibold text-[#EAF2F5] line-clamp-2 leading-tight">{u.title}</p>
                      </div>
                    ))}
                  </div>
                  {[
                    {
                      label: "Price",
                      a: `$${cards[0].price.toLocaleString("en-US")}`,
                      b: `$${cards[1].price.toLocaleString("en-US")}`,
                      win: cards[0].price <= cards[1].price ? "a" : "b",
                    },
                    {
                      label: "Sleeps",
                      a: `${cards[0].sleeps} people`,
                      b: `${cards[1].sleeps} people`,
                      win: cards[0].sleeps >= cards[1].sleeps ? "a" : "b",
                    },
                    {
                      label: "Length",
                      a: `${cards[0].lengthFt} ft`,
                      b: `${cards[1].lengthFt} ft`,
                      win: "none",
                    },
                    {
                      label: "Dry Wt",
                      a: cards[0].dryWeightLbs ? `${cards[0].dryWeightLbs.toLocaleString("en-US")} lbs` : "Not listed",
                      b: cards[1].dryWeightLbs ? `${cards[1].dryWeightLbs.toLocaleString("en-US")} lbs` : "Not listed",
                      win: "b",
                    },
                    {
                      label: "Fit Score",
                      a: `${cards[0].matchScore}%`,
                      b: `${cards[1].matchScore}%`,
                      win: "a",
                    },
                  ].map((row) => (
                    <div key={row.label} className="grid grid-cols-3 border-b border-white/5 last:border-0 px-2.5 py-2 text-[11px] gap-2">
                      <span className="font-app-mono text-[10px] uppercase text-[#A3B5C1]">{row.label}</span>
                      <span className={row.win === "a" ? "font-bold text-[#2DE2D2]" : "text-[#EAF2F5]"}>{row.a}</span>
                      <span className={row.win === "b" ? "font-bold text-[#2DE2D2]" : "text-[#EAF2F5]"}>{row.b}</span>
                    </div>
                  ))}
                </div>

                <Link
                  href="/swipe"
                  className="w-full rounded-xl bg-[#2DE2D2] text-[#040B12] py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-110 transition-all"
                >
                  Build Your Shortlist <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}

            {activeTab === "tow" && (
              <div className="flex flex-col gap-3 flex-1">
                <div>
                  <p className="font-app-display font-bold text-lg text-[#EAF2F5]">Tow-Fit Check</p>
                  <p className="text-xs text-[#A3B5C1]">Tap a truck to see live weight &amp; payload math.</p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {TOW_VEHICLES.map((v, i) => (
                    <button
                      key={v.name}
                      type="button"
                      onClick={() => { setAutoPlay(false); setTowIdx(i); }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium border transition-colors ${
                        i === towIdx
                          ? "bg-[#2DE2D2] text-[#040B12] border-[#2DE2D2] font-bold"
                          : "bg-[#07131D] border-white/10 text-[#A3B5C1] hover:text-white"
                      }`}
                    >
                      {v.name.split(" ").slice(1, 3).join(" ")}
                    </button>
                  ))}
                </div>

                <div className="rounded-2xl bg-[#07131D] border border-white/10 p-3.5 flex flex-col gap-2.5 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#EAF2F5]">{towVehicle.name}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-app-mono text-[10px] font-bold uppercase ${
                        towVehicle.tone === "danger"
                          ? "bg-[#FF6B57]/20 text-[#FF6B57] border border-[#FF6B57]/40"
                          : "bg-[#04211F] text-[#2DE2D2] border border-[#086A63]"
                      }`}
                    >
                      {towVehicle.verdict}
                    </span>
                  </div>

                  {/* Capacity meter */}
                  <div>
                    <div className="flex justify-between font-app-mono text-[10px] text-[#A3B5C1] mb-1">
                      <span>Est. loaded: {towVehicle.loadedTrailer.toLocaleString("en-US")} lbs</span>
                      <span>Max tow: {towVehicle.maxTow.toLocaleString("en-US")} lbs</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#0E2231] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          towVehicle.tone === "danger" ? "bg-[#FF6B57]" : "bg-[#2DE2D2]"
                        }`}
                        style={{ width: `${Math.min(100, towVehicle.marginPct)}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-[#0A1A27] border border-white/10 p-2.5">
                      <p className="font-app-mono text-[10px] text-[#A3B5C1]">Est. Hitch Wt</p>
                      <p className="text-sm font-bold text-[#EAF2F5]">{towVehicle.hitchEst} lbs</p>
                    </div>
                    <div className="rounded-xl bg-[#0A1A27] border border-white/10 p-2.5">
                      <p className="font-app-mono text-[10px] text-[#A3B5C1]">Truck Payload</p>
                      <p className="text-sm font-bold text-[#EAF2F5]">{towVehicle.payload.toLocaleString("en-US")} lbs</p>
                    </div>
                  </div>

                  <p className="text-[11px] text-[#A3B5C1] leading-relaxed">{towVehicle.note}</p>
                </div>

                <Link
                  href="/tow-guide"
                  className="w-full rounded-xl bg-[#2DE2D2] text-[#040B12] py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-110 transition-all"
                >
                  Check Your Own Truck <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}

            {activeTab === "inquire" && (
              <div className="flex flex-col gap-3 flex-1">
                <div>
                  <p className="font-app-display font-bold text-lg text-[#EAF2F5]">Ask the Dealer</p>
                  <p className="text-xs text-[#A3B5C1]">Message the exact lot holding the unit — no lead-farm blasts.</p>
                </div>

                <div className="rounded-2xl bg-[#07131D] border border-white/10 p-3 flex items-center gap-2.5">
                  <img src={cards[0].image} alt={cards[0].title} className="w-16 h-12 rounded-lg object-cover shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#EAF2F5] truncate">{cards[0].title}</p>
                    <p className="text-xs font-bold text-[#2DE2D2]">${cards[0].price.toLocaleString("en-US")}</p>
                    <p className="text-[10px] text-[#A3B5C1] truncate">{cards[0].dealerLabel}</p>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#0A1A27] border border-white/10 p-3 space-y-2.5 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] text-[#8FF5EA] font-medium">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#2DE2D2]" />
                    <span>Preview before anything sends</span>
                  </div>
                  <div className="rounded-xl bg-[#07131D] border border-white/10 p-2.5 text-xs text-[#EAF2F5] leading-relaxed">
                    “Hi — is this unit still on the lot? I tow with a half-ton truck and would like out-the-door pricing and walk-through availability.”
                  </div>
                  {inquirySent ? (
                    <div className="rounded-xl bg-[#04211F] border border-[#086A63] p-2.5 flex items-center gap-2 text-xs text-[#8FF5EA]">
                      <Check className="w-4 h-4 text-[#2DE2D2] shrink-0" />
                      <span>Preview simulated — in the live app this tracks dealer status &amp; price drops.</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => { setAutoPlay(false); setInquirySent(true); }}
                      className="w-full rounded-xl bg-[#2DE2D2] text-[#040B12] py-2.5 text-xs font-bold hover:brightness-110 transition-all"
                    >
                      Simulate Availability Check
                    </button>
                  )}
                </div>

                <Link
                  href="/shop"
                  className="w-full rounded-xl border border-white/15 bg-[#0A1A27] text-[#EAF2F5] py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:border-[#2DE2D2]/50 transition-colors"
                >
                  Browse Real Units to Inquire <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </div>

          {/* Authentic 5-tab bottom bar matching mobile/src/app/(tabs)/_layout.tsx */}
          <div className="grid grid-cols-5 border-t border-[#16303F] bg-[#07131D] px-1 py-2">
            {TABS.map(({ id, shortLabel, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => selectTab(id)}
                  className={`flex flex-col items-center justify-center gap-0.5 py-0.5 transition-colors ${
                    active ? "text-[#2DE2D2]" : "text-[#A3B5C1]/70 hover:text-[#EAF2F5]"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] font-medium">{shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <p className="mt-2.5 text-center text-[11px] text-[#A3B5C1]/75">
        {usingExamples
          ? "Interactive preview of the MatchRV iOS & Android app (example units shown)."
          : "Interactive preview of the MatchRV app using live inventory from matchrv.com."}
      </p>
    </div>
  );
}
