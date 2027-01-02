import { Link } from "wouter";
import { Layout } from "@/components/layout";
import { SEO } from "@/components/seo";
import { Wallet, ArrowRight } from "lucide-react";
import {
  FinancingDisclaimer,
  financingPages,
  breadcrumbsFor,
  ORGANIZATION_SCHEMA,
  WEBSITE_SCHEMA,
} from "./shared";

const DESCRIPTION = "Compare monthly payments and total interest on the same $25,000 RV loan over five or ten years. Try your own numbers and compare dealer quotes.";

export function RvFinancing() {
  return (
    <Layout>
      <SEO
        title="RV financing and loan costs"
        description={DESCRIPTION}
        canonical="/rv-financing"
        breadcrumbs={breadcrumbsFor("/rv-financing")}
        jsonLd={[ORGANIZATION_SCHEMA, WEBSITE_SCHEMA]}
      />
      <div className="bg-background text-foreground"><div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary/10 mb-4">
            <Wallet className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-4xl font-display font-bold mb-3">What will your RV loan cost?</h1>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            A $30,000 trailer with $5,000 down leaves $25,000 to finance before tax and fees.
            See how much the loan term changes the cost of that same trailer.
          </p>
        </div>
        <section className="rounded-2xl bg-card p-5 border border-border">
          <h2 className="text-2xl font-display font-bold mb-3">Five years or ten?</h2>
          <p>Example at a fixed 8% annual interest rate with monthly payments and no fees. Your lender sets your rate. Figures are rounded to the nearest dollar.</p>
          <table className="my-5 text-right w-full text-sm tabular-nums">
            <caption className="sr-only">Payment comparison on a $25,000 loan</caption>
            <thead><tr><th scope="col" className="text-left">Term</th><th scope="col">Monthly</th><th scope="col">Interest</th><th scope="col">Total paid<br/>on loan</th></tr></thead>
            <tbody>
              <tr className="border-t"><th scope="row" className="text-left py-3">5 years</th><td>$507</td><td>$5,415</td><td>$30,415</td></tr>
              <tr className="border-t"><th scope="row" className="text-left py-3">10 years</th><td>$303</td><td>$11,398</td><td>$36,398</td></tr>
            </tbody>
          </table>
          <p>The ten-year loan frees up about $204 a month, but adds nearly $6,000 in interest. Ask for the out-the-door price, amount financed, APR and total of payments on each quote.</p>
          <Link href="/rv-financing/rv-loan-calculator" className="inline-block rounded-xl bg-[#00696b] text-white py-3 px-5 font-bold mt-5">Calculate your payment</Link>
        </section>
        <section className="mt-10">
          <h2 className="text-2xl font-display font-bold mb-6">Plan your RV purchase</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {financingPages
              .filter((p) => p.path !== "/rv-financing" && p.path !== "/rv-financing/rv-loan-calculator")
              .map((p) => (
                <Link
                  key={p.path}
                  href={p.path}
                  className="group bg-card border border-border rounded-2xl p-5 hover:border-primary/40 hover:shadow-sm transition-all"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-foreground group-hover:text-primary transition-colors">
                        {p.short}
                      </h3>
                      <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{p.blurb}</p>
                    </div>
                    <ArrowRight className="w-5 h-5 text-muted-foreground group-hover:text-primary transition-colors shrink-0 mt-0.5" />
                  </div>
                </Link>
              ))}
          </div>
        </section>

        <FinancingDisclaimer />
      </div>
      </div>
    </Layout>
  );
}
