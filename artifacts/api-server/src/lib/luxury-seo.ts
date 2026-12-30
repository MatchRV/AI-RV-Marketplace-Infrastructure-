import { publicListingId, type CanonicalUnit } from "@workspace/agent-core";
import { escapeHtml, safeJsonLd } from "./listing-seo";
import { evaluateLuxuryEligibility, luxuryEntryMatchesMake, type LuxuryEvaluatedEntry } from "./luxury-eligibility";
import { getLuxuryCatalogPool, publishedPrice } from "../services/swipe-deck";

export const LUXURY_TITLE = "Luxury motorcoaches for sale & personal search | MatchRV";
export const LUXURY_DESCRIPTION =
  "Shop verified Class A diesel pushers and completed luxury bus conversions: Tiffin, Newmar, Foretravel, Entegra Coach, American Coach, Newell Coach, and Prevost conversions including Marathon, Liberty, Millennium, Featherlite, Emerald and LOKI Coach.";
export const LUXURY_CANONICAL = "https://luxury.matchrv.com/";
const IMAGE = "https://matchrv.com/home-assets/hero-night.webp";
const MALFORMED_TITLE_RX = /\b(primary\s+menu|request\s+more\s+information)\b/i;

export interface LuxuryFaq {
  question: string;
  answer: string;
}

interface LuxuryGuideSection {
  heading: string;
  body: string[];
  bullets?: string[];
}

interface LuxuryGuideDetail {
  path: string;
  shortTitle: string;
  headline: string;
  eyebrow: string;
  readTime: string;
  description: string;
  inventoryHref: string;
  inventoryLabel: string;
  sections: LuxuryGuideSection[];
  comparisonHeaders?: [string, string, string, string];
  comparisonRows?: Array<{ topic: string; colA: string; colB: string; colC: string }>;
  faqs: LuxuryFaq[];
}

interface LuxuryCollectionDetail {
  path: string;
  label: string;
  eyebrow: string;
  headline: string;
  description: string;
  make?: string;
  chassis?: string;
  catalogHref: string;
  guideHref: string;
  guideLabel: string;
  overview: string[];
  highlights: string[];
  faqs: LuxuryFaq[];
}

interface LuxuryServiceDetail {
  path: string;
  title: string;
  description: string;
  intro: string;
  steps: Array<{ heading: string; body: string }>;
  standards: string[];
  faqs: LuxuryFaq[];
}

const HOME_FAQS: LuxuryFaq[] = [
  {
    question: "Which motorcoaches qualify for MatchRV Luxury?",
    answer:
      "Only verified Class A diesel pushers and completed luxury bus conversions (including Prevost H3-45 and X3-45 conversions) with usable exterior photography. Class B camper vans, Class C and Super C motorhomes, gas Class A models, towables, bare bus shells, commercial passenger buses, and photoless listings are strictly excluded.",
  },
  {
    question: "Is MatchRV Luxury affiliated with any manufacturer or Prevost converter?",
    answer:
      "No. MatchRV Luxury is an independent motorcoach marketplace and personal search concierge founded by Jonathan Kitchel. Nothing is sent to a dealer, converter, or private owner without your explicit permission.",
  },
  {
    question: "How do price-on-request Prevost and bespoke builds work?",
    answer:
      "Several Prevost converters and specialist dealers publish pricing privately. Where priced builds from the same builder are live, MatchRV shows that verified market range and lets you request verified pricing with a personal 1-business-day response from Jonathan Kitchel.",
  },
];

const LUXURY_GUIDES_DATA: Record<string, LuxuryGuideDetail> = {
  "/luxury-guides/prevost-conversion-comparison": {
    path: "/luxury-guides/prevost-conversion-comparison",
    shortTitle: "Prevost Conversion Comparison",
    headline: "Prevost Conversion Comparison: H3-45 vs. X3-45 & Six Builders",
    eyebrow: "Prevost Buyer Guide",
    readTime: "7 min read",
    description:
      "Compare Prevost H3-45 and X3-45 platforms, chassis vs. conversion years, and six leading luxury coachbuilders: Marathon, Liberty, Millennium, LOKI, Featherlite, and Emerald.",
    inventoryHref: "/prevost",
    inventoryLabel: "Browse verified Prevost conversions",
    sections: [
      {
        heading: "Separate the shell from the coachbuilder",
        body: [
          "Prevost manufactures the stainless-steel coach shell, Volvo D13 powertrain, independent front suspension, tag axle, and driver cockpit, never the residential interior. An independent conversion builder engineers and finishes the slide rooms, lithium electrical architecture, plumbing, cabinetry, and house automation.",
          "Always verify and record both the Prevost chassis model year and the converter build year or numbered build plate. A Prevost shell delivered in one calendar year is routinely completed and titled as the following conversion model year.",
        ],
      },
      {
        heading: "H3-45 vs. X3-45 platform overview",
        body: [
          "Both the H3-45 and X3-45 are 45-foot commercial-grade Prevost motorcoach platforms with tag axles, heavy-duty air braking, and long-haul cooling systems. The primary everyday differences are deck height, under-floor bay volume, and exterior profile.",
        ],
        bullets: [
          "Prevost H3-45: High-deck touring profile with massive pass-through under-floor storage bays and elevated panoramic windshield sightlines, favored by modern multi-slide conversions and large lithium/solar installations.",
          "Prevost X3-45: Lower overall roof height and lower center of gravity with classic fluted stainless-steel lower panels, prized for bridge and coach-garage clearance and highway stability.",
        ],
      },
      {
        heading: "Six Prevost builders shoppers evaluate most",
        body: [
          "Each luxury converter brings a distinct engineering philosophy, interior aesthetic, and regional service footprint. Inspect the individual build sheet and service log rather than buying on nameplate alone.",
        ],
        bullets: [
          "Marathon Coach (/marathon): Largest historical registry of numbered Prevost builds with dedicated sales and service facilities in Coburg (Oregon), Grand Prairie (Texas), and San Antonio (Florida).",
          "Liberty Coach (/liberty): Iconic Elegant Lady lineage known for proprietary lithium house electrical engineering, classic craftsmanship, and factory hubs in Northbrook (Illinois) and Stuart (Florida).",
          "Millennium Luxury Coaches (/millennium): Sanford, Florida builder recognized for bespoke contemporary cabinetry, multi-slide layouts, and Crestron or Savant-grade whole-coach automation.",
          "LOKI Coach (/loki): Contemporary H3-45 VIP series engineered around high-capacity lithium/solar off-grid autonomy, hydronic climate systems, and clean Scandinavian-inspired interiors.",
          "Featherlite Coaches (/featherlite): Custom H3-45 and X3-45 luxury motorcoach conversions and Vogue heritage coaches (strictly distinct from Featherlite trailers and car stackers).",
          "Emerald Luxury Coaches (/emerald): Boutique Stephenville, Texas builder crafting custom Prevost H3-45 motorcoaches with residential stone, hardwood, and modern lithium systems.",
        ],
      },
    ],
    faqs: [
      {
        question: "Is a Prevost conversion the same as a Class A diesel motorhome?",
        answer:
          "For titling, insurance, and specialty financing it is grouped with flagship motorcoaches, while structurally a Prevost starts as a commercial million-mile bus shell rather than a production RV rail chassis.",
      },
      {
        question: "Why do many Prevost listings omit an asking price?",
        answer:
          "Several converters and specialist brokerages handle pricing privately. MatchRV displays verified price ranges from currently priced coaches of the same builder where available, or offers a direct price verification request with a 1-business-day reply.",
      },
    ],
  },
  "/luxury-guides/marathon-vs-liberty-vs-millennium": {
    path: "/luxury-guides/marathon-vs-liberty-vs-millennium",
    shortTitle: "Marathon vs. Liberty vs. Millennium",
    headline: "Marathon vs. Liberty vs. Millennium: Comparing Top Prevost Builders",
    eyebrow: "Builder Comparison",
    readTime: "6 min read",
    description:
      "An objective comparison of electrical systems, automation, slide configurations, service footprints, and buying considerations across Marathon, Liberty, and Millennium conversions.",
    inventoryHref: "/prevost",
    inventoryLabel: "Shop verified Prevost inventory",
    sections: [
      {
        heading: "Three philosophies on the same Prevost foundation",
        body: [
          "Marathon Coach, Liberty Coach, and Millennium Luxury Coaches frequently build on identical Prevost H3-45 shells, yet live and service differently. Match the converter to how you travel: cross-country touring near factory service hubs, extended dry camping on lithium power, or bespoke residential automation.",
        ],
      },
      {
        heading: "What matters most on a side-by-side tour",
        body: [
          "Evaluate every Prevost conversion with the same physical inspection checklist rather than relying on brochure specs:",
        ],
        bullets: [
          "Retract every slide room and verify mid-coach bath, refrigerator, and bed access for en-route highway stops.",
          "Document inverter output, lithium battery chemistry and install year, generator hours, and automatic shore-power transfer behavior.",
          "Ask who supports the multiplex touchscreens, PLC controllers, or iPad automation nodes five to ten years after build completion.",
          "Audit Volvo D13 chassis and Allison transmission records separately from converter house service invoices.",
        ],
      },
    ],
    comparisonHeaders: ["Dimension", "Marathon Coach", "Liberty Coach", "Millennium Luxury Coaches"],
    comparisonRows: [
      {
        topic: "Heritage & identity",
        colA: "Largest numbered Prevost build registry across non-slide to quad-slide eras",
        colB: "Long-tenured family builder; signature Elegant Lady editions",
        colC: "Bespoke modern luxury; bold custom layouts and residential finishes",
      },
      {
        topic: "Electrical & automation",
        colA: "TechLink electrical monitoring and deep schematic documentation",
        colB: "Proprietary lithium-ion house systems and Volta-class energy packages",
        colC: "Deep Crestron/Savant home automation, Lutron lighting, and theater integration",
      },
      {
        topic: "Service considerations",
        colA: "Factory service centers in Oregon, Texas, and Florida",
        colB: "Factory hubs in Illinois and Florida plus dedicated owner technical support",
        colC: "Sanford, Florida factory campus; confirm regional specialty technician familiarity",
      },
      {
        topic: "Best fit question",
        colA: "Do I prioritize build documentation, resale liquidity, and coast-to-coast factory bays?",
        colB: "Do I value proven lithium autonomy and classic conservative engineering?",
        colC: "Do I want contemporary yacht-grade interiors and full-coach smart automation?",
      },
    ],
    faqs: [
      {
        question: "Which holds value best between Marathon, Liberty, and Millennium?",
        answer:
          "Resale retention tracks indoor storage provenance, documented chassis and house maintenance, slide count, updated lithium/tire dates, and floorplan livability far more than builder badge alone.",
      },
      {
        question: "Should I buy an older Marathon or Liberty over a newer production Class A diesel?",
        answer:
          "A well-maintained pre-owned Prevost offers commercial stainless-shell longevity and a flatter depreciation curve, whereas a newer production flagship (Newmar King Aire, Tiffin Zephyr, Entegra Cornerstone) offers modern driver-assist electronics and broader regional dealer service.",
      },
    ],
  },
  "/luxury-guides/luxury-motorcoach-ownership-costs": {
    path: "/luxury-guides/luxury-motorcoach-ownership-costs",
    shortTitle: "Ownership Costs Guide",
    headline: "Luxury Motorcoach Ownership Costs: What to Budget Honestly",
    eyebrow: "Financial Planning",
    readTime: "6 min read",
    description:
      "Plan realistically for insurance, climate-controlled storage, chassis and generator service, tire age-out, hydronic heating, and depreciation on a Class A diesel or Prevost coach.",
    inventoryHref: "/?price_disclosed=1&sort=priced_first#luxury-explorer",
    inventoryLabel: "Browse price-disclosed coaches",
    sections: [
      {
        heading: "Fixed annual costs even when parked",
        body: [
          "Acquisition price is only the entry ticket to flagship Class A diesel or Prevost ownership. Planning realistic annual operating reserves protects both travel reliability and eventual resale value.",
        ],
        bullets: [
          "Climate-controlled indoor coach storage preserves clearcoat paint, roof and slide seals, leather, and lithium banks, making it the single highest-return preservation expense.",
          "Agreed-value specialty motorcoach insurance depends on hull value, garage ZIP code, wind/hail exposure, and operator driving record.",
          "Annual registration, personal property tax, and entity structuring vary widely by state; review domicile rules with a qualified tax advisor.",
        ],
      },
      {
        heading: "Time-based maintenance items buyers underestimate",
        body: [
          "Heavy diesel chassis and house systems age by calendar time as well as highway miles. Build a rolling five-year schedule before closing on any coach.",
        ],
        bullets: [
          "Tires age out every 5 to 7 years by DOT sidewall date code regardless of remaining tread; an 8-tire Michelin 315 or 365 set is a major scheduled replacement.",
          "Chassis AGM start batteries, house AGM/lithium banks, generator coolant/belts, air dryer cartridges, and hydraulic fluid flushes keep road performance predictable.",
          "Hydronic heating burners (Aqua-Hot or Oasis), roof and Girard awning fabric/sensors, slide-out seals, and air-leveling valves need annual preventive service.",
        ],
      },
      {
        heading: "Depreciation and smart acquisition timing",
        body: [
          "The steepest dollar depreciation typically lands in the first three to five model years of a new coach. Acquiring a pedigree pre-owned diesel pusher or Prevost with recent tires, documented indoor storage, and fresh battery/Aqua-Hot service often delivers substantially lower total cost of ownership.",
        ],
      },
    ],
    faqs: [
      {
        question: "How much should I reserve annually for luxury coach maintenance?",
        answer:
          "Annual spend varies sharply based on whether tires, batteries, or major chassis intervals fall due in that calendar year and whether work is performed at a factory service center. Build a VIN-specific 5-year maintenance calendar during pre-purchase inspection rather than relying on flat rule-of-thumb averages.",
      },
      {
        question: "Does buying a brand-new motorcoach eliminate maintenance costs?",
        answer:
          "No. Factory warranties reduce unexpected component bills early on, while first-year shake-down adjustments, higher hull insurance, registration taxes, and initial depreciation remain higher than on a sorted pre-owned coach.",
      },
    ],
  },
  "/luxury-guides/how-to-buy-pre-owned-luxury-coach": {
    path: "/luxury-guides/how-to-buy-pre-owned-luxury-coach",
    shortTitle: "Pre-Owned Buying Checklist",
    headline: "How to Buy a Pre-Owned Luxury Motorcoach Without Costly Surprises",
    eyebrow: "Inspection Checklist",
    readTime: "7 min read",
    description:
      "Step-by-step buying checklist covering service records, independent chassis and coach inspections, lithium/solar diagnostics, axle weights, and private-party title verification.",
    inventoryHref: "/?condition=used#luxury-explorer",
    inventoryLabel: "Browse verified pre-owned coaches",
    sections: [
      {
        heading: "1. Verify identity, title, and chronological service logs first",
        body: [
          "Before booking flights or wiring earnest money, confirm the 17-character chassis VIN, converter build number (on Prevost conversions), lien payoff path, and live availability.",
        ],
        bullets: [
          "Request chronological chassis and house maintenance invoices rather than verbal assurances.",
          "Read DOT manufacture date codes on steer, drive, and tag tires and install dates on chassis and house battery banks.",
          "Confirm indoor vs. outdoor storage history and ask explicitly about paint, delam, windshield, or insurance claim repairs.",
        ],
      },
      {
        heading: "2. Commission independent chassis and house inspections",
        body: [
          "A luxury motorcoach combines a commercial diesel air-brake chassis with a custom off-grid residence. Never waive independent pre-purchase inspection, even on late-model coaches.",
        ],
        bullets: [
          "Pull engine oil, transmission fluid, and generator fluid lab samples to spot internal wear or coolant intrusion before closing.",
          "Moisture-map the roof penetrations, panoramic windshield gaskets, slide-out toppers/seals, wet bay, and tiled shower pan.",
          "Load-test every house system simultaneously: diesel generator under full HVAC load, hydronic heating on diesel and electric elements, inverters, lithium BMS state-of-health, induction stove, and air/hydraulic leveling.",
        ],
      },
      {
        heading: "3. Confirm real four-corner scale weights and tow ratings",
        body: [
          "Review actual loaded axle scale tickets against GVWR, front/drive/tag GAWR, GCWR, and hitch receiver ratings for your towed vehicle before taking delivery.",
        ],
      },
    ],
    faqs: [
      {
        question: "Should I place a deposit before my inspector sees the coach?",
        answer:
          "Only under a written purchase agreement containing an explicit, refundable inspection and road-test contingency with verified dealership or escrow wiring instructions.",
      },
      {
        question: "Can MatchRV verify availability and specs before I contact a seller?",
        answer:
          "Yes. Submit a coach search brief or price request on MatchRV Luxury; Jonathan Kitchel verifies status personally within 1 business day and never forwards your contact details without permission.",
      },
    ],
  },
};

