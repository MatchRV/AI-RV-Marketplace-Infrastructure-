import { useEffect, useState, type FormEvent } from "react";
import { SEO } from "@/components/seo";
import {
  LuxuryAdvisorContactStrip,
  LuxuryFooter,
  LuxuryHeader,
  luxuryServiceLink,
} from "@/components/luxury-chrome";
import { trackLuxuryConversion, type LuxuryLeadPath } from "@/lib/luxury-analytics";
import "./luxury.css";

const BRAND = [
  "Any qualifying luxury brand",
  "Tiffin",
  "Newmar",
  "Foretravel",
  "Newell",
  "Entegra Coach",
  "American Coach",
  "Marathon Coach",
  "Liberty Coach",
  "Millennium Luxury Coaches",
  "LOKI Coach",
  "Featherlite Coaches",
  "Emerald Luxury Coaches",
  "Other Prevost conversion",
];

const PAGES = {
  "/factory-order": {
    kind: "factory",
    leadPath: "factory_order" as LuxuryLeadPath,
    title: "Factory Order Concierge",
    intro:
      "Make your next coach your own. Tell us what you envision and we can help you prepare for a conversation with the appropriate factory or authorized dealer.",
    cta: "Request an order consultation",
  },
  "/private-collection": {
    kind: "collection-interest",
    leadPath: "private_collection" as LuxuryLeadPath,
    title: "The Private Collection",
    intro:
      "A curated collection of independently reviewed owner submissions, not an unfiltered classifieds feed.",
    cta: "Request details",
  },
  "/seller-application": {
    kind: "seller",
    leadPath: "seller_application" as LuxuryLeadPath,
    title: "Sell your luxury coach",
    intro:
      "Apply for consideration in our Private Collection. We review eligibility, ownership, condition, price and permission before publication.",
    cta: "Submit my application",
  },
  "/luxury-registry": {
    kind: "registry",
    leadPath: "luxury_registry" as LuxuryLeadPath,
    title: "The Luxury Registry",
    intro:
      "Looking for a rare build, model year or floorplan? Register your preferences for potential matching alerts. Email alerts will not begin until your consent and mailbox ownership have been confirmed.",
    cta: "Request matching alerts",
  },
} as const;

type Path = keyof typeof PAGES;
type Listing = {
  id: string;
  make: string;
  model: string;
  year: number;
  priceUsd: number;
  region: string;
  reviewedAt: string;
  expiresAt: string;
};

const field = "block w-full mt-1 rounded border border-[#bdb6a7] bg-white p-3 text-[#24231f] text-base";
const button = "rounded bg-[#d9bd86] text-[#181714] hover:bg-[#e8d1a5] font-semibold px-6 py-3 disabled:opacity-50";

