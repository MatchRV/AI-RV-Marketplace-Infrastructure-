/**
 * Server-filled parts of the matchrv.com gateway homepage (../../home/index.html):
 * the FAQ (rendered once as HTML and once as FAQPage JSON-LD from the same text, so
 * they can never disagree), Organization/WebSite JSON-LD, and the inventory freshness line.
 * Every answer here must stay true to how the product works today.
 */
import { escapeHtml, safeJsonLd } from "./listing-seo";

const SITE = "https://matchrv.com";

export interface FaqItem {
  q: string;
  /** Plain text. Rendered escaped; links are added only in the HTML version via `link`. */
  a: string;
  link?: { text: string; href: string };
  /** Optional anchor id so other parts of the page can link to this answer. */
  id?: string;
}

export function homeFaq(updated: string | null): FaqItem[] {
  return [
    {
      q: "What is MatchRV?",
      a: "MatchRV is a free RV shopping website. It gathers RV listings from dealership websites across the U.S. into one search, shows how each asking price compares with similar listings, and lets you contact the dealer about a specific RV.",
    },
    {
      q: "Does MatchRV sell RVs?",
      a: "No. MatchRV is not the seller, lender, or a party to any RV sale. The dealership sets the price, confirms availability, and handles financing, trade-ins and the sale.",
    },
    {
      q: "Where do the listings and prices come from?",
      a: "From dealership websites. MatchRV reads each listing, leaves out listings that fail its checks (for example, no price or no photos), and shows the dealer's asking price. Prices and availability change, so confirm with the dealership before you visit.",
    },
    {
      q: "How current is the inventory?",
      a: `The count at the top of this page is the number of listings that passed MatchRV's checks in the latest inventory update${updated ? `, built on ${updated}` : ""}. Each listing page also shows the date MatchRV last saw it on the dealer's site.`,
    },
    {
      id: "verified-inquiry",
      q: "What is a verified inquiry?",
      a: "Before anything is sent, MatchRV shows you a preview: the exact RV (with its stock number or VIN when the dealer lists one), the dealership, and your message and contact details. Nothing goes out until you approve that exact preview. After sending you see an honest status: delivered (emailed to a dealership that accepts MatchRV inquiries) or queued (the MatchRV team was alerted and will forward it to the dealer). MatchRV never says a dealer replied unless a reply was recorded.",
    },
    {
      q: "Do I need an account?",
      a: "No. Searching, checking prices and contacting a dealer work without an account. Saving RVs and side-by-side compare need a free account. Accounts are not open yet; you can join the waitlist from the Contact page.",
      link: { text: "Join the waitlist", href: "/contact" },
    },
    {
      q: "What happens to my contact details?",
      a: "When you approve an inquiry, MatchRV shares your name, contact details and message with that dealership so it can reply to you. The Privacy Policy explains what MatchRV keeps and for how long.",
      link: { text: "Read the Privacy Policy", href: "/privacy" },
    },
  ];
}

export function renderFaqHtml(items: FaqItem[]): string {
  return items
    .map(
      (f) =>
        `    <details${f.id ? ` id="${escapeHtml(f.id)}"` : ""}><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}${f.link ? ` <a href="${escapeHtml(f.link.href)}">${escapeHtml(f.link.text)}</a>.` : ""}</p></details>`,
    )
    .join("\n");
}

export function homeJsonLd(items: FaqItem[]): string {
  const org = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE}/#organization`,
    name: "MatchRV",
    url: `${SITE}/`,
    logo: `${SITE}/home-assets/matchrv-logo-600.webp`,
    description: "MatchRV is an RV shopping website that gathers listings from dealership websites across the U.S. MatchRV is not the seller of any RV.",
    areaServed: "US",
  };
  const site = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE}/#website`,
    name: "MatchRV",
    url: `${SITE}/`,
    publisher: { "@id": `${SITE}/#organization` },
  };
  const faq = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
  return [org, site, faq].map((x) => `<script type="application/ld+json">${safeJsonLd(x)}</script>`).join("\n");
}

/** "2026-12-08T…" → "December 8, 2026" (UTC), or null. */
export function formatUpdated(builtAt: string | null | undefined): string | null {
  if (!builtAt) return null;
  const d = new Date(builtAt);
  if (Number.isNaN(d.getTime())) return null;
  // Pacific time (MatchRV is in Washington): a late-evening build must not read as "tomorrow" to U.S. visitors.
  return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "America/Los_Angeles" });
}