const LUXURY_COLLECTIONS: Record<string, LuxuryCollectionDetail> = {
  "/prevost": {
    path: "/prevost",
    label: "Prevost Conversions",
    eyebrow: "Completed Prevost H3-45 & X3-45 Conversions",
    headline: "Prevost Conversion Motorcoaches for Sale",
    description:
      "Shop verified completed Prevost H3-45 and X3-45 motorcoach conversions from Marathon, Liberty, Millennium, LOKI, Featherlite, and Emerald. Bare shells and passenger buses are excluded.",
    chassis: "Prevost",
    catalogHref: "/?chassis=Prevost#luxury-explorer",
    guideHref: "/luxury-guides/prevost-conversion-comparison",
    guideLabel: "Read the Prevost Conversion Comparison Guide",
    overview: [
      "Prevost supplies the stainless-steel H3-45 and X3-45 coach shell and Volvo D13 drivetrain, while specialist conversion builders engineer the slide rooms, lithium power systems, hydronic climate control, and custom interiors.",
      "MatchRV Luxury indexes only completed luxury motorcoach conversions with verified exterior photography, re-syncing converter feeds every 6 hours and excluding bare shells, seated commuter buses, entertainer shells, and sold portfolio galleries.",
    ],
    highlights: [
      "Leading Prevost converters covered: Marathon Coach (/marathon), Liberty Coach (/liberty), Millennium Luxury Coaches (/millennium), LOKI Coach (/loki), Featherlite Coaches (/featherlite), and Emerald Luxury Coaches (/emerald).",
      "Clear separation of Prevost chassis year, converter build year/build number, slide count, and disclosed asking price vs. private price-on-request.",
    ],
    faqs: [
      {
        question: "Are bare Prevost shells or commercial buses included?",
        answer:
          "No. MatchRV Luxury admits only completed residential luxury motorcoach conversions with verified exterior photography.",
      },
      {
        question: "Why do some Prevost coaches show a price range instead of a single asking price?",
        answer:
          "Builders such as LOKI, Liberty, and Marathon often market builds with private pricing. Where priced coaches from the same converter are active, MatchRV displays that verified live range alongside a 1-business-day price request.",
      },
    ],
  },
  "/loki": {
    path: "/loki",
    label: "LOKI Coach Collection",
    eyebrow: "Prevost H3-45 VIP Conversions",
    headline: "LOKI Coach Prevost Collection",
    description:
      "Explore verified available LOKI Coach Prevost H3-45 VIP motorcoach conversions by slide configuration (double, triple, quad), request a custom build brief, or join the Luxury Registry. LOKI Expedition and Basecamp truck campers are excluded.",
    make: "LOKI Coach",
    catalogHref: "/?make=LOKI%20Coach#luxury-explorer",
    guideHref: "/luxury-guides/prevost-conversion-comparison",
    guideLabel: "Compare LOKI with five other Prevost builders",
    overview: [
      "LOKI Coach builds contemporary Prevost H3-45 VIP motorcoach conversions engineered around high-capacity lithium energy storage, roof-integrated solar arrays, hydronic radiant floor heating, and clean residential interiors across double-, triple-, and quad-slide configurations.",
      "MatchRV Luxury strictly filters LOKI listings to completed Prevost H3-45 VIP motorcoaches explicitly offered for sale; LOKI Expedition trucks and Basecamp truck-bed campers are excluded.",
    ],
    highlights: [
      "Filter by double-slide, triple-slide, or quad-slide Prevost H3-45 VIP floorplan.",
      "Request private build pricing directly through Jonathan Kitchel or prepare a custom build brief via the Factory Order Concierge (/factory-order).",
    ],
    faqs: [
      {
        question: "Are LOKI Expedition trucks or Basecamp units listed here?",
        answer:
          "No. Only verified Prevost H3-45 VIP motorcoach conversions explicitly offered for sale appear on MatchRV Luxury. Expedition and Basecamp products are excluded.",
      },
      {
        question: "Why do LOKI Coach builds show Request price?",
        answer:
          "LOKI Coach publishes pricing privately for bespoke H3-45 VIP builds. Request pricing on any coach and Jonathan Kitchel responds within 1 business day.",
      },
    ],
  },
  "/tiffin-diesel": {
    path: "/tiffin-diesel",
    label: "Tiffin Diesel Pushers",
    eyebrow: "Strictly Class A Diesel Pushers",
    headline: "Tiffin Class A Diesel Pushers for Sale",
    description:
      "Browse verified Tiffin Zephyr, Allegro Bus, Phaeton, and Allegro RED diesel pushers with exterior photography. Class B, Class C, and gas models are strictly excluded.",
    make: "Tiffin",
    catalogHref: "/?make=Tiffin#luxury-explorer",
    guideHref: "/luxury-guides/how-to-buy-pre-owned-luxury-coach",
    guideLabel: "Read the Pre-Owned Luxury Motorcoach Buying Checklist",
    overview: [
      "Tiffin Motorhomes' Red Bay, Alabama diesel-pusher lineup spans the flagship Zephyr, all-electric-capable Allegro Bus, best-selling Phaeton, and compact rear-diesel Allegro RED built on PowerGlide or Freightliner custom rail chassis.",
      "On MatchRV Luxury, every Tiffin listing is screened to Class A diesel pushers with verified exterior photography; Wayfarer (Class C), GH1/Midas (Class B/C), Byway, and Allegro Open Road/Breeze gas models are excluded.",
    ],
    highlights: [
      "Flagship series indexed: Tiffin Zephyr, Allegro Bus, Phaeton, and Allegro RED / RED 340.",
      "Cross-shop Tiffin against Newmar (/newmar-diesel), Entegra Coach (/entegra), Foretravel (/foretravel), and American Coach (/american-coach).",
    ],
    faqs: [
      {
        question: "Are Tiffin Wayfarer, GH1, or Allegro Open Road gas coaches shown here?",
        answer:
          "No. Only verified Tiffin Class A diesel-pusher families appear on MatchRV Luxury. Full-line Tiffin models remain searchable on tiffin.matchrv.com.",
      },
      {
        question: "Does every Tiffin listing include verified exterior photography?",
        answer:
          "Yes. Listings missing usable exterior photographs or carrying placeholder stock art are held out automatically.",
      },
    ],
  },
  "/newmar-diesel": {
    path: "/newmar-diesel",
    label: "Newmar Diesel Pushers",
    eyebrow: "Flagship & Luxury Diesel Pushers",
    headline: "Newmar Class A Diesel Pushers for Sale",
    description:
      "Browse verified Newmar King Aire, Essex, London Aire, Mountain Aire, New Aire, Dutch Star, and Ventana diesel pushers with exterior photography. Gas Bay Star and Super C models are excluded.",
    make: "Newmar",
    catalogHref: "/?make=Newmar#luxury-explorer",
    guideHref: "/luxury-guides/how-to-buy-pre-owned-luxury-coach",
    guideLabel: "Read the Pre-Owned Luxury Motorcoach Buying Checklist",
    overview: [
      "Built in Nappanee, Indiana, Newmar's luxury diesel-pusher hierarchy runs from the Spartan K3-chassis King Aire, Essex, London Aire, and Mountain Aire to the compact luxury New Aire, best-selling Dutch Star, and Ventana/Kountry Star diesel series.",
      "MatchRV Luxury screens Newmar inventory exclusively to Class A rear-diesel motorcoaches with verified exterior photography, excluding Bay Star gas coaches and Super C truck-cab models.",
    ],
    highlights: [
      "Flagship & premium series covered: King Aire, Essex, London Aire, Mountain Aire, New Aire, Dutch Star, and Ventana.",
      "Compare Newmar diesel pushers side by side with Tiffin (/tiffin-diesel), Entegra Coach (/entegra), and Foretravel (/foretravel).",
    ],
    faqs: [
      {
        question: "Are Newmar Bay Star gas coaches or Super C models listed here?",
        answer:
          "No. MatchRV Luxury includes only verified Newmar Class A diesel-pusher motorcoaches with usable exterior photography.",
      },
      {
        question: "Can I plan a custom Newmar factory order through MatchRV?",
        answer:
          "Newmar factory builds are ordered through authorized dealers. Use the Factory Order Concierge (/factory-order) to organize your floorplan, chassis, and budget preferences before requesting an introduction.",
      },
    ],
  },
  "/foretravel": {
    path: "/foretravel",
    label: "Foretravel Motorcoaches",
    eyebrow: "Nacogdoches Monocoque Diesel Motorcoaches",
    headline: "Foretravel Motorcoaches for Sale",
    description:
      "Explore verified Foretravel REALM, Presidential, IH-45, and qualifying historical diesel motorcoaches with exterior photography, transparent pricing context, and independent search help.",
    make: "Foretravel",
    catalogHref: "/?make=Foretravel#luxury-explorer",
    guideHref: "/luxury-guides/luxury-motorcoach-ownership-costs",
    guideLabel: "Read the Luxury Motorcoach Ownership Costs Guide",
    overview: [
      "Crafted in Nacogdoches, Texas since 1967, Foretravel of Texas engineers low-volume luxury diesel motorcoaches including the flagship REALM FS6 and Presidential series on Travelride/Spartan chassis as well as classic Unihome, Nimbus, Phenix, and IH-45 monocoque coaches.",
      "MatchRV Luxury verifies active Foretravel dealer listings with exterior photography and offers personal search registration for buyers seeking rare floorplans or indoor-kept historical builds.",
    ],
    highlights: [
      "Series covered: Foretravel REALM, Presidential, IH-45, Phenix, Nimbus, and qualifying heritage diesel pushers.",
      "Independent personal search and Luxury Registry (/luxury-registry) alerts for low-volume Foretravel releases.",
    ],
    faqs: [
      {
        question: "Which Foretravel models appear in MatchRV Luxury?",
        answer:
          "Verified Foretravel REALM, Presidential, IH-45, Nimbus, Phenix, and qualifying historical Class A diesel motorcoaches with usable exterior photography.",
      },
      {
        question: "Is MatchRV affiliated with Foretravel Motorcoach?",
        answer:
          "No. MatchRV is an independent marketplace and personal search concierge, not affiliated with Foretravel.",
      },
    ],
  },
  "/entegra": {
    path: "/entegra",
    label: "Entegra Coach",
    eyebrow: "Flagship Spartan-Chassis Diesel Pushers",
    headline: "Entegra Coach Diesel Pushers for Sale",
    description:
      "Shop verified Entegra Coach Cornerstone Reserve, Cornerstone, Anthem, Aspire, Reatta XL, and Reatta Class A diesel pushers with exterior photography. Class B, Class C, and gas models are excluded.",
    make: "Entegra Coach",
    catalogHref: "/?make=Entegra%20Coach#luxury-explorer",
    guideHref: "/luxury-guides/how-to-buy-pre-owned-luxury-coach",
    guideLabel: "Read the Pre-Owned Luxury Motorcoach Buying Checklist",
    overview: [
      "Entegra Coach's Middlebury, Indiana luxury diesel lineup is anchored by the flagship Cornerstone Reserve and Cornerstone (600+ hp Cummins X15 on Spartan K3 chassis), followed by the all-electric-equipped Anthem, Aspire, Reatta XL, and Reatta.",
      "MatchRV Luxury strictly excludes Entegra Class B vans (Launch, Ethos, Expanse), Class C/Super C models (Accolade, Esteem, Odyssey, Qwest), and Emblem/Vision gas coaches so shoppers see only verified Class A diesel pushers.",
    ],
    highlights: [
      "Flagship diesel series covered: Cornerstone Reserve, Cornerstone, Anthem, Aspire, Reatta XL, and Reatta.",
      "Screened for verified exterior photography, plausible asking price, and active dealership availability.",
    ],
    faqs: [
      {
        question: "Are Entegra Class B vans, Class C, or gas coaches included?",
        answer:
          "No. Only verified Entegra Coach Class A diesel pushers such as Cornerstone, Anthem, Aspire, and Reatta qualify for MatchRV Luxury.",
      },
      {
        question: "What should I verify on a pre-owned Entegra diesel pusher?",
        answer:
          "Confirm Spartan chassis maintenance logs, tire sidewall DOT date codes, Aqua-Hot hydronic service history, slide room seal integrity, and independent chassis plus house inspections.",
      },
    ],
  },
  "/american-coach": {
    path: "/american-coach",
    label: "American Coach",
    eyebrow: "Luxury Class A Diesel Motorcoaches",
    headline: "American Coach Diesel Motorhomes for Sale",
    description:
      "Browse verified American Eagle, American Dream, American Heritage, and American Tradition Class A diesel pushers with exterior photography and direct inquiry verification.",
    make: "American Coach",
    catalogHref: "/?make=American%20Coach#luxury-explorer",
    guideHref: "/luxury-guides/luxury-motorcoach-ownership-costs",
    guideLabel: "Read the Luxury Motorcoach Ownership Costs Guide",
    overview: [
      "Built in Decatur, Indiana, American Coach produces luxury Class A diesel pushers led by the flagship American Eagle and American Dream on Liberty Bridge/Freightliner custom chassis, alongside heritage American Heritage and American Tradition models.",
      "MatchRV Luxury includes only verified American Coach Class A diesel pushers with exterior photography, holding out Class B Patriot/Midwest sprinter vans so luxury diesel comparisons remain clean.",
    ],
    highlights: [
      "Eligible lines: American Eagle, American Dream, American Heritage, and American Tradition Class A diesel pushers.",
      "Compare specs, slide counts, and disclosed pricing across 2 to 4 coaches side by side.",
    ],
    faqs: [
      {
        question: "Which American Coach series are eligible for MatchRV Luxury?",
        answer:
          "Verified Class A diesel pushers including American Eagle, American Dream, American Heritage, and American Tradition with usable exterior photography.",
      },
      {
        question: "Does MatchRV share my contact info with dealers automatically?",
        answer:
          "Never. Personal search and price-verification requests stay with MatchRV until you explicitly ask for an introduction.",
      },
    ],
  },
  "/marathon": {
    path: "/marathon",
    label: "Marathon Coach",
    eyebrow: "Marathon Coach Prevost Conversions",
    headline: "Marathon Coach Prevost Conversions for Sale",
    description:
      "Explore verified Marathon Coach Prevost conversions with exterior photography, chassis vs. build-year distinction, and direct price requests.",
    make: "Marathon Coach",
    catalogHref: "/?make=Marathon%20Coach#luxury-explorer",
    guideHref: "/luxury-guides/marathon-vs-liberty-vs-millennium",
    guideLabel: "Compare Marathon vs. Liberty vs. Millennium",
    overview: [
      "Headquartered in Coburg, Oregon with sales and service locations in Texas and Florida, Marathon Coach holds the largest numbered build registry in the Prevost conversion world across H3-45 and X3-45 platforms.",
      "MatchRV Luxury distinguishes Marathon's sequential build number and conversion year from the underlying Prevost chassis year and removes sold or pending units on a 6-hour verification cycle.",
    ],
    highlights: [
      "Covers double-, triple-, and quad-slide Marathon H3-45 and X3-45 conversions plus pedigree non-slide and single-slide classics.",
      "Side-by-side comparison against Liberty Coach (/liberty), Millennium (/millennium), and LOKI Coach (/loki).",
    ],
    faqs: [
      {
        question: "How does MatchRV verify Marathon build availability?",
        answer:
          "Verified specialist feeds re-sync every 6 hours and remove sold, pending, or reserved coaches automatically. Confirm current availability before travel.",
      },
      {
        question: "Can MatchRV notify me when another Marathon hits the market?",
        answer:
          "Yes. Enroll in the Luxury Registry (/luxury-registry) for consent-based alerts with 90-day expiry and instant withdrawal.",
      },
    ],
  },
  "/liberty": {
    path: "/liberty",
    label: "Liberty Coach",
    eyebrow: "Elegant Lady Prevost Conversions",
    headline: "Liberty Coach Prevost Conversions for Sale",
    description:
      "Explore verified completed Liberty Coach Elegant Lady Prevost H3-45 and X3-45 motorcoaches with lithium house engineering, exterior photography, and direct price verification.",
    make: "Liberty Coach",
    catalogHref: "/?make=Liberty%20Coach#luxury-explorer",
    guideHref: "/luxury-guides/marathon-vs-liberty-vs-millennium",
    guideLabel: "Compare Marathon vs. Liberty vs. Millennium",
    overview: [
      "Family-owned with engineering and service centers in Northbrook, Illinois and Stuart, Florida, Liberty Coach is renowned for its Elegant Lady Prevost H3-45 and X3-45 conversions and early adoption of high-output lithium-ion house battery systems.",
      "MatchRV Luxury indexes verified completed Liberty Coach conversions with usable exterior photography and provides private price verification on builds marketed without a public sticker price.",
    ],
    highlights: [
      "Elegant Lady double-, triple-, and quad-slide Prevost H3-45 and X3-45 editions.",
      "Direct 1-business-day price and availability verification with Jonathan Kitchel.",
    ],
    faqs: [
      {
        question: "How does Liberty Coach differ from other Prevost converters?",
        answer:
          "Liberty Coach is known for its long-running Elegant Lady lineage, proprietary lithium electrical engineering, and factory support centers in Illinois and Florida.",
      },
      {
        question: "Why do some Liberty Coach listings require a price request?",
        answer:
          "Several Liberty Coach builds are marketed with private pricing. MatchRV verifies current asking price and availability within 1 business day without sharing your email without permission.",
      },
    ],
  },
  "/millennium": {
    path: "/millennium",
    label: "Millennium Luxury Coaches",
    eyebrow: "Bespoke Automated Prevost Conversions",
    headline: "Millennium Luxury Coaches for Sale",
    description:
      "Shop verified Millennium Luxury Coaches Prevost H3-45 conversions featuring custom multi-slide floorplans, residential automation, and verified exterior galleries.",
    make: "Millennium Luxury Coaches",
    catalogHref: "/?make=Millennium%20Luxury%20Coaches#luxury-explorer",
    guideHref: "/luxury-guides/marathon-vs-liberty-vs-millennium",
    guideLabel: "Compare Marathon vs. Liberty vs. Millennium",
    overview: [
      "Based in Sanford, Florida, Millennium Luxury Coaches builds custom triple- and quad-slide Prevost H3-45 conversions celebrated for yacht-inspired cabinetry, Lutron/Savant/Crestron whole-coach automation, and expansive primary suites.",
      "MatchRV Luxury tracks active Millennium builds from direct converter and specialist motorcoach feeds, screening every coach for live availability and verified exterior photography.",
    ],
    highlights: [
      "Triple-slide and quad-slide Prevost H3-45 luxury conversions.",
      "Compare Millennium builds directly against Marathon (/marathon), Liberty (/liberty), and Featherlite (/featherlite).",
    ],
    faqs: [
      {
        question: "What defines a Millennium Prevost conversion?",
        answer:
          "Millennium builds custom Prevost H3-45 conversions in Sanford, Florida known for contemporary cabinetry, multi-slide layouts, and integrated Crestron or Savant-class coach automation.",
      },
      {
        question: "Are sold portfolio coaches ever shown as available?",
        answer:
          "No. MatchRV Luxury re-syncs converter feeds every 6 hours and removes sold, pending, or unverified gallery builds.",
      },
    ],
  },
  "/featherlite": {
    path: "/featherlite",
    label: "Featherlite Coaches",
    eyebrow: "Custom Prevost H3-45 & X3-45 Motorcoaches",
    headline: "Featherlite Coaches Prevost Conversions for Sale",
    description:
      "Explore verified completed Featherlite Coaches Prevost conversions and Vogue luxury motorcoaches. Horse trailers, car haulers, and stacker trailers are strictly excluded.",
    make: "Featherlite Coaches",
    catalogHref: "/?make=Featherlite%20Coaches#luxury-explorer",
    guideHref: "/luxury-guides/prevost-conversion-comparison",
    guideLabel: "Read the Prevost Conversion Comparison Guide",
    overview: [
      "Featherlite Coaches crafts custom Prevost H3-45 and X3-45 luxury conversions (and historical Vantare/Vogue editions) with bespoke stonework, marine-grade electrical integration, and multi-slide touring floorplans.",
      "MatchRV Luxury enforces a strict category firewall separating Featherlite Coaches luxury motorcoaches from Featherlite aluminum horse trailers, car haulers, and race stackers, which are never admitted here.",
    ],
    highlights: [
      "Completed Featherlite Prevost H3-45 and X3-45 conversions with verified exterior galleries.",
      "Strict exclusion of trailers, stackers, and bare commercial shells.",
    ],
    faqs: [
      {
        question: "Are Featherlite trailers or stackers included on this page?",
        answer:
          "No. MatchRV Luxury strictly excludes trailers, haulers, and stackers; only completed Featherlite luxury motorcoach conversions appear here.",
      },
      {
        question: "Does Featherlite convert both Prevost H3-45 and X3-45 shells?",
        answer:
          "Yes. Featherlite has converted both high-profile H3-45 and stainless-sided X3-45 Prevost platforms; always confirm both chassis year and conversion build number.",
      },
    ],
  },
  "/emerald": {
    path: "/emerald",
    label: "Emerald Luxury Coaches",
    eyebrow: "Boutique Prevost H3-45 Conversions",
    headline: "Emerald Luxury Coaches for Sale",
    description:
      "Discover verified completed Emerald Luxury Coaches Prevost H3-45 motorcoaches with bespoke residential finishes, verified exterior photography, and personal acquisition support.",
    make: "Emerald Luxury Coaches",
    catalogHref: "/?make=Emerald%20Luxury%20Coaches#luxury-explorer",
    guideHref: "/luxury-guides/prevost-conversion-comparison",
    guideLabel: "Read the Prevost Conversion Comparison Guide",
    overview: [
      "Built in Stephenville, Texas, Emerald Luxury Coaches produces low-volume custom conversions on the Prevost H3-45 platform featuring handcrafted hardwood and stone interiors, quad- and triple-slide layouts, and heavy lithium/solar autonomy.",
      "Because available Emerald builds turn over quickly across direct and specialist brokerage inventory, MatchRV Luxury pairs live 6-hour feed verification with opt-in Luxury Registry alerts.",
    ],
    highlights: [
      "Boutique Prevost H3-45 custom conversions verified for active availability and exterior photography.",
      "Personal acquisition search and Factory Order Concierge (/factory-order) preparation.",
    ],
    faqs: [
      {
        question: "Where are Emerald Luxury Coaches built?",
        answer:
          "Emerald Luxury Coaches builds boutique custom conversions on Prevost H3-45 platforms in Stephenville, Texas, focusing on residential craftsmanship and modern lithium/solar systems.",
      },
      {
        question: "Can I join alerts when a rare Emerald Prevost is listed?",
        answer:
          "Yes. Enroll in the Luxury Registry (/luxury-registry) with your preferred slide count and budget for opt-in alerts that expire in 90 days and can be withdrawn anytime.",
      },
    ],
  },
  "/newell": {
    path: "/newell",
    label: "Newell Coach",
    eyebrow: "Bespoke Direct-Built Motorcoaches",
    headline: "Newell Coach Motorcoaches for Sale",
    description:
      "Discover verified Newell Coach P50 and custom luxury motorcoaches across modern and classic model years, or start a personal coach search.",
    make: "Newell Coach",
    catalogHref: "/?make=Newell%20Coach#luxury-explorer",
    guideHref: "/luxury-guides/luxury-motorcoach-ownership-costs",
    guideLabel: "Read the Luxury Motorcoach Ownership Costs Guide",
    overview: [
      "Unlike Prevost converters or production RV builders, Newell Coach designs and manufactures its own proprietary BridgeChassis, body structure, ZF active suspension integration, and custom Porsche Design-styled P50 and heritage bodies in Miami, Oklahoma.",
      "MatchRV Luxury applies no arbitrary model-year cutoff to Newell Coach: both late-model P50 commissions and well-documented classic Newell motorcoaches qualify when verified active with usable exterior photography.",
    ],
    highlights: [
      "Covers Newell Coach P50, 2020p, and classic custom-numbered Newell motorcoaches.",
      "Prepare for a direct custom commission via the Factory Order Concierge (/factory-order) or register for pre-owned matching alerts.",
    ],
    faqs: [
      {
        question: "Does MatchRV exclude older Newell motorcoaches?",
        answer:
          "No. MatchRV applies no arbitrary model-year cutoff; well-maintained classic Newell coaches remain eligible when verified active with usable exterior photography.",
      },
      {
        question: "Is MatchRV affiliated with Newell Coach?",
        answer:
          "No. MatchRV is an independent marketplace and concierge service and is not affiliated with Newell Coach.",
      },
    ],
  },
};

