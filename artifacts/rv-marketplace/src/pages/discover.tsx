import { Layout } from "@/components/layout";
import { SEO } from "@/components/seo";
import { ShopExplorer } from "@/components/shop-explorer";

export function Discover() {
  return (
    <Layout>
      <SEO
        title="Discover RVs — Swipe & Browse Live Inventory"
        description="Swipe through live RV dealer inventory or switch to the paged grid on MatchRV without losing your filters or your place."
        canonical="https://matchrv.com/discover"
      />
      <ShopExplorer
        basePath="/discover"
        defaultView="swipe"
        sectionId="discover-explorer"
        heading="Discover live RVs"
        subheading="Swipe one RV at a time or switch to the paged grid — same live inventory, same filters."
      />
    </Layout>
  );
}
