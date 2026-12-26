/**
 * Shopper question pages. Add a guide by appending to SHOPPER_GUIDES.
 * Copy is static. Live counts, prices and listing links come from the snapshot.
 */

export interface GuideFaq {
  q: string;
  a: string;
}

export interface TowSource {
  vehicle: string;
  years: string;
  maxLbs: number;
  minLbs?: number;
  sourceName: string;
  sourceUrl: string;
  note: string;
}

export type GuideFilter =
  | { kind: "type_price"; rvType: string; maxPrice: number }
  | { kind: "types"; rvTypes: string[] }
  | { kind: "bunkhouse" }
  | { kind: "couples" }
  | { kind: "tow"; vehicleQuery: string; maxLbs: number }
  | { kind: "all_priced" };

export interface ShopperGuide {
  slug: string;
  title: string;
  description: string;
  question: string;
  answer: string;
  filter: GuideFilter;
  hubLinks: Array<{ href: string; label: string }>;
  faqs: GuideFaq[];
  towSources?: TowSource[];
}

export const TOW_CAVEAT =
  "Tow ratings vary by cab, bed, engine, axle and package. Check the door-jamb sticker and owner's manual on the exact vehicle you will drive. Payload often runs out before the tow rating does. This is planning guidance, not a safety determination.";

