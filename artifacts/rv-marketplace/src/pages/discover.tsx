import { Layout } from "@/components/layout";
import { SEO } from "@/components/seo";
import { ShopExplorer } from "@/components/shop-explorer";

export function Discover() {
  return (
    <Layout>
      <SEO
        title="Discover RVs — Swipe & Browse Dealer Inventory"
        description="Swipe through RV listings from dealer websites or switch to the paged grid on MatchRV without losing your filters or your place."
        canonical="https://matchrv.com/discover"
      />
      <ShopExplorer
        basePath="/discover"
        defaultView="swipe"
        sectionId="discover-explorer"
        heading="Discover RVs"
        subheading="Swipe one RV at a time or switch to the paged grid — same dealer inventory, same filters."
      />
    </Layout>
  );
}
