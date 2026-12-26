import { ArrowRight, BookOpen, CheckCircle2, ChevronDown } from "lucide-react";
import { SEO } from "@/components/seo";
import {
  LuxuryAdvisorContactStrip,
  LuxuryFooter,
  LuxuryHeader,
  luxuryServiceLink,
} from "@/components/luxury-chrome";
import "./luxury.css";

interface GuideSection {
  heading: string;
  body: string[];
  bullets?: string[];
}

interface GuideDef {
  path: string;
  shortTitle: string;
  title: string;
  description: string;
  eyebrow: string;
  readTime: string;
  inventoryHref: string;
  inventoryLabel: string;
  sections: GuideSection[];
  comparisonRows?: Array<{ topic: string; colA: string; colB: string; colC: string }>;
  comparisonHeaders?: [string, string, string, string];
  faqs: Array<{ question: string; answer: string }>;
}

const GUIDES: GuideDef[] = [
  {
    path: "/luxury-guides/prevost-conversion-comparison",
    shortTitle: "Prevost Conversion Comparison",
    title: "Prevost Conversion Comparison: H3-45 vs. X3-45 & Six Builders",
    description:
      "Compare Prevost H3-45 and X3-45 coach platforms, chassis vs. conversion build years, and Marathon, Liberty, Millennium, LOKI, Featherlite, and Emerald.",
    eyebrow: "Prevost Buyer Guide",
    readTime: "7 min read",
    inventoryHref: "/prevost",
    inventoryLabel: "Browse verified Prevost conversions",
    sections: [
      {
        heading: "Separate the shell from the coachbuilder",
        body: [
          "Prevost manufactures the stainless-steel coach shell, Volvo D13 powertrain, suspension, and driver cockpit — never the residential interior. A conversion builder finishes the slides, electrical architecture, plumbing, cabinetry, and automation.",
          "Always record both the Prevost chassis model year and the converter build year or build number. A chassis built in one calendar year can legitimately be converted and titled as the following model year.",
        ],
      },
      {
        heading: "H3-45 vs. X3-45 platform overview",
        body: [
          "Both platforms are 45-foot Prevost coaches with independent front suspension, tag axles, and commercial-grade braking and cooling. The biggest everyday differences are floor height, bay storage, and roofline profile.",
        ],
        bullets: [
          "H3-45: Taller coach profile with larger under-floor pass-through baggage bays and panoramic upper sightlines — favored for extended touring and large lithium/storage layouts.",
          "X3-45: Lower overall height and lower center of gravity with stainless-steel exterior siding — helpful for certain coach garages, bridges, and classic bus aesthetics.",
        ],
      },
      {
        heading: "Six Prevost builders shoppers evaluate most",
        body: [
          "Each builder has a distinct interior aesthetic, house electrical philosophy, and service footprint. Evaluate the individual build sheet rather than relying solely on the badge.",
        ],
        bullets: [
          "Marathon Coach: High production volume, well-documented build numbers, broad service network across Oregon, Texas, and Florida.",
          "Liberty Coach: Long-running Elegant Lady lineage with proprietary lithium/electrical engineering and direct factory support.",
          "Millennium Luxury Coaches: Known for modern custom cabinetry, multi-slide layouts, and heavy integration of Crestron/Savant-class automation.",
          "LOKI Coach: Contemporary H3-45 VIP conversions emphasizing heavy lithium/solar energy autonomy and clean minimalist interiors.",
          "Featherlite Coaches: Custom H3-45 and historical Vogue motorcoaches (distinct from Featherlite trailers and stackers).",
          "Emerald Luxury Coaches: Boutique high-craftsmanship H3-45 builds with curated residential finishes.",
        ],
      },
    ],
    faqs: [
      {
        question: "Is a Prevost conversion the same as a Class A diesel motorhome?",
        answer:
          "Legally and for insurance/financing it is often grouped with luxury motorcoaches, but structurally a Prevost starts as a commercial-grade bus shell engineered for high-mileage longevity rather than an RV-specific chassis.",
      },
      {
        question: "Why do many Prevost listings omit an asking price?",
        answer:
          "Several converters and specialist dealers prefer private pricing conversations. MatchRV shows verified price ranges from currently priced coaches of the same builder where available, or offers a direct price request with a 1-business-day reply.",
      },
    ],
  },
  {
    path: "/luxury-guides/marathon-vs-liberty-vs-millennium",
    shortTitle: "Marathon vs. Liberty vs. Millennium",
    title: "Marathon vs. Liberty vs. Millennium: Comparing Top Prevost Builders",
    description:
      "An objective comparison of Marathon Coach, Liberty Coach, and Millennium Luxury Coaches across architecture, electrical systems, slide layouts, and ownership.",
    eyebrow: "Builder Comparison",
    readTime: "6 min read",
    inventoryHref: "/prevost",
    inventoryLabel: "Shop verified Prevost inventory",
    sections: [
      {
        heading: "Three philosophies on the same Prevost foundation",
        body: [
          "Marathon, Liberty, and Millennium frequently build on identical Prevost H3-45 shells, yet feel very different to live in and service. Match your buying decision to how you use the coach — full-time travel, boondocking, entertaining, or easy regional service.",
        ],
      },
      {
        heading: "What matters most on a side-by-side tour",
        body: [
          "Walk through every builder with the same checklist rather than comparing brochures:",
        ],
        bullets: [
          "Open every slide and test bath/kitchen access with slides retracted for highway stops.",
          "Confirm inverter wattage, lithium bank chemistry, generator hours, and shore-power management.",
          "Ask who supports the coach control software if a touchscreen, relay board, or node fails five years from now.",
          "Inspect chassis maintenance records separately from converter house maintenance records.",
        ],
      },
    ],
    comparisonHeaders: ["Dimension", "Marathon Coach", "Liberty Coach", "Millennium"],
    comparisonRows: [
      {
        topic: "Heritage & identity",
        colA: "Large historical build registry; numbered builds",
        colB: "Iconic Elegant Lady lineage; long family tenure",
        colC: "Modern bespoke designs; contemporary finishes",
      },
      {
        topic: "Electrical & automation",
        colA: "TechLink monitoring, strong service documentation",
        colB: "Proprietary Lithium Ion engineering & Volta/Volta-style options by era",
        colC: "Heavy home-automation & custom lighting integration",
      },
      {
        topic: "Service considerations",
        colA: "Multiple regional service centers",
        colB: "Factory hubs & strong owner community knowledge",
        colC: "Sanford, FL hub; verify local third-party tech familiarity",
      },
      {
        topic: "Best fit question",
        colA: "Do I prioritize build documentation & parts availability?",
        colB: "Do I want proven electrical autonomy & classic engineering?",
        colC: "Do I want bold residential design & custom layouts?",
      },
    ],
    faqs: [
      {
        question: "Which holds value best between Marathon, Liberty, and Millennium?",
        answer:
          "Resale value depends heavily on maintenance history, slide configuration, floorplan desirability, stored-indoors provenance, and updated batteries/tires rather than brand badge alone.",
      },
      {
        question: "Should I buy an older Marathon or Liberty over a newer mainstream Class A?",
        answer:
          "A well-maintained older Prevost offers commercial shell durability and lower depreciation curve, while a newer production diesel pusher may carry active warranties and simpler regional RV service access. Match the tradeoff to your touring style.",
      },
    ],
  },
  {
    path: "/luxury-guides/luxury-motorcoach-ownership-costs",
    shortTitle: "Ownership Costs Guide",
    title: "Luxury Motorcoach Ownership Costs: What to Budget Honestly",
    description:
      "Plan realistically for insurance, storage, Prevost/Spartan chassis maintenance, tire age-out, hydronic heating, fuel, and depreciation before buying.",
    eyebrow: "Financial Planning",
    readTime: "6 min read",
    inventoryHref: "/?price_disclosed=1&sort=priced_first#luxury-explorer",
    inventoryLabel: "Browse price-disclosed coaches",
    sections: [
      {
        heading: "Fixed annual costs even when parked",
        body: [
          "The purchase price is only part of luxury motorcoach ownership. Setting realistic annual reserves prevents surprise invoices and keeps resale documentation spotless.",
        ],
        bullets: [
          "Climate-controlled indoor storage protects paint, seals, leather, and batteries — typically the single best preservation investment.",
          "Agreed-value specialty motorcoach insurance varies by coach value, driver history, state of domicile, and hurricane/hail storage zone.",
          "Registration, personal property tax, and compliance vary dramatically by state; confirm rules with a qualified CPA or attorney.",
        ],
      },
      {
        heading: "Maintenance items buyers underestimate",
        body: [
          "Diesel pushers and Prevost shells age by calendar time as well as mileage. Budget on a multi-year cycle rather than only looking at the next oil change.",
        ],
        bullets: [
          "Tires age out roughly every 5–7 years regardless of tread depth; an 8-tire coach set is a major recurring cycle item.",
          "Chassis batteries, AGM/lithium house banks, generator service, and hydraulic fluid flushes keep roadability predictable.",
          "Hydronic heating (Aqua-Hot / Oasis), awnings, roof/window caulking, and air-leveling valves require preventive annual checks.",
        ],
      },
      {
        heading: "Depreciation and buying strategy",
        body: [
          "The steepest dollar depreciation typically occurs during the first several model years of a new coach. Buying a well-documented pre-owned coach with recent tires, fresh batteries, and indoor storage records often reduces total cost of ownership significantly — especially when financed or paid in cash with an exit horizon in mind.",
        ],
      },
    ],
    faqs: [
      {
        question: "How much should I reserve annually for maintenance?",
        answer:
          "Actual spending depends on coach age, miles driven, whether tires or batteries fall due that year, and DIY vs. specialist shop labor. Treat any online single-dollar figure skeptically; build a coach-specific schedule around the next 5 years of tire, battery, chassis, and roof dates.",
      },
      {
        question: "Does buying a newer coach eliminate ownership costs?",
        answer:
          "No. Newer coaches can lower unexpected component repairs under warranty, but generally carry higher insurance, registration, and first-owner depreciation costs.",
      },
    ],
  },
  {
    path: "/luxury-guides/how-to-buy-pre-owned-luxury-coach",
    shortTitle: "Pre-Owned Buying Checklist",
    title: "How to Buy a Pre-Owned Luxury Motorcoach Without Costly Surprises",
    description:
      "A practical inspection and verification checklist covering service logs, chassis vs. house inspections, lithium systems, axle weights, and clean title transfer.",
    eyebrow: "Inspection Checklist",
    readTime: "7 min read",
    inventoryHref: "/?condition=used#luxury-explorer",
    inventoryLabel: "Browse verified pre-owned coaches",
    sections: [
      {
        heading: "1. Verify identity, title, and service history first",
        body: [
          "Before booking flights or hiring an inspector, verify the VIN, converter build number, lien status, current asking price, and whether the coach is actually available for purchase.",
        ],
        bullets: [
          "Request chronological chassis and house maintenance invoices, not just a verbal 'always serviced.'",
          "Check tire DOT date codes (week and year stamped on every sidewall) on steer, drive, and tag axles.",
          "Confirm whether the coach has been stored indoors and ask for any prior insurance or collision repairs.",
        ],
      },
      {
        heading: "2. Hire independent chassis and RV/coach inspectors",
        body: [
          "On a flagship Class A diesel or Prevost conversion, the engine/transmission/air system and the residential house are two distinct complex machines. Never waive independent inspection.",
        ],
        bullets: [
          "Engine oil, transmission fluid, and coolant lab samples can uncover hidden internal wear before you close.",
          "Roof seals, windshield gaskets, slide-room seals, and bay doors should be moisture-checked thoroughly.",
          "Run every house system under load: generator, all roof A/C units, hydronic burner, induction cooktop, inverters, and leveling.",
        ],
      },
      {
        heading: "3. Check real-world weights and travel ergonomics",
        body: [
          "Before finalizing, ask for actual four-corner/axle scale weights if available and confirm GVWR, GAWR, and hitch ratings for any towed vehicle.",
        ],
      },
    ],
    faqs: [
      {
        question: "Should I inspect a coach before sending a deposit?",
        answer:
          "Any deposit should be governed by a written purchase agreement with a clear, refundable inspection-and-test-drive contingency. Never wire funds without verifying escrow/title procedures independently.",
      },
      {
        question: "Can MatchRV verify a listing before I inquire?",
        answer:
          "Yes. Start a coach search or use Request price on undisclosed units — Jonathan Kitchel responds within 1 business day and never sends your contact info to dealers automatically.",
      },
    ],
  },
];