const LUXURY_SERVICES_DATA: Record<string, LuxuryServiceDetail> = {
  "/factory-order": {
    path: "/factory-order",
    title: "Factory Order Concierge",
    description:
      "Plan a custom motorcoach, define your preferences and request an independent introduction to the appropriate factory or authorized dealer. No orders or deposits are placed here.",
    intro:
      "Commissioning a custom Class A diesel pusher or bespoke Prevost/Newell build starts long before signing a build slot. MatchRV Luxury helps you compare platforms, clarify dealer-ordered vs. factory-direct paths, and request a consented introduction only when you are ready.",
    steps: [
      {
        heading: "1. Define your build brief",
        body: "Specify preferred builder or chassis (Prevost H3-45/X3-45, Newell BridgeChassis, Spartan K3, PowerGlide, or Travelride), slide count, bath layout, lithium/solar goals, target budget, and delivery horizon.",
      },
      {
        heading: "2. Confirm the legitimate order channel",
        body: "Ordering paths differ by brand: Newmar, Tiffin, Entegra Coach, and American Coach custom orders run through authorized dealerships, whereas Newell Coach and several Prevost converters conduct direct factory design consultations.",
      },
      {
        heading: "3. Request an introduction on your terms",
        body: "Jonathan Kitchel reviews every brief personally within 1 business day. No deposit, build slot, pricing quote, or order contract is issued on MatchRV, and your contact information is never forwarded without your approval.",
      },
    ],
    standards: [
      "Qualifying builders: Tiffin, Newmar, Foretravel, Newell Coach, Entegra Coach, American Coach, Marathon Coach, Liberty Coach, Millennium Luxury Coaches, LOKI Coach, Featherlite Coaches, and Emerald Luxury Coaches.",
      "100% independent preparation: compare factory order timelines against immediately available late-model inventory before committing.",
    ],
    faqs: [
      {
        question: "Does submitting a Factory Order Concierge brief place a factory order or deposit?",
        answer:
          "No. Submitting a brief saves your preferences privately with MatchRV so Jonathan Kitchel can help you compare builders and order paths before any introduction.",
      },
      {
        question: "Can I compare a custom build against currently available coaches first?",
        answer:
          "Yes. Many buyers compare 12-to-24-month custom build lead times against verified late-model inventory on MatchRV Luxury before choosing.",
      },
    ],
  },
  "/private-collection": {
    path: "/private-collection",
    title: "Private Collection",
    description:
      "Explore independently reviewed private seller submissions. Availability and asking prices require reconfirmation. No listings are published before approval.",
    intro:
      "The MatchRV Luxury Private Collection is a curated showcase of private-owner Class A diesel pushers and completed luxury bus conversions that pass manual eligibility, ownership, condition, and owner-permission review rather than an open classifieds board.",
    steps: [
      {
        heading: "1. Strict pre-publication review",
        body: "Every owner submission is checked for Luxury category eligibility (Class A diesel or completed luxury conversion only), ownership and service context, realistic pricing, and explicit owner permission to publish.",
      },
      {
        heading: "2. 30-day freshness window",
        body: "Approved Private Collection listings carry a visible review date and expire automatically after 30 days unless reconfirmed active with the owner.",
      },
      {
        heading: "3. Concierge-mediated buyer inquiries",
        body: "Prospective buyers request details through MatchRV Luxury so neither buyer nor private owner has personal phone numbers or street addresses exposed publicly.",
      },
    ],
    standards: [
      "Zero unreviewed classifieds, zero dealer showroom units disguised as private-party listings, and zero stale listings kept past their 30-day verification window.",
      "Owners can apply at /seller-application; buyers seeking off-market models can also enroll in /luxury-registry.",
    ],
    faqs: [
      {
        question: "Why might the Private Collection show zero coaches on a given day?",
        answer:
          "MatchRV never pads the Private Collection with unapproved, expired, or dealer-lot listings. Coaches appear only while approved and within their active 30-day verification window.",
      },
      {
        question: "How do I submit my own motorcoach for the Private Collection?",
        answer:
          "Complete the confidential Seller Application at /seller-application. Nothing goes public until eligibility review and your explicit publication sign-off are complete.",
      },
    ],
  },
  "/seller-application": {
    path: "/seller-application",
    title: "Sell your luxury coach",
    description:
      "Apply to have your coach considered for the curated Private Collection. Publication is subject to review and owner permission.",
    intro:
      "Private owners of qualifying Class A diesel pushers and completed Prevost or Newell motorcoaches can apply to place their coach in the MatchRV Luxury Private Collection with confidential concierge intake.",
    steps: [
      {
        heading: "1. Share baseline coach facts safely",
        body: "Provide builder, model or floorplan, model/conversion year, asking price, general region (never your street address), and service/storage summary. Do not submit VINs, title scans, or financial documents in the initial web form.",
      },
      {
        heading: "2. Personal review within 1 business day",
        body: "Jonathan Kitchel reviews category fit, indoor storage and maintenance context, and asking-price positioning, then follows up directly to arrange verification and photography.",
      },
      {
        heading: "3. Publish only with your explicit approval",
        body: "Approved coaches are presented in the Private Collection (/private-collection) for 30 days at a time, with buyer inquiries screened before introduction.",
      },
    ],
    standards: [
      "Eligible coaches: Tiffin, Newmar, Foretravel, Newell Coach, Entegra Coach, American Coach, and completed Prevost conversions (Marathon, Liberty, Millennium, LOKI, Featherlite, Emerald).",
      "Ineligible units: Class B vans, Class C/Super C motorhomes, gas Class A RVs, travel trailers, fifth wheels, and incomplete bus conversions.",
    ],
    faqs: [
      {
        question: "Is my coach published automatically when I submit the Seller Application?",
        answer:
          "Never. Your application stays private while MatchRV verifies eligibility, ownership, photography, and your explicit written permission to publish.",
      },
      {
        question: "Should I enter my VIN or home address in the initial application?",
        answer:
          "No. Enter only your general region and coach overview; ownership verification happens privately during follow-up.",
      },
    ],
  },
  "/luxury-registry": {
    path: "/luxury-registry",
    title: "Luxury Registry",
    description:
      "Tell us what coach you are seeking and request opt-in matching alerts. Enrollment requires mailbox-owner confirmation before alerts; withdraw at any time.",
    intro:
      "Rare Prevost conversions, specific quad-slide or bath-and-a-half diesel pushers, and indoor-kept Foretravel or Newell builds often sell quickly. The Luxury Registry records your target specification for opt-in matching alerts.",
    steps: [
      {
        heading: "1. Register your exact search criteria",
        body: "Select your target manufacturer or Prevost converter (or any qualifying luxury brand), preferred model/floorplan, maximum budget, slide or chassis notes, and timing.",
      },
      {
        heading: "2. Double-confirmed privacy & 90-day auto-expiry",
        body: "No automated marketing drip starts on form submit. Matching alerts begin only after mailbox-owner confirmation and expire automatically after 90 days.",
      },
      {
        heading: "3. Self-service instant withdrawal",
        body: "Every enrollment issues a reference ID and a private 48-character withdrawal code so you can revoke alerts immediately on /luxury-registry at any time.",
      },
    ],
    standards: [
      "Zero third-party lead resale: your preferences stay inside MatchRV Luxury until you request an introduction on a specific coach.",
      "Covers all 1,200+ verified dealer and converter coaches plus approved Private Collection releases.",
    ],
    faqs: [
      {
        question: "How long does a Luxury Registry alert enrollment stay active?",
        answer:
          "Enrollments expire automatically after 90 days and can be withdrawn immediately at any time using your reference ID and private withdrawal code.",
      },
      {
        question: "Will dealers email or call me when I join the Luxury Registry?",
        answer:
          "No. Your contact details are never distributed to dealers or converters through Registry enrollment.",
      },
    ],
  },
};

