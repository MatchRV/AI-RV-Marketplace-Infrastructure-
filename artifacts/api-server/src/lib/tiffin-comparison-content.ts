// DRAFT FOR REVIEW. Manufacturer specs describe selected model years/floorplans,
// not every vehicle in the live inventory. Do not use these as unit-level data.
export type GuideBrand = "Tiffin" | "Newmar";
export type GuideModel = { brand: GuideBrand; series: string; path: string };
type Source = { label: string; href: string };
type FAQ = { q: string; a: string };
type Specs = { heading: string; left: string; right: string; rows: [string, string, string][] };
type Comparison = {
  id: string; heading: string; summary: string;
  left: GuideModel; right: GuideModel; extra?: GuideModel;
  specs: Specs[]; decision: string[]; question: string;
  faq: FAQ[]; sources: Source[];
};
const t = (series: string, path: string): GuideModel => ({ brand: "Tiffin", series, path });
const n = (series: string, path: string): GuideModel => ({ brand: "Newmar", series, path: "/newmar/" + path });
export const comparisonTitle = "Tiffin vs. Newmar Motorhomes: Compare Models, Specs & RVs for Sale";
export const comparisonDescription = "Compare Tiffin Allegro Bus, Phaeton, Allegro RED, Open Road and Zephyr with Newmar Dutch Star, Ventana, Kountry Star, Northern Star, Bay Star and King Aire. See model-year examples and live dealer inventory.";
export const comparisonIntro = "Choosing between Tiffin and Newmar? Start with your budget, actual length limit, towing needs and how you travel. Neither brand is automatically better. The right coach is the one whose specific floorplan, chassis, equipment, condition and service support fit your needs. Below are same-model-year examples from manufacturer literature, plus dealer listings across years. Published ratings are not guarantees for an individual coach.";
export const comparisons: Comparison[] = [
  {
    id: "allegro-bus-vs-dutch-star",
    heading: "Tiffin Allegro Bus vs. Newmar Dutch Star",
    summary: "Two diesel pushers to shortlist for long-distance touring and extended stays. In 2025 the selected 40-foot-class coaches share a 450-hp rating, but the axle arrangement, weight ratings, fuel and holding tanks differ. Do not assume every Allegro Bus or Dutch Star has a tag axle.",
    left: t("Allegro Bus", "/allegro-bus"), right: n("Dutch Star", "dutch-star"),
    specs: [{
      heading: "2025: 40 IP vs. 4081 (Freightliner or Spartan)",
      left: "2025 Allegro Bus 40 IP", right: "2025 Dutch Star 4081",
      rows: [
        ["Approx. overall length", "41 ft", "40 ft 9 in"],
        ["Published engine power", "450 hp", "450 hp"],
        ["Tag axle", "No", "Yes"],
        ["GVWR / GCWR", "41,000 / 51,000 lb", "49,000 / 64,000 lb"],
        ["Fuel", "150 gal", "100 gal"],
        ["Fresh / gray / black water", "100 / 100 / 55 gal", "105 / 75 / 55 gal"],
        ["Rated hitch or combined-rating headroom at GVWR", "10,000-lb hitch rating", "15,000-lb GCWR minus GVWR; verify hitch"],
      ],
    }],
    decision: [
      "Consider the 40 IP if the layout works for you and the larger fuel and gray tanks are important. The specified 40 IP has no tag axle; the 2025 45 FP and 45 OPP do have tags and higher combined ratings.",
      "Consider the Dutch Star 4081 if a tag axle, a higher published gross vehicle weight rating or Newmar's adjustable Comfort Drive steering are priorities. These are reasons to test-drive, not proof of superior handling or cargo capacity.",
      "If you are shopping a 2026 Allegro Bus, check the 45 OPP build sheet: Tiffin lists a 605-hp option on that floorplan. Do not carry the 2025 450-hp specification forward automatically.",
    ],
    question: "Can you confirm the chassis, axle ratings, actual loaded weight, tow limits, service records and send a slides-in walkthrough?",
    faq: [{ q: "Is the Allegro Bus better than the Dutch Star?", a: "Neither wins universally. Compare the exact chassis, actual carrying capacity, closed-slide access, tank sizes and service support. Test-drive both when possible." }],
    sources: [
      {label:"Tiffin 2025 Allegro Bus specifications, February 2025 revision",href:"https://tiffinmotorhomes.com/wp-content/uploads/2024/02/MY25-BUS-Specifications_2.7.25.pdf#page=1"},
      {label:"Newmar 2025 Dutch Star brochure, floorplans and chassis ratings",href:"https://www.newmarcorp.com/content/dam/newmar/dealer-resources/dutch-star/2025/2025-dutch-star-brochure-final2-combo.pdf.coredownload.inline.pdf#page=20"},
      {label:"Newmar 2025 Dutch Star chassis ratings",href:"https://www.newmarcorp.com/content/dam/newmar/dealer-resources/dutch-star/2025/2025-dutch-star-brochure-final2-combo.pdf.coredownload.inline.pdf#page=22"},
      {label:"Newmar 2025 Dutch Star equipment",href:"https://www.newmarcorp.com/content/dam/newmar/dealer-resources/dutch-star/2025/2025-dutch-star-brochure-final2-combo.pdf.coredownload.inline.pdf#page=24"},
      {label:"Tiffin 2026 Allegro Bus specifications",href:"https://tiffinmotorhomes.com/wp-content/uploads/2024/10/MY26-BUS-Specifications_12.1.25.pdf#page=1"},
    ],
  },
  {
    id: "phaeton-vs-ventana",
    heading: "Tiffin Phaeton vs. Newmar Ventana",
    summary: "Both are diesel Class A shopping options, but the selected 2025 Phaeton has more published horsepower and the selected Ventana has a tag axle and higher combined weight rating. The Phaeton can also be cross-shopped against Dutch Star when budget, length and equipment align.",
    left: t("Phaeton", "/phaeton"), right: n("Ventana", "ventana"),
    specs: [{
      heading: "2025: 40 IH vs. 4037 (Spartan example)",
      left:"2025 Phaeton 40 IH", right:"2025 Ventana 4037",
      rows:[
        ["Approx. overall length","41 ft 4 in","40 ft 10 in"],
        ["Engine rating","450 hp / 1,250 lb-ft","400 hp / 1,250 lb-ft"],
        ["Tag axle","No","Yes"],
        ["GVWR / GCWR","39,660 / 49,660 lb","44,600 / 59,600 lb"],
        ["Fresh / gray / black water","100 / 100 / 55 gal","105 / 75 / 55 gal"],
        ["Published hitch or combined-rating headroom at GVWR","10,000-lb hitch rating","15,000-lb GCWR minus GVWR; verify hitch"],
      ],
    }],
    decision:[
      "The 40 IH is worth a look if the interior layout, larger gray tank and 450-hp rating matter to you. The 2025 Phaeton 44 OH has a tag axle, unlike the 40 IH. The 2025 37 BH chassis update also changed height and basement space, so verify clearance and storage on the actual coach.",
      "The 4037 is worth a look if its tag axle and published weight ratings suit your travel load. Newmar rates shorter 2025 Ventana floorplans at 380 hp and the 40- to 43-foot-class versions at 400 hp; do not apply one figure to all Ventanas.",
      "Compare both with the Dutch Star when shopping for 450 hp or a different chassis and floorplan. Price, seating, bed and bathroom access with slides retracted may decide the purchase more directly than model hierarchy.",
    ],
    question:"Please confirm actual exterior height, tag axle, chassis, carrying capacity, service history and whether the bathroom and bed are accessible with slides retracted.",
    faq:[{q:"Is a Phaeton equivalent to a Ventana or Dutch Star?",a:"There is no one-to-one equivalence. A 2025 Phaeton 40 IH has a 450-hp engine, while a 2025 Ventana 4037 is rated at 400 hp with a tag axle; the Dutch Star also has 450-hp configurations. Match floorplan, age, loaded weight and budget."}],
    sources:[
      {label:"Tiffin 2025 Phaeton revised specifications",href:"https://tiffinmotorhomes.com/wp-content/uploads/2024/02/MY25-Phaeton-Specifications-4.pdf#page=1"},
      {label:"Newmar 2025 Ventana engine and chassis configurations",href:"https://www.newmarcorp.com/content/dam/newmar/dealer-resources/ventana/2025/2025-ventana-brochure-final3-combo.pdf.coredownload.inline.pdf#page=3"},
      {label:"Newmar 2025 Ventana floorplans and tanks",href:"https://www.newmarcorp.com/content/dam/newmar/dealer-resources/ventana/2025/2025-ventana-brochure-final3-combo.pdf.coredownload.inline.pdf#page=18"},
      {label:"Newmar 2025 Ventana chassis ratings",href:"https://www.newmarcorp.com/content/dam/newmar/dealer-resources/ventana/2025/2025-ventana-brochure-final3-combo.pdf.coredownload.inline.pdf#page=20"},
    ],
  },
  {
    id:"open-road-vs-bay-star",
    heading:"Tiffin Open Road Allegro vs. Newmar Bay Star",
    summary:"These gasoline Class A lines are natural cross-shopping options for buyers who do not need a diesel pusher. Both use a Ford F-53 chassis with a 7.3-liter gas V8 in 2025. The coach dimensions, layout, axle weights and suspension configuration are more useful to compare than the nameplate alone.",
    left:t("Allegro Open Road","/open-road-allegro"), right:n("Bay Star","bay-star"),
    specs:[{
      heading:"2025: 34 PA vs. 3423",
      left:"2025 Open Road Allegro 34 PA", right:"2025 Bay Star 3423",
      rows:[
        ["Approx. overall length","36 ft 1 in","34 ft 11 in"],
        ["Chassis","Ford F-53","Ford F-53"],
        ["Published horsepower / torque","350 hp / 468 lb-ft","335 hp / 468 lb-ft"],
        ["GVWR / GCWR","26,000 / 30,000 lb","26,000 / 30,000 lb"],
        ["Fresh / gray / black water","70 / 66 / 50 gal","75 / 60 / 40 gal"],
        ["Wheelbase","252 in","234 in"],
      ],
    }],
    decision:[
      "The Open Road 34 PA has four slide-outs and more published gray and black tank capacity than the selected Bay Star. Tiffin lists optional rear LiquidSprings suspension on that 2025 floorplan; verify whether it was installed.",
      "The Bay Star 3423 is approximately 14 inches shorter and its brochure lists a 72-by-80-inch king bed and 75 gallons of fresh water. The 2025 Bay Star range also provides shorter 30-foot-class alternatives.",
      "The two manufacturers publish different horsepower ratings for the same displacement Ford V8. These are brochure figures, not a verified performance advantage; confirm the chassis model year and VIN-specific engine calibration. At full GVWR both selected coaches have 4,000 lb of combined-rating headroom. Tiffin publishes a 5,000-lb receiver but a 4,000-lb maximum trailer figure for the 34 PA; the receiver alone is not the towing limit.",
    ],
    question:"Please confirm the Ford chassis year, suspension upgrades, actual weight and tow limits, tire dates, service records and a slides-in walkthrough.",
    faq:[{q:"Is a gas Class A a better buy than a diesel pusher?",a:"It depends on purchase budget, expected travel, coach size, service access and towing requirements. Compare the same-year vehicles, actual loaded weights and condition; do not estimate savings from the fuel type alone."}],
    sources:[
      {label:"Tiffin 2025 Open Road Allegro specifications",href:"https://tiffinmotorhomes.com/wp-content/uploads/2024/02/MY25-OPEN-ROAD-Specifications-3.pdf#page=1"},
      {label:"Newmar 2025 Bay Star engine",href:"https://newpar.newmarcorp.com/instance1Env99NEWMAR/html/images/2025BSCAB.pdf#page=3"},
      {label:"Newmar 2025 Bay Star floorplans",href:"https://www.newmarcorp.com/content/dam/newmar/page-assets/model-page-assets/2025-model-year-page-assets/bay-star/10-brochure__bs25/2025-bay-star-brochure-final-combo.pdf#page=19"},
      {label:"Newmar 2025 Bay Star weight ratings",href:"https://www.newmarcorp.com/content/dam/newmar/page-assets/model-page-assets/2025-model-year-page-assets/bay-star/10-brochure__bs25/2025-bay-star-brochure-final-combo.pdf#page=22"},
    ],
  },
  {
    id:"allegro-red-vs-kountry-star",
    heading:"Tiffin Allegro RED vs. Newmar Kountry Star (used) or Northern Star (newer)",
    summary:"Compare the RED with Kountry Star as a used-coach matchup, using the 2023 model year for both. Newmar's archive has a 2023 Kountry Star and a 2025 Northern Star, not a 2025 Kountry Star brochure. For a same-year 2025 diesel matchup, compare the RED with Northern Star instead. The RED 340 is a distinct line and is not the RED 360 example here.",
    left:t("Allegro RED","/allegro-red"), right:n("Kountry Star","kountry-star"), extra:n("Northern Star","northern-star"),
    specs:[
      {
        heading:"2023 used: RED 360 33 AA vs. Kountry Star 3426",
        left:"2023 Allegro RED 360 33 AA", right:"2023 Kountry Star 3426",
        rows:[
          ["Approx. overall length","35 ft 2 in","34 ft 10 in"],
          ["Published engine power","360 hp (RED 360)","360 hp"],
          ["GVWR / GCWR","37,320 / 47,320 lb","33,400 / 43,400 lb"],
          ["Fresh / gray / black water","90 / 70 / 50 gal","105 / 65 / 45 gal"],
          ["Wheelbase","198 in","206 in"],
        ],
      },
      {
        heading:"2025: RED 33 AA vs. Northern Star 3418",
        left:"2025 Allegro RED 33 AA",right:"2025 Northern Star 3418",
        rows:[
          ["Approx. overall length","35 ft 2 in","34 ft 10 in"],
          ["Published engine power","380 hp","360 hp"],
          ["GVWR / GCWR","38,320 / 48,320 lb","36,500 / 46,500 lb"],
          ["Fresh / gray / black water","90 / 70 / 50 gal","105 / 65 / 45 gal"],
          ["Chassis family","Freightliner (check build)","Spartan"],
        ],
      },
    ],
    decision:[
      "The 2023 RED 360 33 AA is slightly longer than the 3426 and has a higher gross weight rating. The 2023 Kountry Star 3426 has a king bed in the published layout and a larger freshwater tank. Check the seating and storage in each rather than assuming the higher GVWR means more usable payload.",
      "The 2025 Allegro RED brochure lists a Cummins L9 rated at 380 hp, replacing the earlier 360-hp engine. The Northern Star 3418 is a compact 360-hp diesel with a queen bed in the published plan. If a king is essential, compare the Northern Star 3709 too, noting its added length.",
      "When buying used, prioritize a documented maintenance record, actual cargo capacity, tire age, slide and leveling operation, roof and moisture inspection, and whether local diesel and coach service is available.",
    ],
    question:"What exact engine and chassis does this VIN have? Please provide the option sheet, mileage, service records, tire dates and a photo of the carrying-capacity label.",
    faq:[{q:"Does Newmar still offer a 2025 Kountry Star?",a:"Newmar's model-year brochure archive lists the 2023 Kountry Star and the 2025 Northern Star; use Kountry Star for older inventory and Northern Star for a documented 2025 comparison. Confirm a listing's real model year rather than inferring it from its title."}],
    sources:[
      {label:"Tiffin 2023 Allegro RED 360 product brochure",href:"https://tiffinmotorhomes.com/wp-content/uploads/2023/07/2023-03-27-MY-23-RED360-Product-Update-Brochure.pdf#page=9"},
      {label:"Newmar 2023 Kountry Star floorplans",href:"https://www.newmarcorp.com/content/dam/newmar/page-assets/dealer-resources/brochures/2023/2023_Kountry_Star.pdf#page=17"},
      {label:"Newmar 2023 Kountry Star chassis ratings",href:"https://www.newmarcorp.com/content/dam/newmar/page-assets/dealer-resources/brochures/2023/2023_Kountry_Star.pdf#page=19"},
      {label:"Tiffin 2025 Allegro RED specifications and engine update",href:"https://tiffinmotorhomes.com/wp-content/uploads/2024/02/MY25-Allegro-RED-Specifications-1.pdf#page=1"},
      {label:"Newmar 2025 Northern Star floorplans",href:"https://www.newmarcorp.com/content/dam/newmar/page-assets/model-page-assets/2025-model-year-page-assets/northern-star/10-brochure__ns25/2025-northern-star-brochure-final2-combo.pdf#page=22"},
      {label:"Newmar 2025 Northern Star chassis ratings",href:"https://www.newmarcorp.com/content/dam/newmar/page-assets/model-page-assets/2025-model-year-page-assets/northern-star/10-brochure__ns25/2025-northern-star-brochure-final2-combo.pdf#page=24"},
      {label:"Newmar historical brochure archive",href:"https://www.newmarcorp.com/owners/brochure-archive"},
    ],
  },
  {
    id:"zephyr-vs-king-aire",
    heading:"Tiffin Zephyr vs. Newmar King Aire",
    summary:"Flagship-level diesel coaches offer another plausible cross-shopping choice, but equal horsepower and gross ratings do not imply equal interior equipment, carrying capacity or selling price.",
    left:t("Zephyr","/zephyr"), right:n("King Aire","king-aire"),
    specs:[{
      heading:"2025: Zephyr 45 FZ vs. King Aire 4521",
      left:"2025 Zephyr 45 FZ",right:"2025 King Aire 4521",
      rows:[
        ["Approx. overall length","45 ft","44 ft 11 in"],
        ["Power / torque","605 hp / 1,950 lb-ft","605 hp / 1,950 lb-ft"],
        ["Chassis","Freightliner PowerGlide SL (revised brochure)","Spartan K3"],
        ["GVWR / GCWR","54,000 / 74,000 lb","54,000 / 74,000 lb"],
        ["Fuel","150 gal","165 gal"],
        ["Fresh / gray / black water","100 / 100 / 55 gal","105 / 80 / 60 gal"],
        ["Interior height","83 in","85.5 in"],
      ],
    }],
    decision:[
      "Consider Zephyr if you prefer its layout, larger gray tank, hydronic heating arrangement and 150-gallon fuel capacity. Tiffin added the 45 PZ during the 2025 model year; verify the floorplan and installed equipment.",
      "Consider King Aire if the taller published interior, larger fresh and fuel tanks, Spartan chassis and standard lithium battery system fit your requirements. Newmar's approximate carrying-capacity figure for the 4521 is 4,800 lb before changes in optional equipment and loading. Do not assume the heavier coach carries more.",
      "Both examples have 20,000 lb of combined-rating headroom at GVWR; Tiffin also publishes a 20,000-lb hitch rating. Verify the actual receiver, axle loads, trailer or towed vehicle weight, braking and equipment before towing. Obtain itemized prices and independent inspection reports instead of assuming comparable pricing based on the flagship label.",
    ],
    question:"Please send the build sheet, actual carrying-capacity label, chassis and hydronic system records, battery details, itemized price and inspection availability.",
    faq:[{q:"Are Zephyr and King Aire the same level of coach?",a:"They are both flagship-level candidates; the documented 2025 examples share 605 hp and 54,000-lb GVWR. Their chassis, interior dimensions, tanks and equipment differ, and transaction prices depend on year, condition and options."}],
    sources:[
      {label:"Tiffin revised 2025 Zephyr specifications",href:"https://tiffinmotorhomes.com/wp-content/uploads/2024/02/MY25-Zephyr-Specifications-1.pdf#page=1"},
      {label:"Tiffin 2025 Zephyr product update (45 PZ)",href:"https://tiffinmotorhomes.com/wp-content/uploads/2024/09/MY25-Zephyr-Product-Update-Brochure.pdf#page=6"},
      {label:"Newmar 2025 King Aire engine and chassis",href:"https://www.newmarcorp.com/content/dam/newmar/page-assets/model-page-assets/2025-model-year-page-assets/king-aire/10-brochure__kg25/2025-king-aire-brochure-final-combo.pdf#page=3"},
      {label:"Newmar 2025 King Aire electrical equipment",href:"https://www.newmarcorp.com/content/dam/newmar/page-assets/model-page-assets/2025-model-year-page-assets/king-aire/10-brochure__kg25/2025-king-aire-brochure-final-combo.pdf#page=12"},
      {label:"Newmar 2025 King Aire floorplans and tanks",href:"https://www.newmarcorp.com/content/dam/newmar/page-assets/model-page-assets/2025-model-year-page-assets/king-aire/10-brochure__kg25/2025-king-aire-brochure-final-combo.pdf#page=22"},
      {label:"Newmar 2025 King Aire chassis ratings",href:"https://www.newmarcorp.com/content/dam/newmar/page-assets/model-page-assets/2025-model-year-page-assets/king-aire/10-brochure__kg25/2025-king-aire-brochure-final-combo.pdf#page=24"},
    ],
  },
];
export const generalFaq: FAQ[] = [
  {q:"Which Tiffin compares to which Newmar?",a:"Use Allegro Bus and Dutch Star for diesel touring, Phaeton and Ventana or Dutch Star for overlapping diesel buyer needs, Open Road Allegro and Bay Star for gas Class A, RED 360 and older Kountry Star for used diesel, RED and Northern Star for a 2025 matchup, and Zephyr and King Aire for flagship shopping. These are shopping starting points, not fixed equivalents."},
  {q:"Which brand has better quality or resale value?",a:"There is no reliable universal winner here. Compare maintenance, independent inspection, warranty terms, local service access and actual market prices for similar model years and floorplans. Advertised asking prices are not completed sales or depreciation data."},
  {q:"How much can I tow behind my motorhome?",a:"Check the exact coach's receiver and manufacturer towing limits, GVWR, axle ratings, GCWR, actual loaded coach weight, tongue load and the towed vehicle's braking requirements. The permitted load can be lower than the advertised hitch rating. Ask the dealer to document and verify your specific setup."},
  {q:"Should I buy new or used?",a:"A new coach may offer a manufacturer warranty and more configuration choices; a used coach may cost less up front but can require additional repairs. Compare itemized selling prices, inspection and maintenance records, warranty coverage, tires and expected ownership costs."},
  {q:"How can I compare similar units and contact a dealer?",a:"Open a live model listing below and verify the year, floorplan and dealer price. Ask about availability, itemized fees, a trade appraisal or a walkthrough. You can browse and request contact without signing in. MatchRV does not guarantee a dealer response."},
  {q:"What if I cannot find the exact coach?",a:"Browse the full model inventory, or send MatchRV your preferred year, floorplan, budget, travel radius and timing using the search-request form. That request goes to MatchRV, not automatically to a dealer."},
];
