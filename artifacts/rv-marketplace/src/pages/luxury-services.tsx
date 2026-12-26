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

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LuxuryServices({ ssrPath }: { ssrPath?: Path; params?: unknown } = {}) {
  const path =
    ssrPath ??
    (typeof window === "undefined"
      ? "/factory-order"
      : (window.location.pathname.replace(/\/+$/, "") as Path));
  const page = PAGES[path] || PAGES["/factory-order"];
  const [items, setItems] = useState<Listing[]>([]);
  const [loadState, setLoadState] = useState("loading");
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ id?: string; withdrawalCode?: string } | null>(null);
  const [withdrawn, setWithdrawn] = useState(false);
  const [withdrawError, setWithdrawError] = useState("");

  // Controlled form state for blur/submit inline validation (zero premature aria-invalid).
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [budget, setBudget] = useState("");
  const [year, setYear] = useState("");
  const [region, setRegion] = useState("");
  const [notes, setNotes] = useState("");
  const [consent, setConsent] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);

  const [enrollment, setEnrollment] = useState("");
  const [code, setCode] = useState("");
  const [withdrawTouched, setWithdrawTouched] = useState<Record<string, boolean>>({});
  const [withdrawSubmitted, setWithdrawSubmitted] = useState(false);

  useEffect(() => {
    setTouched({});
    setSubmitted(false);
    setError("");
    setConsent(false);
  }, [path, selected]);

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

  const parsedBudget = budget.trim() ? Number(budget.trim()) : NaN;
  const parsedYear = year.trim() ? Number(year.trim()) : NaN;

  const nameErr = !name.trim() ? "Enter your name." : "";
  const emailErr = !email.trim()
    ? "Enter your email address."
    : !EMAIL_RX.test(email.trim())
      ? "Enter a valid email address."
      : "";
  const makeErr =
    page.kind !== "collection-interest" && !make
      ? "Select a coach brand or conversion builder."
      : "";
  const modelErr =
    page.kind === "seller" && !model.trim()
      ? "Enter the coach model or floorplan."
      : "";
  const budgetErr =
    page.kind !== "collection-interest" &&
    (!Number.isInteger(parsedBudget) || parsedBudget < 1 || parsedBudget > 10_000_000)
      ? "Enter an amount between $1 and $10,000,000."
      : "";
  const yearErr =
    page.kind === "seller" &&
    (!Number.isInteger(parsedYear) || parsedYear < 1980 || parsedYear > 2035)
      ? "Enter a valid year between 1980 and 2035."
      : "";
  const regionErr =
    page.kind === "seller" && !region.trim()
      ? "Enter your region (no street address)."
      : "";
  const consentErr = !consent ? "Confirm your permission before submitting." : "";

  const showErr = (key: string, msg: string) => (touched[key] || submitted) && Boolean(msg);
  const touch = (key: string) => setTouched((prev) => ({ ...prev, [key]: true }));

  const enrollmentErr = !enrollment.trim() ? "Enter your saved enrollment reference." : "";
  const codeErr = !code.trim() ? "Enter your private withdrawal code." : "";
  const showWithdrawErr = (key: string, msg: string) =>
    (withdrawTouched[key] || withdrawSubmitted) && Boolean(msg);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitted(true);
    setError("");
    if (
      busy ||
      nameErr ||
      emailErr ||
      makeErr ||
      modelErr ||
      budgetErr ||
      yearErr ||
      regionErr ||
      consentErr
    ) {
      return;
    }
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const p = new URLSearchParams(window.location.search);
    const budgetVal = page.kind !== "collection-interest" && budget.trim() ? parsedBudget : null;
    try {
      const receipt = await post("/requests/" + page.kind, {
        name: name.trim(),
        email: email.trim(),
        make: page.kind !== "collection-interest" ? make : "",
        model: model.trim(),
        region: region.trim(),
        notes,
        budget: budgetVal,
        year: page.kind === "seller" && year.trim() ? parsedYear : null,
        listingId: selected,
        consent: true,
        mrv_hp: f.get("mrv_hp"),
        utm_source: p.get("utm_source"),
        utm_medium: p.get("utm_medium"),
        utm_campaign: p.get("utm_campaign"),
      });
      setResult(receipt);
      trackLuxuryConversion(page.leadPath, {
        make: make || undefined,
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
    setWithdrawSubmitted(true);
    setWithdrawError("");
    if (busy || enrollmentErr || codeErr) return;
    setBusy(true);
    try {
      await post("/registry/withdraw", {
        id: enrollment.trim(),
        code: code.trim(),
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
                <p className="mt-3 text-sm font-semibold">Here is what happens next:</p>
                <ol className="mt-2 space-y-1.5 text-sm list-decimal list-inside">
                  <li>MatchRV reviews your brief and verifies eligibility.</li>
                  <li>Jonathan Kitchel replies personally within 1 business day.</li>
                  <li>Nothing is sent to a factory, seller or dealer without your permission.</li>
                </ol>
                <p className="mt-3 break-all">Reference: {result.id}</p>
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
              <form
                onSubmit={(e) => void submit(e)}
                noValidate
                className="grid gap-5"
                data-ph-no-capture
                autoComplete="off"
              >
                <h2 className="font-serif text-2xl">{page.cta}</h2>
                {selected && (
                  <p>
                    {items.find((c) => c.id === selected)?.year} {items.find((c) => c.id === selected)?.make}{" "}
                    {items.find((c) => c.id === selected)?.model}
                  </p>
                )}
                <div>
                  <label htmlFor="svc-name">Name</label>
                  <input
                    id="svc-name"
                    name="name"
                    autoComplete="name"
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onBlur={() => touch("name")}
                    aria-invalid={showErr("name", nameErr) ? "true" : undefined}
                    aria-describedby={showErr("name", nameErr) ? "svc-name-err" : undefined}
                    className={field}
                  />
                  {showErr("name", nameErr) && (
                    <p id="svc-name-err" role="alert" className="mt-1 text-xs text-rose-700">
                      {nameErr}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="svc-email">Email</label>
                  <input
                    id="svc-email"
                    name="email"
                    autoComplete="email"
                    type="email"
                    maxLength={200}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => touch("email")}
                    aria-invalid={showErr("email", emailErr) ? "true" : undefined}
                    aria-describedby={showErr("email", emailErr) ? "svc-email-err" : undefined}
                    className={field}
                  />
                  {showErr("email", emailErr) && (
                    <p id="svc-email-err" role="alert" className="mt-1 text-xs text-rose-700">
                      {emailErr}
                    </p>
                  )}
                </div>
                {page.kind !== "collection-interest" && (
                  <>
                    <div>
                      <label htmlFor="svc-make">Coach brand / conversion builder</label>
                      <select
                        id="svc-make"
                        name="make"
                        value={make}
                        onChange={(e) => setMake(e.target.value)}
                        onBlur={() => touch("make")}
                        aria-invalid={showErr("make", makeErr) ? "true" : undefined}
                        aria-describedby={showErr("make", makeErr) ? "svc-make-err" : undefined}
                        className={field}
                      >
                        <option value="">Select builder</option>
                        {BRAND.map((b) => (
                          <option key={b}>{b}</option>
                        ))}
                      </select>
                      {showErr("make", makeErr) && (
                        <p id="svc-make-err" role="alert" className="mt-1 text-xs text-rose-700">
                          {makeErr}
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="svc-model">Model or floorplan</label>
                      <input
                        id="svc-model"
                        name="model"
                        maxLength={100}
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        onBlur={() => touch("model")}
                        aria-invalid={showErr("model", modelErr) ? "true" : undefined}
                        aria-describedby={showErr("model", modelErr) ? "svc-model-err" : undefined}
                        className={field}
                      />
                      {showErr("model", modelErr) && (
                        <p id="svc-model-err" role="alert" className="mt-1 text-xs text-rose-700">
                          {modelErr}
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="svc-budget">
                        {page.kind === "seller" ? "Asking price (USD)" : "Maximum budget (USD)"}
                      </label>
                      <input
                        id="svc-budget"
                        name="budget"
                        type="number"
                        min={1}
                        max={10000000}
                        value={budget}
                        onChange={(e) => setBudget(e.target.value)}
                        onBlur={() => touch("budget")}
                        aria-invalid={showErr("budget", budgetErr) ? "true" : undefined}
                        aria-describedby={showErr("budget", budgetErr) ? "svc-budget-err" : undefined}
                        className={field}
                      />
                      {showErr("budget", budgetErr) && (
                        <p id="svc-budget-err" role="alert" className="mt-1 text-xs text-rose-700">
                          {budgetErr}
                        </p>
                      )}
                    </div>
                  </>
                )}
                {page.kind === "seller" && (
                  <>
                    <div>
                      <label htmlFor="svc-year">Model / conversion year</label>
                      <input
                        id="svc-year"
                        name="year"
                        type="number"
                        min={1980}
                        max={2035}
                        value={year}
                        onChange={(e) => setYear(e.target.value)}
                        onBlur={() => touch("year")}
                        aria-invalid={showErr("year", yearErr) ? "true" : undefined}
                        aria-describedby={showErr("year", yearErr) ? "svc-year-err" : undefined}
                        className={field}
                      />
                      {showErr("year", yearErr) && (
                        <p id="svc-year-err" role="alert" className="mt-1 text-xs text-rose-700">
                          {yearErr}
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="svc-region">Region (no street address)</label>
                      <input
                        id="svc-region"
                        name="region"
                        maxLength={60}
                        value={region}
                        onChange={(e) => setRegion(e.target.value)}
                        onBlur={() => touch("region")}
                        aria-invalid={showErr("region", regionErr) ? "true" : undefined}
                        aria-describedby={showErr("region", regionErr) ? "svc-region-err" : undefined}
                        className={field}
                      />
                      {showErr("region", regionErr) && (
                        <p id="svc-region-err" role="alert" className="mt-1 text-xs text-rose-700">
                          {regionErr}
                        </p>
                      )}
                    </div>
                  </>
                )}
                <div>
                  <label htmlFor="svc-notes">
                    {page.kind === "seller" ? "Condition and service history" : "Preferences and timing"}
                  </label>
                  <textarea
                    id="svc-notes"
                    name="notes"
                    maxLength={1000}
                    rows={4}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className={field}
                    placeholder="Do not include VIN, financial records, addresses or documents."
                  />
                </div>
                <div>
                  <label className="flex gap-3 items-start">
                    <input
                      name="consent"
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => {
                        setConsent(e.target.checked);
                        touch("consent");
                      }}
                      aria-invalid={showErr("consent", consentErr) ? "true" : undefined}
                      aria-describedby={showErr("consent", consentErr) ? "svc-consent-err" : undefined}
                      className="mt-1"
                    />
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
                  {showErr("consent", consentErr) && (
                    <p id="svc-consent-err" role="alert" className="mt-1 text-xs text-rose-700">
                      {consentErr}
                    </p>
                  )}
                </div>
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
              <form onSubmit={(e) => void withdraw(e)} noValidate className="grid gap-4 mt-4" data-ph-no-capture>
                <div>
                  <label htmlFor="wd-enrollment">Enrollment reference</label>
                  <input
                    id="wd-enrollment"
                    name="enrollment"
                    maxLength={80}
                    value={enrollment}
                    onChange={(e) => setEnrollment(e.target.value)}
                    onBlur={() => setWithdrawTouched((prev) => ({ ...prev, enrollment: true }))}
                    aria-invalid={showWithdrawErr("enrollment", enrollmentErr) ? "true" : undefined}
                    aria-describedby={showWithdrawErr("enrollment", enrollmentErr) ? "wd-enrollment-err" : undefined}
                    className={field}
                  />
                  {showWithdrawErr("enrollment", enrollmentErr) && (
                    <p id="wd-enrollment-err" role="alert" className="mt-1 text-xs text-rose-700">
                      {enrollmentErr}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="wd-code">Withdrawal code</label>
                  <input
                    id="wd-code"
                    type="password"
                    name="code"
                    maxLength={48}
                    autoComplete="off"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    onBlur={() => setWithdrawTouched((prev) => ({ ...prev, code: true }))}
                    aria-invalid={showWithdrawErr("code", codeErr) ? "true" : undefined}
                    aria-describedby={showWithdrawErr("code", codeErr) ? "wd-code-err" : undefined}
                    className={field}
                  />
                  {showWithdrawErr("code", codeErr) && (
                    <p id="wd-code-err" role="alert" className="mt-1 text-xs text-rose-700">
                      {codeErr}
                    </p>
                  )}
                </div>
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