const COLLECTION_PATHS = new Set(Object.keys(LUXURY_COLLECTIONS));

export const LUXURY_SERVICE_PAGES: Record<string, [string, string]> = {
  "/factory-order": [LUXURY_SERVICES_DATA["/factory-order"]!.title, LUXURY_SERVICES_DATA["/factory-order"]!.description],
  "/private-collection": [LUXURY_SERVICES_DATA["/private-collection"]!.title, LUXURY_SERVICES_DATA["/private-collection"]!.description],
  "/seller-application": [LUXURY_SERVICES_DATA["/seller-application"]!.title, LUXURY_SERVICES_DATA["/seller-application"]!.description],
  "/luxury-registry": [LUXURY_SERVICES_DATA["/luxury-registry"]!.title, LUXURY_SERVICES_DATA["/luxury-registry"]!.description],
  "/loki": [LUXURY_COLLECTIONS["/loki"]!.headline, LUXURY_COLLECTIONS["/loki"]!.description],
  "/prevost": [LUXURY_COLLECTIONS["/prevost"]!.headline, LUXURY_COLLECTIONS["/prevost"]!.description],
  "/tiffin-diesel": [LUXURY_COLLECTIONS["/tiffin-diesel"]!.headline, LUXURY_COLLECTIONS["/tiffin-diesel"]!.description],
  "/newmar-diesel": [LUXURY_COLLECTIONS["/newmar-diesel"]!.headline, LUXURY_COLLECTIONS["/newmar-diesel"]!.description],
  "/foretravel": [LUXURY_COLLECTIONS["/foretravel"]!.headline, LUXURY_COLLECTIONS["/foretravel"]!.description],
  "/entegra": [LUXURY_COLLECTIONS["/entegra"]!.headline, LUXURY_COLLECTIONS["/entegra"]!.description],
  "/american-coach": [LUXURY_COLLECTIONS["/american-coach"]!.headline, LUXURY_COLLECTIONS["/american-coach"]!.description],
  "/marathon": [LUXURY_COLLECTIONS["/marathon"]!.headline, LUXURY_COLLECTIONS["/marathon"]!.description],
  "/liberty": [LUXURY_COLLECTIONS["/liberty"]!.headline, LUXURY_COLLECTIONS["/liberty"]!.description],
  "/millennium": [LUXURY_COLLECTIONS["/millennium"]!.headline, LUXURY_COLLECTIONS["/millennium"]!.description],
  "/featherlite": [LUXURY_COLLECTIONS["/featherlite"]!.headline, LUXURY_COLLECTIONS["/featherlite"]!.description],
  "/emerald": [LUXURY_COLLECTIONS["/emerald"]!.headline, LUXURY_COLLECTIONS["/emerald"]!.description],
  "/newell": [LUXURY_COLLECTIONS["/newell"]!.headline, LUXURY_COLLECTIONS["/newell"]!.description],
  "/luxury-guides": [
    "Luxury Motorcoach Buyer Guides",
    "Independent buyer guides covering Prevost conversion builders, Marathon vs. Liberty vs. Millennium, ownership costs, and inspecting pre-owned luxury motorcoaches.",
  ],
  "/luxury-guides/prevost-conversion-comparison": [
    "Prevost Conversion Comparison Guide",
    LUXURY_GUIDES_DATA["/luxury-guides/prevost-conversion-comparison"]!.description,
  ],
  "/luxury-guides/marathon-vs-liberty-vs-millennium": [
    "Marathon vs. Liberty vs. Millennium Prevost Comparison",
    LUXURY_GUIDES_DATA["/luxury-guides/marathon-vs-liberty-vs-millennium"]!.description,
  ],
  "/luxury-guides/luxury-motorcoach-ownership-costs": [
    "Luxury Motorcoach Ownership Costs Guide",
    LUXURY_GUIDES_DATA["/luxury-guides/luxury-motorcoach-ownership-costs"]!.description,
  ],
  "/luxury-guides/how-to-buy-pre-owned-luxury-coach": [
    "How to Buy a Pre-Owned Luxury Motorcoach",
    LUXURY_GUIDES_DATA["/luxury-guides/how-to-buy-pre-owned-luxury-coach"]!.description,
  ],
};