export const SHOPPER_GUIDES: ShopperGuide[] = [
  {
    slug: "best-travel-trailers-under-30000",
    title: "Best travel trailers under $30,000",
    description: "Travel trailers listed at or under $30,000 from live dealer inventory, with counts, price range and listing links.",
    question: "What are the best travel trailers under $30K?",
    answer:
      "The best travel trailer under $30,000 is a unit whose asking price, length, weight and sleeping layout fit how you camp and what you tow. MatchRV does not rank one floorplan as best for everyone. Below are travel trailers dealers currently list at or under $30,000, with the live count and price range from this inventory snapshot.",
    filter: { kind: "type_price", rvType: "travel_trailer", maxPrice: 30_000 },
    hubLinks: [
      { href: "/travel-trailers-for-sale", label: "Travel trailers for sale" },
      { href: "/rvs", label: "RVs by state" },
    ],
    faqs: [
      { q: "Can I find a new travel trailer under $30,000?", a: "Some new travel trailers are listed under $30,000. Many units in this range are used. Check the listing condition and confirm the price with the dealer." },
      { q: "Does under $30,000 include tax and fees?", a: "No. MatchRV shows the dealer's asking price. Tax, title, freight and dealer fees are extra and vary by state and dealership." },
      { q: "Should I check tow weight on a cheap trailer?", a: "Yes. A lower price does not mean a lighter trailer. Compare GVWR or dry weight with your vehicle's door-jamb sticker before you buy." },
    ],
  },
  {
    slug: "best-travel-trailers-under-20000",
    title: "Best travel trailers under $20,000",
    description: "Travel trailers listed at or under $20,000 from live dealer inventory, with counts, price range and listing links.",
    question: "What are the best travel trailers under $20K?",
    answer:
      "Travel trailers under $20,000 are usually older or smaller units. The right one is the listing whose price, weight and layout fit your trip and tow vehicle. MatchRV lists current dealer units at or under $20,000 from this snapshot; it does not pick a single winner.",
    filter: { kind: "type_price", rvType: "travel_trailer", maxPrice: 20_000 },
    hubLinks: [
      { href: "/travel-trailers-for-sale", label: "Travel trailers for sale" },
      { href: "/guides/best-travel-trailers-under-30000", label: "Travel trailers under $30K" },
    ],
    faqs: [
      { q: "Are travel trailers under $20,000 usually used?", a: "Most listings in this price range are used. Read the year, condition and photos, and ask the dealer about leaks, tires and the roof." },
      { q: "What should I inspect on a budget trailer?", a: "Ask about water damage, tire age, brake condition, appliance operation and whether the listed weight matches the trailer's sticker." },
    ],
  },
  {
    slug: "what-can-a-toyota-tacoma-tow",
    title: "What can a Toyota Tacoma tow?",
    description: "Toyota's published Tacoma tow ratings and travel trailers in current inventory whose listed weight fits those ratings.",
    question: "What can a Toyota Tacoma tow?",
    answer:
      "Toyota publishes a maximum Tacoma towing capacity of 6,500 lbs. Toyota's 2024 Tacoma brochure lists 3,500 lbs on SR grades and 6,500 lbs on SR5 and TRD PreRunner. A Tacoma can tow a light trailer within the rating on your door-jamb sticker. It is a poor match for most fifth wheels and heavy travel trailers.",
    filter: { kind: "tow", vehicleQuery: "Toyota Tacoma", maxLbs: 6500 },
    hubLinks: [
      { href: "/tow-guide", label: "Tow fit guide" },
      { href: "/guides/what-can-a-half-ton-truck-tow", label: "What a half-ton truck can tow" },
    ],
    towSources: [
      {
        vehicle: "Toyota Tacoma",
        years: "2024–2026",
        maxLbs: 6500,
        minLbs: 3500,
        sourceName: "Toyota USA Newsroom, 2026 Tacoma; 2024 Toyota Tacoma brochure",
        sourceUrl: "https://www.toyota.com/content/dam/toyota/brochures/pdf/2024/tacoma%5Febrochure.pdf",
        note: "Toyota's 2026 Tacoma newsroom lists a maximum towing capacity of 6,500 lbs. The 2024 Tacoma brochure lists 3,500 lbs on SR grades and 6,500 lbs on SR5 and TRD PreRunner. Also see https://pressroom.toyota.com/the-2026-toyota-tacoma-adventure-awaits/.",
      },
    ],
    faqs: [
      { q: "Can a Tacoma tow a travel trailer?", a: "A Tacoma can tow a light travel trailer when the trailer's loaded weight is within the rating on that truck's door-jamb sticker. Many travel trailers are heavier than 6,500 lbs GVWR." },
      { q: "Can a Tacoma tow a fifth wheel?", a: "Most fifth wheels are heavier than a Tacoma's published maximum, and a fifth wheel needs a bed-mounted hitch. Check the sticker; do not assume a Tacoma can pull one." },
    ],
  },
  {
    slug: "what-can-a-ford-f-150-tow",
    title: "What can a Ford F-150 tow?",
    description: "Ford's published F-150 tow ratings and towable RVs in current inventory whose listed weight fits those ratings.",
    question: "What can a Ford F-150 tow?",
    answer:
      "Ford publishes a maximum available F-150 towing capacity of 13,500 lbs when the truck is properly equipped. Other F-150 configurations are rated lower, including about 8,200–8,400 lbs on some engines. Use the rating on your door-jamb sticker, not the brochure maximum.",
    filter: { kind: "tow", vehicleQuery: "Ford F-150", maxLbs: 13500 },
    hubLinks: [
      { href: "/tow-guide", label: "Tow fit guide" },
      { href: "/guides/what-can-a-half-ton-truck-tow", label: "What a half-ton truck can tow" },
    ],
    towSources: [
      {
        vehicle: "Ford F-150",
        years: "2026",
        maxLbs: 13500,
        sourceName: "2026 Ford F-150 Towing Guide",
        sourceUrl: "https://www.ford.com/content/dam/brand_ford/en_us/brand/towing/pdf/2026-Ford-F150-Towing-Guide-v4.pdf",
        note: "Ford lists available max towing of 13,500 lbs on a properly equipped 3.5L EcoBoost with Tow/Haul Package and Max Tow Axle. Other engines are lower, including 8,400 lbs on the 2.7L EcoBoost and 8,200 lbs on the Raptor.",
      },
    ],
    faqs: [
      { q: "Can every F-150 tow 13,500 lbs?", a: "No. 13,500 lbs is the maximum available rating on a properly equipped truck. Cab, engine, axle and packages change the rating. Read the door-jamb sticker." },
      { q: "Can an F-150 tow a fifth wheel?", a: "Some properly equipped F-150s can tow a lighter fifth wheel within the truck's rating and payload. Many fifth wheels exceed a half-ton rating. Check pin weight and payload as well as tow rating." },
    ],
  },
  {
    slug: "what-can-a-half-ton-truck-tow",
    title: "What can a half-ton truck tow?",
    description: "Published maximum tow ratings for current half-ton pickups and towable RVs in inventory that fit those ratings.",
    question: "What can a half-ton truck tow?",
    answer:
      "A half-ton pickup's tow rating depends on the exact truck. Manufacturer maximums for recent models include 13,500 lbs for a properly equipped Ford F-150, 13,300 lbs for a properly equipped Chevrolet Silverado 1500, and 11,610 lbs for a 2026 Ram 1500. Many half-ton trucks are rated well below those maxima. Check the door-jamb sticker.",
    filter: { kind: "tow", vehicleQuery: "Ford F-150", maxLbs: 11610 },
    hubLinks: [
      { href: "/tow-guide", label: "Tow fit guide" },
      { href: "/guides/what-can-a-ford-f-150-tow", label: "What an F-150 can tow" },
      { href: "/guides/what-can-a-toyota-tacoma-tow", label: "What a Tacoma can tow" },
    ],
    towSources: [
      {
        vehicle: "Ford F-150",
        years: "2026",
        maxLbs: 13500,
        sourceName: "2026 Ford F-150 Towing Guide",
        sourceUrl: "https://www.ford.com/content/dam/brand_ford/en_us/brand/towing/pdf/2026-Ford-F150-Towing-Guide-v4.pdf",
        note: "Maximum available 13,500 lbs when properly equipped.",
      },
      {
        vehicle: "Chevrolet Silverado 1500",
        years: "2025",
        maxLbs: 13300,
        sourceName: "2025 Chevrolet Trailering Guide",
        sourceUrl: "https://www.chevrolet.com/content/dam/chevrolet/na/us/english/index/vehicle-groups/trailering-and-towing/trucks/06-pdfs/CH-CAT-GEN-TRBRND020_2025%20Chevrolet%20Trailering%20Guide.pdf",
        note: "Chevrolet lists up to 13,300 lbs conventional towing on certain Silverado 1500 configurations with the Max Trailering Package.",
      },
      {
        vehicle: "Ram 1500",
        years: "2026",
        maxLbs: 11610,
        sourceName: "2026 Ram 1500 product page and Payload & Towing guide",
        sourceUrl: "https://www.ramtrucks.com/ram-1500.html",
        note: "Ram lists maximum available towing capacity of 11,610 lbs for the 2026 Ram 1500.",
      },
    ],
    faqs: [
      { q: "Is every half-ton truck rated the same?", a: "No. Half-ton is a class name, not a tow rating. Two trucks with the same badge can have different ratings. Use the sticker on the truck you will drive." },
      { q: "Should I shop by the brochure maximum?", a: "No. Shop by the rating and payload of your truck, then leave a margin for cargo, passengers and hitch weight." },
    ],
  },
  {
    slug: "class-a-vs-fifth-wheel-full-time",
    title: "Class A vs fifth wheel for full-time living",
    description: "How a Class A motorhome and a fifth wheel differ for full-time living, with live inventory counts and price ranges.",
    question: "Class A vs fifth wheel for full-time living?",
    answer:
      "A Class A is a motorhome you drive. A fifth wheel is a trailer that needs a pickup with a bed hitch. For full-time living, choose a Class A if you want to move without hitching and can park a long coach. Choose a fifth wheel if you already have a capable truck and want a lower asking price for similar living space. Confirm storage, tank sizes and insulation on the exact unit.",
    filter: { kind: "types", rvTypes: ["class_a", "fifth_wheel"] },
    hubLinks: [
      { href: "/class-a-rvs-for-sale", label: "Class A motorhomes for sale" },
      { href: "/fifth-wheels-for-sale", label: "Fifth wheels for sale" },
    ],
    faqs: [
      { q: "Which is cheaper to buy for full-time living?", a: "Fifth wheels usually list for less than Class A motorhomes of similar size. The truck is an extra cost if you do not already own one that can tow the fifth wheel." },
      { q: "Which is easier to live in day to day?", a: "A Class A lets you drive away without hitching. A fifth wheel leaves the truck free for errands once you are parked. Campsite length limits affect both." },
    ],
  },
  {
    slug: "class-b-vs-class-c",
    title: "Class B vs Class C",
    description: "Class B camper vans vs Class C motorhomes, with live inventory counts, price ranges and listing links.",
    question: "What is the difference between a Class B and a Class C?",
    answer:
      "A Class B is a camper van: smaller, easier to park, and usually sleeps fewer people. A Class C is a motorhome built on a cutaway van or truck chassis, with a cab-over bunk and more living space. Choose a Class B for two people and tight campsites. Choose a Class C when you need more beds and storage.",
    filter: { kind: "types", rvTypes: ["class_b", "class_c"] },
    hubLinks: [
      { href: "/class-b-rvs-for-sale", label: "Class B camper vans for sale" },
      { href: "/class-c-rvs-for-sale", label: "Class C motorhomes for sale" },
    ],
    faqs: [
      { q: "Which is easier to drive?", a: "A Class B drives more like a large van. A Class C is taller and longer, with a cab-over area. Test-drive the exact unit." },
      { q: "Which costs less?", a: "Asking prices vary by year and condition. Compare live listings below rather than a single average." },
    ],
  },
  {
    slug: "best-bunkhouse-travel-trailers-for-families",
    title: "Best bunkhouse travel trailers for families",
    description: "Bunkhouse travel trailers in live dealer inventory, with counts, price range and listing links.",
    question: "What are the best bunkhouse travel trailers for families?",
    answer:
      "A bunkhouse travel trailer has extra beds, usually stacked bunks, so kids can sleep apart from the main bed. The best one for a family is the listing that sleeps everyone, fits the tow vehicle, and has a layout you can live with on rain days. MatchRV lists current bunkhouse travel trailers from dealer inventory; it does not rank one model as best for every family.",
    filter: { kind: "bunkhouse" },
    hubLinks: [
      { href: "/travel-trailers-for-sale", label: "Travel trailers for sale" },
      { href: "/guides/best-rvs-for-couples", label: "Best RVs for couples" },
    ],
    faqs: [
      { q: "How do I know a trailer is a bunkhouse?", a: "Look for bunk, bunkhouse or BH in the model or floorplan, and confirm the bed layout in the photos. Sleep count alone does not prove bunks." },
      { q: "Do bunkhouses weigh more?", a: "Often yes, because of the extra room and beds. Check GVWR against your truck before you shop by floorplan." },
    ],
  },
  {
    slug: "best-rvs-for-couples",
    title: "Best RVs for couples",
    description: "Smaller RVs that sleep two to four, from live dealer inventory, with counts, price range and listing links.",
    question: "What are the best RVs for couples?",
    answer:
      "Couples usually want a shorter RV with a real bed, a usable kitchen and a bathroom, without unused bunks. Travel trailers, smaller fifth wheels, Class B vans and compact Class C motorhomes can all work. MatchRV lists current units that sleep two to four and are not bunkhouses. The right pick depends on whether you will tow or drive.",
    filter: { kind: "couples" },
    hubLinks: [
      { href: "/travel-trailers-for-sale", label: "Travel trailers for sale" },
      { href: "/class-b-rvs-for-sale", label: "Class B camper vans for sale" },
    ],
    faqs: [
      { q: "Is a Class B good for couples?", a: "A Class B can work well for two people who want to drive and park easily. Storage and bathroom size are the usual tradeoffs." },
      { q: "Do we need a bunkhouse?", a: "No. A bunkhouse adds length and weight. Couples usually do better with a simpler floorplan." },
    ],
  },
  {
    slug: "travel-trailer-vs-fifth-wheel",
    title: "Travel trailer vs fifth wheel",
    description: "Travel trailer vs fifth wheel: hitch, truck needs, living space, with live inventory counts and price ranges.",
    question: "Travel trailer or fifth wheel?",
    answer:
      "A travel trailer hitches to a bumper or weight-distribution hitch and can be towed by a wider range of vehicles. A fifth wheel sits over the truck bed on a pin hitch, usually tows more steadily, and needs a pickup. Fifth wheels often list higher and need a stronger truck. Compare live counts and prices below, then check tow fit for the exact trailer.",
    filter: { kind: "types", rvTypes: ["travel_trailer", "fifth_wheel"] },
    hubLinks: [
      { href: "/travel-trailers-for-sale", label: "Travel trailers for sale" },
      { href: "/fifth-wheels-for-sale", label: "Fifth wheels for sale" },
    ],
    faqs: [
      { q: "Which is easier to tow?", a: "Many drivers find a fifth wheel more stable because the hitch is over the rear axle. A travel trailer is easier to pair with more vehicles, including some SUVs, if the weight fits." },
      { q: "Which has more living space?", a: "Fifth wheels often have a raised front bedroom and more interior height. Travel trailers range from small couples' units to large bunkhouses. Compare the floorplan, not the type name alone." },
    ],
  },
  {
    slug: "how-much-does-an-rv-cost",
    title: "How much does an RV cost?",
    description: "Current asking-price ranges for travel trailers, fifth wheels and motorhomes from the live MatchRV inventory snapshot.",
    question: "How much does an RV cost?",
    answer:
      "RV asking prices vary widely by type, year and condition. MatchRV does not publish a single average as the price of an RV. The ranges below are the lowest and highest dealer asking prices in this inventory snapshot, plus live listing counts. Tax, fees, insurance, storage and a tow vehicle are extra.",
    filter: { kind: "all_priced" },
    hubLinks: [
      { href: "/rvs-for-sale", label: "All RVs for sale" },
      { href: "/guides/what-to-ask-an-rv-dealer-before-you-buy", label: "What to ask a dealer" },
    ],
    faqs: [
      { q: "Is the asking price the out-the-door price?", a: "No. Asking price is what the dealer lists. Tax, title, freight, prep and dealer fees can change the amount you pay." },
      { q: "Are used RVs always cheaper?", a: "Used units often list for less than new ones of the same type, but condition and equipment vary. Compare similar year, length and floorplan." },
    ],
  },
  {
    slug: "what-to-ask-an-rv-dealer-before-you-buy",
    title: "What to ask an RV dealer before you buy",
    description: "Plain questions to ask an RV dealer about price, fees, weight, title and inspection before you buy.",
    question: "What should I ask an RV dealer before I buy?",
    answer:
      "Ask for the out-the-door price in writing, the VIN or stock number, the GVWR and hitch weight, what fees are included, whether the title is clear, and whether you can inspect the roof, seals and appliances. MatchRV can send your questions to the dealer about a specific listing. The dealer sets the price and completes the sale.",
    filter: { kind: "all_priced" },
    hubLinks: [
      { href: "/shop", label: "Search RVs" },
      { href: "/guides/how-much-does-an-rv-cost", label: "How much does an RV cost" },
    ],
    faqs: [
      { q: "Should I ask for the out-the-door price?", a: "Yes. Ask which fees are included and get the total in writing before you travel to the lot." },
      { q: "Should I ask for the weight sticker numbers?", a: "Yes. Ask for GVWR, dry weight and hitch or pin weight, and compare them with your vehicle's door-jamb sticker." },
      { q: "Does MatchRV sell the RV?", a: "No. MatchRV is a shopping site. The dealership sells the RV, confirms availability and handles the paperwork." },
    ],
  },
];

export const SHOPPER_GUIDE_BY_SLUG = new Map(SHOPPER_GUIDES.map((g) => [g.slug, g]));
