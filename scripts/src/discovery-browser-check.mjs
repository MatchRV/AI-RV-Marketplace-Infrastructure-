import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// The harness serves the compiled app locally. Never contact production or a real dealer.
export async function checkDiscovery(browser, origin, image) {
  const home = await readFile(new URL("../../artifacts/api-server/home/index.html", import.meta.url), "utf8");
  for (const width of [390, 1366]) {
    const context = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: "block" });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on("pageerror", e => errors.push(String(e)));
      const requests = [];
      let failOnce = false;
      await context.route("**/*", async route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === "/") return route.fulfill({ contentType:"text/html", body:home });
        if (url.pathname === "/missing.jpg") return route.fulfill({ status:404 });
        if (url.pathname === "/unit.jpg") return route.fulfill({ contentType:"image/png", body:image });
        if (url.pathname === "/api/swipe/catalog") {
          requests.push(url.searchParams);
          if (failOnce) {
            failOnce = false;
            return route.fulfill({ status:503, json:{guidance:"Please retry this search."} });
          }
          const coach = url.searchParams.has("motorhomes");
          const item = {
            id: coach ? "stk:demo:coach" : "stk:demo:trailer", year:2025, make:"Example",
            model:coach ? "Motor Coach" : "Trailer", rvType:coach ? "class_a" : "travel_trailer",
            priceUsd:coach ? 240000 : 30000, city:"Tacoma", state:"WA", dealerKey:"example",
            photo:origin+"/missing.jpg", photos:[origin+"/missing.jpg",origin+"/floorplan.jpg",origin+"/unit.jpg"],
          };
          return route.fulfill({json:{items:[item], total:coach ? 1 : 2, offset:0, limit:24, nextOffset:null, hasMore:false}});
        }
        if (url.pathname.startsWith("/api/swipe/units/")) return route.fulfill({ json:{dealer:{name:"Example",city:"Tacoma",state:"WA"},specs:[]} });
        if (url.pathname.startsWith("/api/")) return route.fulfill({json:{}});
        return route.continue();
      });
      await page.goto(origin);
      await page.locator('[name="type"]').selectOption("travel_trailer");
      await page.locator('[name="price_max"]').fill("40000");
      await page.getByRole("button",{name:"Start Swiping"}).click();
      await page.getByTestId("swipe-card").waitFor();
      assert.equal(requests.at(-1).get("type"),"travel_trailer");
      assert.equal(requests.at(-1).get("price_max"),"40000");
      await page.getByTestId("view-grid").click();
      await page.getByTestId("shop-grid-card").waitFor();
      assert.equal(requests.at(-1).get("price_max"),"40000");
      // Reproduce a fresh Shop search without carrying over a type or budget from Discover.
      await page.goto(origin + "/shop");
      const status = page.getByTestId("discovery-summary");
      await status.filter({hasText:/All RVs\s*2 matches/}).waitFor();
      const search = page.locator("#shop-search");
      await search.fill("im looking for a motorhome for 250k");
      await page.getByRole("search").getByRole("button",{name:"Search",exact:true}).click();
      await status.filter({hasText:/Motorhomes · Up to \$250,000\s*1 match$/}).waitFor();
      await page.getByTestId("shop-grid-card").filter({hasText:"Motor Coach"}).waitFor();
      assert.equal(await page.getByTestId("filter-q").inputValue(),"");
      assert.equal(new URL(page.url()).searchParams.get("price_max"),"250000");
      assert.equal(new URL(page.url()).searchParams.get("type"),"motorhome");
      assert.equal(await page.getByTestId("shop-grid-card").filter({hasText:"Trailer"}).count(),0);
      // Exercise the retry path from a different query, not a cached response.
      await page.goto(origin + "/shop");
      await status.filter({hasText:/All RVs\s*2 matches/}).waitFor();
      await search.fill("im looking for a motorhome for 250k");
      failOnce = true;
      await search.press("Enter");
      await page.getByRole("alert").filter({hasText:"Please retry this search."}).waitFor();
      assert.equal(await page.getByTestId("shop-grid-card").count(),0);
      await page.getByRole("button",{name:"Try again",exact:true}).click();
      await page.getByTestId("shop-grid-card").filter({hasText:"Motor Coach"}).waitFor();
      await page.waitForFunction(() => {
        const img = document.querySelector('[data-testid="shop-grid-card"] img');
        return img && img.src.endsWith("/unit.jpg") && img.naturalWidth === 2;
      });
      const params = requests.at(-1);
      assert.equal(params.get("type"),"class_a,class_b,class_c");
      assert.equal(params.get("price_max"),"250000");
      assert.equal(params.has("q"),false);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),true);
      await page.getByTestId("card-compare").click();
      await page.goto(origin+"/compare");
      await page.getByTestId("compare-table").waitFor();
      assert.match(await page.getByText("Email my comparison").getAttribute("href"),/^mailto:/);
      await page.goto(origin+"/tow-guide");
      await page.locator("main select").first().selectOption("Ford");
      await page.locator("main select").nth(1).selectOption("2025");
      assert.match(await page.getByText("Open 2025 Ford towing guide (PDF)").getAttribute("href"),/ford\.com\/.*2025/);
      assert.deepEqual(errors,[]);
      console.log("PASS Discover, filtered Grid, search recovery, photos, guest compare and Tow Fit at width", width);
    } finally {
      await context.close();
    }
  }
}