/**
 * Strip generic SPA shell title, meta description, OpenGraph, Twitter, canonical,
 * regardless of attribute order (such as `data-rh="true"` preceding `name=`),
 * and optionally strip the base matchrv.com tow-fit JSON-LD scripts.
 */
function stripLuxuryShellHead(html: string, stripBaseJsonLd: boolean): string {
  let out = html
    .replace(/<title>[^<]*<\/title>\s*/gi, "")
    .replace(
      /<meta\b[^>]*(?:name|property)=["'](?:description|og:[^"']+|twitter:[^"']+)["'][^>]*>\s*/gi,
      "",
    )
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>\s*/gi, "");
  if (stripBaseJsonLd) {
    out = out.replace(/<script\s+type=["']application\/ld\+json["']>\s*\{[\s\S]*?<\/script>\s*/gi, "");
  }
  return out;
}

function faqJsonLdNode(faqs: LuxuryFaq[]): Record<string, unknown> {
  return {
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: f.answer,
      },
    })),
  };
}

function renderFaqSectionHtml(faqs: LuxuryFaq[]): string {
  const items = faqs
    .map(
      (f) =>
        `<details><summary><strong>${escapeHtml(f.question)}</strong></summary><p>${escapeHtml(f.answer)}</p></details>`,
    )
    .join("");
  return `<section aria-label="Frequently asked questions"><h2>Frequently asked questions</h2>${items}</section>`;
}

function renderLuxuryInternalNavHtml(): string {
  const collectionLinks = Object.values(LUXURY_COLLECTIONS)
    .map((c) => `<a href="${c.path}">${escapeHtml(c.label)}</a>`)
    .join(" · ");
  const guideLinks = Object.values(LUXURY_GUIDES_DATA)
    .map((g) => `<a href="${g.path}">${escapeHtml(g.shortTitle)}</a>`)
    .join(" · ");
  return `<footer aria-label="MatchRV Luxury directory"><nav aria-label="Luxury collections"><h2>Luxury Motorcoach Collections</h2><p>${collectionLinks}</p></nav><nav aria-label="Buyer guides and concierge"><h2>Buyer Guides &amp; Concierge Services</h2><p><a href="/luxury-guides">All Buyer Guides</a> · ${guideLinks}</p><p><a href="https://luxury.matchrv.com/">MatchRV Luxury Home</a> · <a href="/factory-order">Factory Order Concierge</a> · <a href="/private-collection">Private Collection</a> · <a href="/seller-application">Sell Your Coach</a> · <a href="/luxury-registry">Luxury Registry</a> · <a href="/compare">Compare Coaches</a> · <a href="https://matchrv.com/privacy">Privacy</a> · <a href="https://matchrv.com/terms">Terms</a></p></nav><p>Advisor: Jonathan Kitchel, Founder (<a href="tel:+12533308317">+1-253-330-8317</a>). MatchRV is independent; no manufacturer endorsement or availability guarantee.</p></footer>`;
}

const fmtUsd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