export function LuxuryGuides({ ssrPath }: { ssrPath?: string; params?: unknown } = {}) {
  const path =
    ssrPath ??
    (typeof window === "undefined"
      ? "/luxury-guides"
      : window.location.pathname.replace(/\/+$/, ""));
  const activeGuide = GUIDES.find((g) => g.path === path);

  if (!activeGuide) {
    return (
      <div className="luxury-experience min-h-screen bg-[#0D0D0C] text-[#F8F5ED]">
        <SEO
          title="Luxury Motorcoach Buyer Guides | MatchRV Luxury"
          description="Independent buyer guides covering Prevost conversion builders, Marathon vs. Liberty vs. Millennium, ownership costs, and inspecting pre-owned luxury coaches."
          canonical="https://luxury.matchrv.com/luxury-guides"
          breadcrumbs={[
            { name: "MatchRV Luxury", href: "/" },
            { name: "Buyer Guides", href: "/luxury-guides" },
          ]}
        />
        <LuxuryHeader basePath="/" />
        <main className="max-w-6xl mx-auto px-5 lg:px-10 py-14 sm:py-20 space-y-12">
          <div className="max-w-3xl">
            <p className="text-xs uppercase tracking-[.22em] text-[#D9BD86] font-semibold mb-3">
              Independent Research
            </p>
            <h1 className="font-serif text-4xl sm:text-6xl tracking-tight">
              Luxury Motorcoach Buyer Guides
            </h1>
            <p className="mt-4 text-lg text-[#CFC9BC] leading-relaxed">
              Practical, brand-independent guidance for buyers evaluating flagship Class A diesel pushers and completed Prevost conversions.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {GUIDES.map((guide) => (
              <article
                key={guide.path}
                className="rounded-lg border border-[#2C2822] bg-[#141413] p-7 flex flex-col hover:border-[#D9BD86]/60 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-[#D9BD86] font-semibold uppercase tracking-[.18em]">
                  <span className="inline-flex items-center gap-1.5">
                    <BookOpen size={14} aria-hidden="true" /> {guide.eyebrow}
                  </span>
                  <span className="text-[#9C9587] font-normal">{guide.readTime}</span>
                </div>
                <h2 className="font-serif text-2xl sm:text-3xl mt-3 leading-snug">
                  <a href={luxuryServiceLink(guide.path)} className="hover:text-[#D9BD86] transition-colors">
                    {guide.title}
                  </a>
                </h2>
                <p className="mt-3 text-sm text-[#BDB6A8] leading-relaxed flex-1">
                  {guide.description}
                </p>
                <a
                  href={luxuryServiceLink(guide.path)}
                  className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[#D9BD86] hover:text-[#E8D1A5]"
                >
                  Read guide <ArrowRight size={16} />
                </a>
              </article>
            ))}
          </div>

          <LuxuryAdvisorContactStrip surface="luxury_guides_index" compact />
        </main>
        <LuxuryFooter basePath="/" />
      </div>
    );
  }

  const articleSchema = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: activeGuide.title,
    description: activeGuide.description,
    mainEntityOfPage: `https://luxury.matchrv.com${activeGuide.path}`,
    author: { "@type": "Person", name: "Jonathan Kitchel" },
    publisher: { "@type": "Organization", name: "MatchRV Luxury", url: "https://luxury.matchrv.com/" },
  };

  return (
    <div className="luxury-experience min-h-screen bg-[#0D0D0C] text-[#F8F5ED]">
      <SEO
        type="article"
        title={`${activeGuide.shortTitle} | MatchRV Luxury`}
        description={activeGuide.description}
        canonical={`https://luxury.matchrv.com${activeGuide.path}`}
        breadcrumbs={[
          { name: "MatchRV Luxury", href: "/" },
          { name: "Buyer Guides", href: "/luxury-guides" },
          { name: activeGuide.shortTitle, href: activeGuide.path },
        ]}
        faqs={activeGuide.faqs}
        jsonLd={articleSchema}
      />
      <LuxuryHeader basePath="/" />
      <main className="max-w-4xl mx-auto px-5 lg:px-8 py-12 sm:py-16 space-y-10">
        <div>
          <a
            href={luxuryServiceLink("/luxury-guides")}
            className="text-xs uppercase tracking-[.18em] text-[#D9BD86] hover:underline"
          >
            ← All Luxury Buyer Guides
          </a>
          <p className="mt-5 text-xs uppercase tracking-[.22em] text-[#9C9587] font-semibold">
            {activeGuide.eyebrow} · {activeGuide.readTime}
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl tracking-tight leading-[1.1] mt-2">
            {activeGuide.title}
          </h1>
          <p className="mt-4 text-lg text-[#CFC9BC] leading-relaxed">{activeGuide.description}</p>
        </div>

        <article className="space-y-9">
          {activeGuide.sections.map((section) => (
            <section key={section.heading} className="border-t border-white/10 pt-7 space-y-4">
              <h2 className="font-serif text-2xl sm:text-3xl text-[#F8F5ED]">{section.heading}</h2>
              {section.body.map((p) => (
                <p key={p} className="text-[#CFC9BC] leading-relaxed">
                  {p}
                </p>
              ))}
              {section.bullets && (
                <ul className="space-y-2.5 pt-1">
                  {section.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2.5 text-sm sm:text-base text-[#E6E1D6]">
                      <CheckCircle2 size={17} className="text-[#D9BD86] shrink-0 mt-1" aria-hidden="true" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          {activeGuide.comparisonRows && activeGuide.comparisonHeaders && (
            <section className="border-t border-white/10 pt-7">
              <h2 className="font-serif text-2xl sm:text-3xl mb-4">Side-by-side summary</h2>
              <div className="overflow-x-auto rounded-lg border border-[#2C2822]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#141413] text-[#D9BD86]">
                    <tr>
                      {activeGuide.comparisonHeaders.map((h) => (
                        <th key={h} className="px-4 py-3 font-semibold border-b border-white/10">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10 bg-[#0D0D0C]">
                    {activeGuide.comparisonRows.map((row) => (
                      <tr key={row.topic}>
                        <th className="px-4 py-3 font-semibold text-[#F8F5ED] align-top">{row.topic}</th>
                        <td className="px-4 py-3 text-[#CFC9BC] align-top">{row.colA}</td>
                        <td className="px-4 py-3 text-[#CFC9BC] align-top">{row.colB}</td>
                        <td className="px-4 py-3 text-[#CFC9BC] align-top">{row.colC}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </article>

        <section className="rounded-lg border border-[#D9BD86]/35 bg-[#141413] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div>
            <h2 className="font-serif text-2xl text-[#F8F5ED]">Ready to compare live verified coaches?</h2>
            <p className="text-sm text-[#BDB6A8] mt-1">
              Every listing is Class A diesel or completed conversion with usable exterior photography.
            </p>
          </div>
          <a
            href={luxuryServiceLink(activeGuide.inventoryHref)}
            className="shrink-0 inline-flex items-center gap-2 rounded-md bg-[#D9BD86] text-[#0D0D0C] hover:bg-[#E8D1A5] px-5 py-3 text-sm font-semibold"
          >
            {activeGuide.inventoryLabel} <ArrowRight size={16} />
          </a>
        </section>

        <section className="space-y-2">
          <h2 className="font-serif text-3xl mb-4">Frequently asked questions</h2>
          {activeGuide.faqs.map((faq) => (
            <details key={faq.question} className="border-b border-white/15 py-4 group">
              <summary className="list-none cursor-pointer flex justify-between gap-4 items-center font-semibold text-[#F8F5ED]">
                {faq.question}
                <ChevronDown size={18} className="shrink-0 group-open:rotate-180 text-[#D9BD86]" />
              </summary>
              <p className="mt-2.5 text-sm leading-relaxed text-[#BDB6A8]">{faq.answer}</p>
            </details>
          ))}
        </section>

        <LuxuryAdvisorContactStrip surface={`guide_${activeGuide.path.split("/").pop()}`} compact />
      </main>
      <LuxuryFooter basePath="/" />
    </div>
  );
}