async function post(path: string, body: Record<string, unknown>) {
  const response = await fetch("/api/luxury" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Unable to save. Please try again.");
  return data as { id?: string; withdrawalCode?: string; ok?: boolean };
}

export function LuxuryServices() {
  const path =
    typeof window === "undefined"
      ? "/factory-order"
      : (window.location.pathname.replace(/\/+$/, "") as Path);
  const page = PAGES[path] || PAGES["/factory-order"];
  const [items, setItems] = useState<Listing[]>([]);
  const [loadState, setLoadState] = useState("loading");
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ id?: string; withdrawalCode?: string } | null>(null);
  const [withdrawn, setWithdrawn] = useState(false);
  const [withdrawError, setWithdrawError] = useState("");

  useEffect(() => {
    if (page.kind !== "collection-interest") return;
    const c = new AbortController();
    fetch("/api/luxury/collection", { signal: c.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((d) => {
        setItems(d.items);
        setLoadState("ok");
      })
      .catch(() => {
        if (!c.signal.aborted) setLoadState("error");
      });
    return () => c.abort();
  }, [page.kind]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const f = new FormData(e.currentTarget);
    const p = new URLSearchParams(window.location.search);
    const budgetVal = f.get("budget") ? Number(f.get("budget")) : null;
    const makeVal = String(f.get("make") || "");
    try {
      const receipt = await post("/requests/" + page.kind, {
        name: f.get("name"),
        email: f.get("email"),
        make: makeVal,
        model: f.get("model"),
        region: f.get("region"),
        notes: f.get("notes"),
        budget: budgetVal,
        year: f.get("year") ? Number(f.get("year")) : null,
        listingId: selected,
        consent: f.get("consent") === "on",
        mrv_hp: f.get("mrv_hp"),
        utm_source: p.get("utm_source"),
        utm_medium: p.get("utm_medium"),
        utm_campaign: p.get("utm_campaign"),
      });
      setResult(receipt);
      trackLuxuryConversion(page.leadPath, {
        make: makeVal || undefined,
        budgetUsd: budgetVal,
        unitId: selected || undefined,
        dedupeKey: receipt.id ?? page.kind,
        surface: path.slice(1),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setWithdrawError("");
    const f = new FormData(e.currentTarget);
    try {
      await post("/registry/withdraw", {
        id: String(f.get("enrollment") || "").trim(),
        code: String(f.get("code") || "").trim(),
      });
      setWithdrawn(true);
    } catch (err) {
      setWithdrawError(err instanceof Error ? err.message : "Unable to withdraw.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="luxury-experience min-h-screen bg-[#f5f1e8] text-[#24231f]">
      <SEO
        title={page.title + " | MatchRV Luxury"}
        description={page.intro}
        canonical={"https://luxury.matchrv.com" + path}
      />
      <LuxuryHeader basePath="/" />
      <main className="max-w-6xl mx-auto p-6 lg:px-12 py-12 sm:py-16">
        <div className="max-w-3xl mb-10">
          <a
            className="inline-block text-sm text-[#715b35] underline underline-offset-4 mb-5"
            href={luxuryServiceLink("/")}
          >
            Back to luxury inventory
          </a>
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-serif tracking-tight">{page.title}</h1>
          <p className="text-lg sm:text-xl mt-4 leading-relaxed">{page.intro}</p>
        </div>

        <div className="mb-10">
          <LuxuryAdvisorContactStrip surface={path.slice(1)} compact tone="light" />
        </div>

        {page.kind === "factory" && (
          <section className="grid md:grid-cols-3 gap-6 mb-12">
            {[
              ["Define your build", "Share model, travel needs, layout, finishes and budget."],
              [
                "Confirm the order path",
                "Newmar custom orders go through a dealer; Newell describes direct design consultations. Other builders' current process must be confirmed.",
              ],
              [
                "Decide with confidence",
                "Request an introduction only after reviewing options; no deposit, order, price or production slot is promised.",
              ],
            ].map(([title, copy]) => (
              <article className="border-t border-[#b59861] pt-4" key={title}>
                <h2 className="font-serif text-2xl">{title}</h2>
                <p className="mt-2 text-sm leading-relaxed">{copy}</p>
              </article>
            ))}
          </section>
        )}

        {page.kind === "collection-interest" && (
          <section aria-label="Approved collection" className="mb-12">
            {loadState === "loading" ? (
              <p role="status">Checking the collection…</p>
            ) : loadState === "error" ? (
              <p role="alert">The collection is temporarily unavailable.</p>
            ) : items.length === 0 ? (
              <div className="p-8 border border-[#c6bda9] bg-white">
                <h2 className="font-serif text-3xl">No approved coaches listed yet.</h2>
                <p className="mt-3">Join the Registry for your next coach or apply to place yours in the collection.</p>
                <a className="underline inline-block mt-4 mr-5" href={luxuryServiceLink("/luxury-registry")}>
                  Join the Registry
                </a>
                <a className="underline inline-block mt-4" href={luxuryServiceLink("/seller-application")}>
                  Apply to sell
                </a>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-6">
                {items.map((c) => (
                  <article className="border border-[#c6bda9] p-6 bg-white" key={c.id}>
                    <p className="text-sm">{c.region} · Pre-owned</p>
                    <h2 className="font-serif text-3xl mt-2">
                      {c.year} {c.make} {c.model}
                    </h2>
                    <p className="text-xl mt-3">${c.priceUsd.toLocaleString("en-US")} asking</p>
                    <p className="mt-2 text-sm">
                      Reviewed {c.reviewedAt.slice(0, 10)}. Confirm availability and condition before purchase.
                    </p>
                    <button
                      className={button + " mt-4"}
                      onClick={() => {
                        setSelected(c.id);
                        setResult(null);
                        requestAnimationFrame(() =>
                          document.getElementById("collection-inquiry")?.scrollIntoView({ block: "start" }),
                        );
                      }}
                      type="button"
                    >
                      Request details
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {(page.kind !== "collection-interest" || selected) && (
          <section
            id="collection-inquiry"
            className="scroll-mt-24 max-w-2xl bg-white border border-[#d5cdbc] p-6 md:p-9"
            data-ph-no-capture
          >
            {result ? (
              <div role="status">
                <h2 className="font-serif text-3xl">Request received</h2>
                <p className="mt-3">Saved with MatchRV. Nothing has been sent to a factory, seller or dealer.</p>
                <p className="mt-2 text-sm">Jonathan Kitchel will reply personally within 1 business day.</p>
                <p className="mt-2 break-all">Reference: {result.id}</p>
                {result.withdrawalCode && (
                  <>
                    <p className="mt-3">
                      Keep this private withdrawal code and your reference. Your enrollment expires in 90 days; no automatic email has been sent.
                    </p>
                    <p className="break-all font-mono mt-2" data-ph-no-capture>
                      {result.withdrawalCode}
                    </p>
                  </>
                )}
              </div>
            ) : (
              <form onSubmit={(e) => void submit(e)} className="grid gap-5" data-ph-no-capture autoComplete="off">
                <h2 className="font-serif text-2xl">{page.cta}</h2>
                {selected && (
                  <p>
                    {items.find((c) => c.id === selected)?.year} {items.find((c) => c.id === selected)?.make}{" "}
                    {items.find((c) => c.id === selected)?.model}
                  </p>
                )}
                <label>
                  Name
                  <input name="name" autoComplete="name" maxLength={100} required className={field} />
                </label>
                <label>
                  Email
                  <input name="email" autoComplete="email" type="email" maxLength={200} required className={field} />
                </label>
                {page.kind !== "collection-interest" && (
                  <>
                    <label>
                      Coach brand / conversion builder
                      <select name="make" required className={field}>
                        <option value="">Select builder</option>
                        {BRAND.map((b) => (
                          <option key={b}>{b}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Model or floorplan
                      <input name="model" required={page.kind === "seller"} maxLength={100} className={field} />
                    </label>
                    <label>
                      {page.kind === "seller" ? "Asking price (USD)" : "Maximum budget (USD)"}
                      <input name="budget" type="number" min={1} max={10000000} required className={field} />
                    </label>
                  </>
                )}
                {page.kind === "seller" && (
                  <>
                    <label>
                      Model / conversion year
                      <input name="year" type="number" min={1980} max={2035} required className={field} />
                    </label>
                    <label>
                      Region (no street address)
                      <input name="region" maxLength={60} required className={field} />
                    </label>
                  </>
                )}
                <label>
                  {page.kind === "seller" ? "Condition and service history" : "Preferences and timing"}
                  <textarea
                    name="notes"
                    maxLength={1000}
                    rows={4}
                    className={field}
                    placeholder="Do not include VIN, financial records, addresses or documents."
                  />
                </label>
                <label className="flex gap-3 items-start">
                  <input name="consent" type="checkbox" required className="mt-1" />
                  <span>
                    {page.kind === "registry"
                      ? "I request email alerts about matching coaches. I understand enrollment is subject to confirmation and expires in 90 days; I may withdraw at any time."
                      : "I authorize MatchRV to contact me about this request. This is not consent to marketing alerts or to share my contact details with another party."}{" "}
                    See our{" "}
                    <a href="https://matchrv.com/privacy" className="underline">
                      privacy policy
                    </a>
                    .
                  </span>
                </label>
                <div hidden aria-hidden="true">
                  <input name="mrv_hp" tabIndex={-1} autoComplete="off" />
                </div>
                {error && <p role="alert" className="text-rose-700 text-sm">{error}</p>}
                <button className={button} disabled={busy}>
                  {busy ? "Saving…" : page.cta}
                </button>
              </form>
            )}
          </section>
        )}

        {page.kind === "registry" && (
          <section id="withdraw" className="max-w-2xl border-t border-[#c6bda9] mt-12 pt-8">
            <h2 className="font-serif text-3xl">Withdraw your enrollment</h2>
            <p className="mt-3">
              Use your saved reference and private withdrawal code. If you lost them, use{" "}
              <a href="https://matchrv.com/contact" className="underline">
                Contact MatchRV
              </a>{" "}
              to request removal.
            </p>
            {withdrawn ? (
              <p role="status" className="mt-4">Enrollment withdrawn.</p>
            ) : (
              <form onSubmit={(e) => void withdraw(e)} className="grid gap-4 mt-4" data-ph-no-capture>
                <label>
                  Enrollment reference
                  <input required name="enrollment" maxLength={80} className={field} />
                </label>
                <label>
                  Withdrawal code
                  <input type="password" required name="code" maxLength={48} autoComplete="off" className={field} />
                </label>
                {withdrawError && <p role="alert" className="text-rose-700 text-sm">{withdrawError}</p>}
                <button className={button} disabled={busy}>
                  Withdraw alerts
                </button>
              </form>
            )}
          </section>
        )}
        <p className="mt-10 text-sm">
          Independent marketplace. No manufacturer endorsement, sales contract, payment processing or guarantee of availability.{" "}
          <a href="https://matchrv.com/terms" className="underline">
            Terms
          </a>
        </p>
      </main>
      <LuxuryFooter basePath="/" />
    </div>
  );
}