function cleanCoachTitle(entry: LuxuryEvaluatedEntry): string {
  const u = entry.unit;
  const d = entry.decision;
  const raw = (u.title ?? "").trim();
  if (raw && !MALFORMED_TITLE_RX.test(raw)) return raw;
  const make = d.conversionBuilder ?? d.displayMake ?? u.make;
  const model = d.displayModel ?? d.chassisPlatform ?? u.model;
  return [u.year, make, model].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

function loadCollectionEntries(col: LuxuryCollectionDetail, max = 12): {
  total: number;
  minPrice: number | null;
  maxPrice: number | null;
  sample: LuxuryEvaluatedEntry[];
} {
  try {
    const pool = getLuxuryCatalogPool();
    const matched = pool.entries.filter((e) => {
      if (e.unit.status === "removed" || e.unit.status === "sold") return false;
      if (col.chassis) {
        return (
          e.decision.isPrevostConversion ||
          (e.decision.chassisPlatform ?? "").toLowerCase().includes(col.chassis.toLowerCase())
        );
      }
      if (col.make) return luxuryEntryMatchesMake(e.decision, col.make);
      return false;
    });
    let minPrice: number | null = null;
    let maxPrice: number | null = null;
    for (const e of matched) {
      const p = publishedPrice(e.unit);
      if (p != null && p > 0 && !e.decision.isPriceOnRequest) {
        if (minPrice == null || p < minPrice) minPrice = p;
        if (maxPrice == null || p > maxPrice) maxPrice = p;
      }
    }
    // Prefer priced units with clean titles first so crawlers see complete offer facts.
    const sorted = [...matched].sort((a, b) => {
      const ap = publishedPrice(a.unit) ?? 0;
      const bp = publishedPrice(b.unit) ?? 0;
      if ((ap > 0) !== (bp > 0)) return ap > 0 ? -1 : 1;
      return b.unit.year - a.unit.year;
    });
    return { total: matched.length, minPrice, maxPrice, sample: sorted.slice(0, max) };
  } catch {
    return { total: 0, minPrice: null, maxPrice: null, sample: [] };
  }
}

export function luxuryBrandHubForUnit(unit: CanonicalUnit): { label: string; url: string } | null {
  try {
    const decision = evaluateLuxuryEligibility(unit, { allowPriceOnRequest: true });
    for (const col of Object.values(LUXURY_COLLECTIONS)) {
      if (col.make && luxuryEntryMatchesMake(decision, col.make)) {
        return { label: col.label, url: `https://luxury.matchrv.com${col.path}` };
      }
    }
    if (decision.isPrevostConversion) {
      return { label: "Prevost Conversions", url: "https://luxury.matchrv.com/prevost" };
    }
  } catch {
    /* fallback below */
  }
  return null;
}

export function renderLuxuryPage(html: string, surface: "apex" | "luxury" | "newmar" = "apex"): string {
  const newmar = surface === "newmar";
  const canonical = newmar ? "https://newmar.matchrv.com/" : LUXURY_CANONICAL;
  const path = surface === "apex" ? "/luxury" : "/";
  const siteName = newmar ? "MatchRV Newmar" : "MatchRV Luxury";
  const title = escapeHtml(newmar ? "Newmar motorhomes for sale | MatchRV Luxury" : LUXURY_TITLE);
  const description = escapeHtml(
    newmar
      ? "Explore new and pre-owned Newmar motorhomes from live dealer listings. Compare floorplans, model years and request a personal coach search on independent MatchRV."
      : LUXURY_DESCRIPTION,
  );
  const orgJsonLd = !newmar
    ? safeJsonLd({
        "@context": "https://schema.org",
        "@type": "Organization",
        name: "MatchRV Luxury",
        url: LUXURY_CANONICAL,
        telephone: "+1-253-330-8317",
        founder: { "@type": "Person", name: "Jonathan Kitchel" },
      })
    : null;
  const websiteJsonLd = !newmar
    ? safeJsonLd({
        "@context": "https://schema.org",
        "@type": "WebSite",
        name: "MatchRV Luxury",
        url: LUXURY_CANONICAL,
        potentialAction: {
          "@type": "SearchAction",
          target: `${LUXURY_CANONICAL}?q={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      })
    : null;
  const homeFaqJsonLd = !newmar
    ? safeJsonLd({
        "@context": "https://schema.org",
        ...faqJsonLdNode(HOME_FAQS),
      })
    : null;

  const extraHomeSections = newmar
    ? ""
    : `<section><h2>Browse Dedicated Brand &amp; Converter Collections</h2><p><a href="/prevost">Prevost Conversions</a> · <a href="/tiffin-diesel">Tiffin Diesel Pushers</a> · <a href="/newmar-diesel">Newmar Diesel Pushers</a> · <a href="/foretravel">Foretravel Motorcoaches</a> · <a href="/entegra">Entegra Coach</a> · <a href="/american-coach">American Coach</a> · <a href="/marathon">Marathon Coach</a> · <a href="/liberty">Liberty Coach</a> · <a href="/millennium">Millennium Luxury Coaches</a> · <a href="/loki">LOKI Coach</a> · <a href="/featherlite">Featherlite Coaches</a> · <a href="/emerald">Emerald Luxury Coaches</a> · <a href="/newell">Newell Coach</a></p></section><section><h2>What Verified Means on MatchRV Luxury</h2><ul><li>Strictly Class A diesel pushers and completed luxury bus conversions; Class B vans, Class C/Super C motorhomes, gas models, towables, bare shells, and commercial passenger buses are excluded.</li><li>Every listing requires usable exterior photography; sold, removed, or broken-image listings are dropped automatically.</li><li>Independent personal search and price verification led by founder Jonathan Kitchel (<a href="tel:+12533308317">+1-253-330-8317</a>) with a 1-business-day response and zero automatic dealer contact sharing.</li></ul></section><section><h2>Independent Luxury Motorcoach Buyer Guides</h2><p><a href="/luxury-guides">All Buyer Guides</a> · <a href="/luxury-guides/prevost-conversion-comparison">Prevost Conversion Comparison (H3-45 vs. X3-45 &amp; Six Builders)</a> · <a href="/luxury-guides/marathon-vs-liberty-vs-millennium">Marathon vs. Liberty vs. Millennium</a> · <a href="/luxury-guides/luxury-motorcoach-ownership-costs">Luxury Motorcoach Ownership Costs</a> · <a href="/luxury-guides/how-to-buy-pre-owned-luxury-coach">How to Buy a Pre-Owned Luxury Motorcoach</a></p></section>${renderFaqSectionHtml(HOME_FAQS)}`;

  const root = `<div id="root"><main><h1>${newmar ? "Newmar motorhomes for sale" : "Luxury motorcoaches &amp; Class A diesel motorhomes for sale"}</h1><p>Explore verified Class A diesel pushers and completed luxury bus conversions. MatchRV is independent and not affiliated with these manufacturers.</p><nav>${newmar ? "" : `<a href="${path}?make=Tiffin">Shop Tiffin</a> · `}<a href="${path}?make=Newmar">Shop Newmar</a> · ${newmar ? "" : `<a href="${path}?make=Foretravel">Shop Foretravel</a> · <a href="${path}?make=Entegra%20Coach">Shop Entegra Coach</a> · <a href="${path}?make=American%20Coach">Shop American Coach</a> · <a href="/loki">LOKI Coach collection</a> · `}<a href="${path}?view=swipe">Swipe coaches</a> · <a href="https://tiffin.matchrv.com/compare/tiffin-vs-newmar">Read the Tiffin vs. Newmar model-year comparison</a></nav>${newmar ? "" : `<section><nav><a href="/factory-order">Factory order concierge</a> · <a href="/private-collection">Private Collection</a> · <a href="/seller-application">Sell your coach</a> · <a href="/luxury-registry">Luxury Registry</a> · <a href="/loki">LOKI Coach</a></nav><h2>Flagship collections</h2><p>Tiffin Zephyr, Allegro Bus and Phaeton; Newmar King Aire, Essex, London Aire, Mountain Aire and New Aire; Foretravel REALM and Presidential; Entegra Coach (Cornerstone Reserve, Cornerstone, Anthem, Aspire, Reatta XL, Reatta); American Coach (American Eagle, American Dream, American Heritage); Newell Coach; and verified historical diesel pushers.</p><h2>Specialty motorcoach searches</h2><p>Request help finding a Newell, Entegra Coach (Cornerstone Reserve, Cornerstone, Anthem, Aspire, Reatta XL, Reatta), American Coach (American Eagle, American Dream), or a completed Prevost conversion. Personal-search options are not a claim of current availability.</p><h3>Prevost conversion builders</h3><p>Marathon Coach, Liberty Coach, Millennium Luxury Coaches, LOKI Coach, Featherlite Coaches and Emerald Luxury Coaches. Distinguish the conversion builder and conversion year from the Prevost chassis. Consult <a href="https://prevostcar.com/motorhome/converter-partners">Prevost’s converter directory</a>.</p></section>${extraHomeSections}`}</main></div>`;

  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    `<link rel="canonical" href="${canonical}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${siteName}">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${canonical}">`,
    `<meta property="og:image" content="${IMAGE}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${title}">`,
    `<meta name="twitter:description" content="${description}">`,
    `<meta name="twitter:image" content="${IMAGE}">`,
    ...(orgJsonLd ? [`<script type="application/ld+json" id="matchrv-luxury-ssr-jsonld">${orgJsonLd}</script>`] : []),
    ...(websiteJsonLd ? [`<script type="application/ld+json" id="matchrv-luxury-website-jsonld">${websiteJsonLd}</script>`] : []),
    ...(homeFaqJsonLd ? [`<script type="application/ld+json" id="matchrv-luxury-faq-jsonld">${homeFaqJsonLd}</script>`] : []),
  ].join("\n");

  return stripLuxuryShellHead(html, true)
    .replace(/<\/head>/i, `${tags}\n</head>`)
    .replace(/<div id="root"><\/div>/i, root);
}

function renderGuideArticleBodyHtml(title: string, guide: LuxuryGuideDetail): string {
  const sectionsHtml = guide.sections
    .map((s) => {
      const paras = s.body.map((p) => `<p>${escapeHtml(p)}</p>`).join("");
      const bullets = s.bullets?.length
        ? `<ul>${s.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>`
        : "";
      return `<section><h2>${escapeHtml(s.heading)}</h2>${paras}${bullets}</section>`;
    })
    .join("");

  const tableHtml =
    guide.comparisonHeaders && guide.comparisonRows
      ? `<section><h2>Side-by-side comparison</h2><table><thead><tr>${guide.comparisonHeaders
          .map((h) => `<th scope="col">${escapeHtml(h)}</th>`)
          .join("")}</tr></thead><tbody>${guide.comparisonRows
          .map(
            (r) =>
              `<tr><th scope="row">${escapeHtml(r.topic)}</th><td>${escapeHtml(r.colA)}</td><td>${escapeHtml(
                r.colB,
              )}</td><td>${escapeHtml(r.colC)}</td></tr>`,
          )
          .join("")}</tbody></table></section>`
      : "";

  const otherGuides = Object.values(LUXURY_GUIDES_DATA)
    .filter((g) => g.path !== guide.path)
    .map((g) => `<li><a href="${g.path}">${escapeHtml(g.headline)}</a>: ${escapeHtml(g.description)}</li>`)
    .join("");

  return `<main><nav aria-label="Breadcrumb"><a href="https://luxury.matchrv.com/">MatchRV Luxury</a> › <a href="/luxury-guides">Buyer Guides</a> › <span>${escapeHtml(
    title,
  )}</span></nav><article><p>${escapeHtml(guide.eyebrow)} · ${escapeHtml(guide.readTime)} · By Jonathan Kitchel</p><h1>${escapeHtml(
    title,
  )}</h1><p>${escapeHtml(guide.description)}</p>${sectionsHtml}${tableHtml}<section><h2>Compare Live Verified Inventory</h2><p>Every coach on MatchRV Luxury is a verified Class A diesel pusher or completed luxury bus conversion with usable exterior photography.</p><p><a href="${escapeHtml(
    guide.inventoryHref,
  )}">${escapeHtml(guide.inventoryLabel)}</a> · <a href="/#find-my-coach">Start a personal coach search</a></p></section>${renderFaqSectionHtml(
    guide.faqs,
  )}<section><h2>Related Luxury Buyer Guides</h2><ul>${otherGuides}</ul></section></article>${renderLuxuryInternalNavHtml()}</main>`;
}

function renderGuidesHubBodyHtml(title: string, description: string): string {
  const cards = Object.values(LUXURY_GUIDES_DATA)
    .map(
      (g) =>
        `<article><p>${escapeHtml(g.eyebrow)} · ${escapeHtml(g.readTime)}</p><h2><a href="${g.path}">${escapeHtml(
          g.headline,
        )}</a></h2><p>${escapeHtml(g.description)}</p><ul>${g.sections
          .map((s) => `<li>${escapeHtml(s.heading)}</li>`)
          .join("")}</ul><p><a href="${g.path}">Read ${escapeHtml(g.shortTitle)}</a></p></article>`,
    )
    .join("");
  return `<main><nav aria-label="Breadcrumb"><a href="https://luxury.matchrv.com/">MatchRV Luxury</a> › <span>${escapeHtml(
    title,
  )}</span></nav><h1>${escapeHtml(title)}</h1><p>${escapeHtml(
    description,
  )}</p><p>Practical, manufacturer-independent research prepared by MatchRV founder Jonathan Kitchel for buyers evaluating flagship Class A diesel pushers and completed Prevost motorcoach conversions.</p><section aria-label="Guide directory">${cards}</section>${renderFaqSectionHtml(
    HOME_FAQS,
  )}${renderLuxuryInternalNavHtml()}</main>`;
}

function renderCollectionBodyHtml(
  title: string,
  col: LuxuryCollectionDetail,
  liveData: ReturnType<typeof loadCollectionEntries>,
): string {
  const overviewHtml = col.overview.map((p) => `<p>${escapeHtml(p)}</p>`).join("");
  const highlightsHtml = `<ul>${col.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join("")}</ul>`;
  const countLine =
    liveData.total > 0
      ? `<p><strong>Live verified availability:</strong> ${liveData.total.toLocaleString("en-US")} verified ${escapeHtml(
          col.label,
        )} active now${
          liveData.minPrice != null && liveData.maxPrice != null
            ? ` (disclosed asking prices from ${fmtUsd(liveData.minPrice)} to ${fmtUsd(liveData.maxPrice)})`
            : ""
        }.</p>`
      : `<p>We never pad collections with sold portfolio builds or unverified listings. Request a personal coach search or join the <a href="/luxury-registry">Luxury Registry</a> for opt-in availability alerts.</p>`;

  const cardsHtml =
    liveData.sample.length > 0
      ? `<section aria-label="Verified coaches"><h2>Verified ${escapeHtml(col.label)} Available Now</h2><ul>${liveData.sample
          .map((e) => {
            const u = e.unit;
            const slug = encodeURI(publicListingId(u.id));
            const coachName = cleanCoachTitle(e);
            const price = publishedPrice(u);
            const priceLabel =
              price != null && price > 0 && !e.decision.isPriceOnRequest ? fmtUsd(price) : "Price on request";
            const place = [u.dealer?.city, u.dealer?.state].filter(Boolean).join(", ");
            const specs = [
              e.decision.chassisPlatform,
              u.slideouts?.value ? `${u.slideouts.value} slides` : null,
              u.lengthFt?.value ? `${Math.round(u.lengthFt.value)} ft` : null,
              u.condition === "new" ? "New" : u.condition === "used" ? "Pre-owned" : null,
            ]
              .filter(Boolean)
              .join(" · ");
            return `<li><a href="https://luxury.matchrv.com/listing/${slug}">${escapeHtml(
              coachName,
            )}</a> — ${escapeHtml(priceLabel)}${specs ? ` (${escapeHtml(specs)})` : ""}${
              place ? ` — ${escapeHtml(place)}` : ""
            }</li>`;
          })
          .join("")}</ul><p><a href="${escapeHtml(col.catalogHref)}">Filter full ${escapeHtml(
          col.label,
        )} catalog</a></p></section>`
      : "";

  return `<main><nav aria-label="Breadcrumb"><a href="https://luxury.matchrv.com/">MatchRV Luxury</a> › <span>${escapeHtml(
    title,
  )}</span></nav><p>${escapeHtml(col.eyebrow)}</p><h1>${escapeHtml(title)}</h1><p>${escapeHtml(
    col.description,
  )}</p>${countLine}<section><h2>What Buyers Should Know</h2>${overviewHtml}${highlightsHtml}<p><a href="/#find-my-coach">Start my coach search</a> · <a href="${escapeHtml(
    col.guideHref,
  )}">${escapeHtml(col.guideLabel)}</a> · <a href="/factory-order">Factory Order Concierge</a></p></section>${cardsHtml}${renderFaqSectionHtml(
    col.faqs,
  )}${renderLuxuryInternalNavHtml()}</main>`;
}

function renderServiceBodyHtml(svc: LuxuryServiceDetail): string {
  const stepsHtml = svc.steps
    .map((s) => `<section><h2>${escapeHtml(s.heading)}</h2><p>${escapeHtml(s.body)}</p></section>`)
    .join("");
  const standardsHtml = `<section><h2>Eligibility &amp; Privacy Standards</h2><ul>${svc.standards
    .map((st) => `<li>${escapeHtml(st)}</li>`)
    .join("")}</ul></section>`;
  return `<main><nav aria-label="Breadcrumb"><a href="https://luxury.matchrv.com/">MatchRV Luxury</a> › <span>${escapeHtml(
    svc.title,
  )}</span></nav><h1>${escapeHtml(svc.title)}</h1><p>${escapeHtml(svc.description)}</p><p>${escapeHtml(
    svc.intro,
  )}</p>${stepsHtml}${standardsHtml}${renderFaqSectionHtml(svc.faqs)}${renderLuxuryInternalNavHtml()}</main>`;
}

export function renderLuxuryServicePage(html: string, path: string): string {
  const [title, description] = LUXURY_SERVICE_PAGES[path]!;
  const canonical = "https://luxury.matchrv.com" + path;
  const t = escapeHtml(title + " | MatchRV Luxury");
  const d = escapeHtml(description);
  const isGuideArticle = path.startsWith("/luxury-guides/");
  const isCollection = COLLECTION_PATHS.has(path);
  const guide = LUXURY_GUIDES_DATA[path];
  const collection = LUXURY_COLLECTIONS[path];
  const service = LUXURY_SERVICES_DATA[path];
  const liveCollection = collection ? loadCollectionEntries(collection, 12) : null;

  const breadcrumbItems = isGuideArticle
    ? [
        { "@type": "ListItem", position: 1, name: "MatchRV Luxury", item: LUXURY_CANONICAL },
        { "@type": "ListItem", position: 2, name: "Buyer Guides", item: `${LUXURY_CANONICAL}luxury-guides` },
        { "@type": "ListItem", position: 3, name: title, item: canonical },
      ]
    : [
        { "@type": "ListItem", position: 1, name: "MatchRV Luxury", item: LUXURY_CANONICAL },
        { "@type": "ListItem", position: 2, name: title, item: canonical },
      ];

  const primaryNode: Record<string, unknown> = isGuideArticle
    ? {
        "@type": "Article",
        headline: title,
        description,
        mainEntityOfPage: canonical,
        author: { "@type": "Person", name: "Jonathan Kitchel" },
        publisher: { "@type": "Organization", name: "MatchRV Luxury", url: LUXURY_CANONICAL },
      }
    : {
        "@type": isCollection ? "CollectionPage" : "WebPage",
        name: title,
        description,
        url: canonical,
      };

  const pageFaqs: LuxuryFaq[] = guide?.faqs ?? collection?.faqs ?? service?.faqs ?? HOME_FAQS;
  const itemListNode =
    collection && liveCollection && liveCollection.sample.length > 0
      ? {
          "@type": "ItemList",
          name: title,
          numberOfItems: liveCollection.sample.length,
          itemListElement: liveCollection.sample.map((e, idx) => {
            const u = e.unit;
            const price = publishedPrice(u);
            return {
              "@type": "ListItem",
              position: idx + 1,
              item: {
                "@type": "Vehicle",
                name: cleanCoachTitle(e),
                brand: { "@type": "Brand", name: e.decision.conversionBuilder ?? e.decision.displayMake ?? u.make },
                model: e.decision.displayModel ?? u.model,
                vehicleModelDate: String(u.year),
                url: `https://luxury.matchrv.com/listing/${encodeURI(publicListingId(u.id))}`,
                ...(price != null && price > 0 && !e.decision.isPriceOnRequest
                  ? { offers: { "@type": "Offer", priceCurrency: "USD", price: Math.round(price) } }
                  : {}),
              },
            };
          }),
        }
      : null;

  const ssrGraph = safeJsonLd({
    "@context": "https://schema.org",
    "@graph": [
      primaryNode,
      {
        "@type": "BreadcrumbList",
        itemListElement: breadcrumbItems,
      },
      ...(pageFaqs.length > 0 ? [faqJsonLdNode(pageFaqs)] : []),
      ...(itemListNode ? [itemListNode] : []),
    ],
  });

  const bodyHtml = guide
    ? renderGuideArticleBodyHtml(title, guide)
    : path === "/luxury-guides"
      ? renderGuidesHubBodyHtml(title, description)
      : collection && liveCollection
        ? renderCollectionBodyHtml(title, collection, liveCollection)
        : service
          ? renderServiceBodyHtml(service)
          : `<main><nav><a href="https://luxury.matchrv.com/">MatchRV Luxury</a></nav><h1>${escapeHtml(
              title,
            )}</h1><p>${d}</p>${renderLuxuryInternalNavHtml()}</main>`;

  const tags = [
    `<title>${t}</title>`,
    `<meta name="description" content="${d}">`,
    `<link rel="canonical" href="${canonical}">`,
    `<meta property="og:type" content="${isGuideArticle ? "article" : "website"}">`,
    '<meta property="og:site_name" content="MatchRV Luxury">',
    `<meta property="og:title" content="${t}">`,
    `<meta property="og:description" content="${d}">`,
    `<meta property="og:url" content="${canonical}">`,
    `<meta property="og:image" content="${IMAGE}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${t}">`,
    `<meta name="twitter:description" content="${d}">`,
    `<meta name="twitter:image" content="${IMAGE}">`,
    `<script type="application/ld+json" id="matchrv-luxury-ssr-jsonld">${ssrGraph}</script>`,
  ].join("\n");

  return stripLuxuryShellHead(html, true)
    .replace(/<\/head>/i, `${tags}\n</head>`)
    .replace(/<div id="root"><\/div>/i, `<div id="root">${bodyHtml}</div>`);
}

export function renderLuxuryNotFoundPage(html: string, surface: "luxury" | "newmar" = "luxury"): string {
  const isNewmar = surface === "newmar";
  const siteName = isNewmar ? "MatchRV Newmar" : "MatchRV Luxury";
  const homeUrl = isNewmar ? "https://newmar.matchrv.com/" : LUXURY_CANONICAL;
  const tags = [
    `<title>Page not found | ${siteName}</title>`,
    '<meta name="robots" content="noindex, follow">',
    `<meta name="description" content="The requested page could not be found on ${siteName}.">`,
  ].join("\n");
  const body = isNewmar
    ? `<main><h1>Page not found</h1><p>This page does not exist on MatchRV Newmar.</p><p><a href="${homeUrl}">Browse verified Newmar motorhomes</a></p></main>`
    : `<main><h1>Page not found</h1><p>This page does not exist on MatchRV Luxury.</p><p><a href="${homeUrl}">Browse verified luxury motorcoaches</a> · <a href="/prevost">Prevost Conversions</a> · <a href="/luxury-guides">Luxury Buyer Guides</a></p>${renderLuxuryInternalNavHtml()}</main>`;

  return stripLuxuryShellHead(html, true)
    .replace(/<\/head>/i, `${tags}\n</head>`)
    .replace(/<div id="root"><\/div>/i, `<div id="root">${body}</div>`);
}

function liveLuxuryStatsSummary(): { countLine: string; updatedLine: string } {
  try {
    const pool = getLuxuryCatalogPool();
    const active = pool.entries.filter((e) => e.unit.status !== "removed" && e.unit.status !== "sold");
    const prevostCount = active.filter((e) => e.decision.isPrevostConversion).length;
    const builtDay = /^\d{4}-\d{2}-\d{2}/.test(pool.snapshotVersion) ? pool.snapshotVersion.slice(0, 10) : null;
    if (active.length === 0) {
      return {
        countLine: "Live verified inventory count is refreshed continuously from active dealer and Prevost converter feeds.",
        updatedLine: builtDay ? `Snapshot updated: ${builtDay}.` : "",
      };
    }
    return {
      countLine: `Currently serving ${active.length.toLocaleString("en-US")} verified Class A diesel pushers and completed luxury bus conversions (including ${prevostCount.toLocaleString("en-US")} completed Prevost conversions).`,
      updatedLine: builtDay ? `Inventory snapshot date: ${builtDay} (converter feeds re-sync every 6 hours).` : "",
    };
  } catch {
    return {
      countLine: "Live verified inventory count is refreshed continuously from active dealer and Prevost converter feeds.",
      updatedLine: "",
    };
  }
}

export function renderLuxuryLlmsTxt(): string {
  const stats = liveLuxuryStatsSummary();
  const collectionLines = Object.values(LUXURY_COLLECTIONS)
    .map((c) => `- [${c.headline}](https://luxury.matchrv.com${c.path}): ${c.description}`)
    .join("\n");
  const guideLines = Object.values(LUXURY_GUIDES_DATA)
    .map((g) => `- [${g.headline}](https://luxury.matchrv.com${g.path}): ${g.description}`)
    .join("\n");
  const serviceLines = Object.values(LUXURY_SERVICES_DATA)
    .map((s) => `- [${s.title}](https://luxury.matchrv.com${s.path}): ${s.description}`)
    .join("\n");

  return `# MatchRV Luxury

> MatchRV Luxury (https://luxury.matchrv.com/) is an independent luxury motorcoach marketplace and personal search concierge dedicated exclusively to verified Class A diesel pushers and completed luxury bus conversions (including Prevost H3-45 and X3-45 conversions and Newell Coach custom motorcoaches).

${stats.countLine}${stats.updatedLine ? ` ${stats.updatedLine}` : ""}

## Strict Eligibility & Integrity Rules

- **Included**: Verified Class A diesel pushers (Tiffin, Newmar, Foretravel, Entegra Coach, American Coach, Country Coach, Monaco, Beaver), Newell Coach custom motorcoaches, and completed luxury bus conversions (Marathon Coach, Liberty Coach, Millennium Luxury Coaches, LOKI Coach, Featherlite Coaches, Emerald Luxury Coaches) with usable exterior photography.
- **Strictly Excluded**: Class B camper vans, Class B+/C/Super C motorhomes, gas Class A motorhomes, travel trailers, fifth wheels, toy haulers, car/horse/stacker trailers, bare Prevost shells, commercial passenger buses, sold portfolio coaches, and photoless listings.
- **Fact Integrity**: MatchRV never fabricates specs, mileage, slide counts, or prices. Undisclosed converter builds are marked \`priceOnRequest\` alongside verified live price ranges from the same builder when available.
- **Founder & Concierge**: Built by Jonathan Kitchel. MatchRV is independent and not affiliated with any manufacturer or converter. Buyer contact details are never shared with dealers or builders without explicit consent.

## Dedicated Luxury Concierge MCP Server

- **Endpoint**: \`https://luxury.matchrv.com/mcp/luxury\` (Streamable HTTP, stateless, no sign-in or API key required)
- **Server Name**: \`matchrv-luxury-concierge\` (version \`1.0.0\`, MCP protocol \`2025-06-18\`)
- **Headers**: \`Content-Type: application/json\` and \`Accept: application/json, text/event-stream\`
- **Read-Only Tools**:
  - \`search_luxury_coaches\`: Search verified MatchRV Luxury inventory by \`make\`, \`model\`, \`price_min_usd\`, \`price_max_usd\`, \`year_min\`, \`year_max\`, \`slides\`, \`condition\` (\`new\` | \`used\`), \`q\`, \`sort\`, \`limit\`, and \`offset\`.
  - \`get_luxury_coach\`: Fetch verified specifications, gallery URLs, pricing context, and provenance for one eligible luxury coach by \`unit_id\`.
  - \`compare_luxury_coaches\`: Compare 2 to 4 eligible luxury motorcoaches side by side using verified catalog facts only.
  - \`luxury_concierge_guide\`: Answer flagship comparison questions, Prevost chassis vs. converter build questions, factory-order planning, Private Collection selling, or Luxury Registry enrollment.

## Markdown & Full Context Endpoints

- [Full Luxury Reference](/llms-full.txt): Complete Markdown reference containing all buyer guides, builder comparison matrices, collection overviews, and concierge workflows (\`https://luxury.matchrv.com/llms-full.txt\`).
- Append \`.md\` or send \`Accept: text/markdown\` on any core Luxury collection, buyer guide, service page, or \`/listing/{id}.md\` URL for clean agent-ready Markdown.

## Brand & Prevost Converter Collections

${collectionLines}

## Independent Luxury Motorcoach Buyer Guides

- [All Luxury Motorcoach Buyer Guides](https://luxury.matchrv.com/luxury-guides): Overview of independent Prevost, ownership-cost, and pre-purchase inspection research.
${guideLines}

## Concierge & Private Collection Services

${serviceLines}
`;
}

function guideToMarkdown(g: LuxuryGuideDetail): string {
  const sections = g.sections
    .map((s) => {
      const paras = s.body.join("\n\n");
      const bullets = s.bullets?.length ? "\n\n" + s.bullets.map((b) => `- ${b}`).join("\n") : "";
      return `### ${s.heading}\n\n${paras}${bullets}`;
    })
    .join("\n\n");
  const table =
    g.comparisonHeaders && g.comparisonRows
      ? `\n\n### Side-by-Side Comparison\n\n| ${g.comparisonHeaders.join(" | ")} |\n| --- | --- | --- | --- |\n` +
        g.comparisonRows.map((r) => `| ${r.topic} | ${r.colA} | ${r.colB} | ${r.colC} |`).join("\n")
      : "";
  const faqs =
    "\n\n### Frequently Asked Questions\n\n" +
    g.faqs.map((f) => `**${f.question}**\n${f.answer}`).join("\n\n");
  return `## ${g.headline}\n\nCanonical: https://luxury.matchrv.com${g.path}\n\n${g.description}\n\n${sections}${table}${faqs}`;
}

export function renderLuxuryLlmsFullTxt(): string {
  const guidesMd = Object.values(LUXURY_GUIDES_DATA).map(guideToMarkdown).join("\n\n---\n\n");
  const collectionsMd = Object.values(LUXURY_COLLECTIONS)
    .map((c) => {
      const live = loadCollectionEntries(c, 8);
      const liveLine =
        live.total > 0
          ? `Live verified units: ${live.total.toLocaleString("en-US")}${
              live.minPrice != null && live.maxPrice != null
                ? ` (disclosed pricing ${fmtUsd(live.minPrice)} to ${fmtUsd(live.maxPrice)})`
                : ""
            }.`
          : "Live verified inventory updates every 6 hours.";
      const sample =
        live.sample.length > 0
          ? "\n\nSample active listings:\n" +
            live.sample
              .map((e) => {
                const p = publishedPrice(e.unit);
                const priceText = p != null && p > 0 && !e.decision.isPriceOnRequest ? fmtUsd(p) : "Price on request";
                return `- [${cleanCoachTitle(e)}](https://luxury.matchrv.com/listing/${encodeURI(
                  publicListingId(e.unit.id),
                )}) — ${priceText}`;
              })
              .join("\n")
          : "";
      return `### ${c.headline} (https://luxury.matchrv.com${c.path})\n\n${c.overview.join("\n\n")}\n\n${c.highlights
        .map((h) => `- ${h}`)
        .join("\n")}\n\n${liveLine}${sample}`;
    })
    .join("\n\n");

  return `${renderLuxuryLlmsTxt()}\n---\n\n# Complete Buyer Guides\n\n${guidesMd}\n\n---\n\n# Collection Reference\n\n${collectionsMd}\n`;
}

export function renderLuxuryMarkdown(rawPath: string): { body: string; canonical: string } | null {
  const normalized = rawPath.replace(/\/+$/, "") || "/";
  const path = normalized.endsWith(".md") ? normalized.slice(0, -3) || "/" : normalized;
  const target = path === "/index" ? "/" : path;

  if (target === "/") {
    return { body: renderLuxuryLlmsTxt(), canonical: LUXURY_CANONICAL };
  }
  if (target === "/luxury-guides") {
    const body =
      `# Luxury Motorcoach Buyer Guides — MatchRV Luxury\n\nCanonical: https://luxury.matchrv.com/luxury-guides\n\n` +
      Object.values(LUXURY_GUIDES_DATA).map(guideToMarkdown).join("\n\n---\n\n") +
      "\n";
    return { body, canonical: "https://luxury.matchrv.com/luxury-guides" };
  }
  const guide = LUXURY_GUIDES_DATA[target];
  if (guide) {
    return {
      body: `# ${guide.headline}\n\nCanonical: https://luxury.matchrv.com${guide.path}\n\n${guideToMarkdown(guide)}\n`,
      canonical: `https://luxury.matchrv.com${guide.path}`,
    };
  }
  const col = LUXURY_COLLECTIONS[target];
  if (col) {
    const live = loadCollectionEntries(col, 15);
    const unitsMd =
      live.sample.length > 0
        ? `\n## Active Verified Coaches (${live.total.toLocaleString("en-US")} total)\n\n` +
          live.sample
            .map((e) => {
              const p = publishedPrice(e.unit);
              const priceText = p != null && p > 0 && !e.decision.isPriceOnRequest ? fmtUsd(p) : "Price on request";
              const place = [e.unit.dealer?.city, e.unit.dealer?.state].filter(Boolean).join(", ");
              return `- [${cleanCoachTitle(e)}](https://luxury.matchrv.com/listing/${encodeURI(
                publicListingId(e.unit.id),
              )}) — ${priceText}${place ? ` (${place})` : ""}`;
            })
            .join("\n") +
          "\n"
        : "";
    const faqsMd =
      "\n## Frequently Asked Questions\n\n" +
      col.faqs.map((f) => `**${f.question}**\n${f.answer}`).join("\n\n") +
      "\n";
    return {
      body: `# ${col.headline}\n\nCanonical: https://luxury.matchrv.com${col.path}\n\n${col.description}\n\n${col.overview.join(
        "\n\n",
      )}\n\n${col.highlights.map((h) => `- ${h}`).join("\n")}\n${unitsMd}${faqsMd}`,
      canonical: `https://luxury.matchrv.com${col.path}`,
    };
  }
  const svc = LUXURY_SERVICES_DATA[target];
  if (svc) {
    const stepsMd = svc.steps.map((s) => `## ${s.heading}\n\n${s.body}`).join("\n\n");
    const stdMd = "## Standards\n\n" + svc.standards.map((st) => `- ${st}`).join("\n");
    const faqsMd =
      "## Frequently Asked Questions\n\n" + svc.faqs.map((f) => `**${f.question}**\n${f.answer}`).join("\n\n");
    return {
      body: `# ${svc.title} — MatchRV Luxury\n\nCanonical: https://luxury.matchrv.com${svc.path}\n\n${svc.description}\n\n${svc.intro}\n\n${stepsMd}\n\n${stdMd}\n\n${faqsMd}\n`,
      canonical: `https://luxury.matchrv.com${svc.path}`,
    };
  }
  return null;
}
