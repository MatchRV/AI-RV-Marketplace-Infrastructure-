import { Layout } from "@/components/layout";
import { SEO } from "@/components/seo";
import { ShopExplorer } from "@/components/shop-explorer";

export function Shop() {
  return <InventoryPage home={false} />;
}

export function InventoryPage({ home }: { home: boolean }) {
  return (
    <Layout>
      <SEO
        title={home ? "Search, Swipe & Compare Live RV Inventory" : "Shop RVs — Search, Compare, and Ask the Dealer"}
        description="Browse RVs for sale by make, model, location and budget. Compare dealer listings, ask questions and see photos."
        canonical={home ? "https://matchrv.com/" : "https://matchrv.com/shop"}
      />
      <ShopExplorer basePath="/shop" defaultView="grid" heading="RVs for sale" />
      <nav aria-label="More RV inventory" className="flex flex-wrap justify-center gap-4 p-5 text-sm text-[#8FF5EA]">
        <a href="/travel-trailers-for-sale">Travel trailers</a>
        <a href="/fifth-wheels-for-sale">Fifth wheels</a>
        <a href="/class-a-rvs-for-sale">Class A</a>
        <a href="/class-b-rvs-for-sale">Class B</a>
        <a href="/class-c-rvs-for-sale">Class C</a>
        <a href="/toy-haulers-for-sale">Toy haulers</a>
        <a href="/rvs">Browse by state</a>
      </nav>
    </Layout>
  );
}
