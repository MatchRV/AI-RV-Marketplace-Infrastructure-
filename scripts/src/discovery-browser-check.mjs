import { discoveryHeader } from "../../lib/agent-core/src/discovery-navigation.ts";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// The harness serves the compiled app locally. Never contact production or a real dealer.
export async function checkDiscovery(browser, origin, image) {
  const home = (await readFile(new URL("../../artifacts/api-server/home/index.html", import.meta.url), "utf8")).replace("<!--MATCHRV_SHOPPER_HEADER-->", discoveryHeader());
  for (const width of [390, 1366]) {
    const context = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: "block" });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on("pageerror", e => errors.push(String(e)));
      const requests = [], events = [];
      let failOnce = false;
      await context.route("**/*", async route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === "/") return route.fulfill({ contentType:"text/html", body:home });
        if (url.pathname === "/api/analytics/product") {
          events.push(route.request().postDataJSON());
          return route.fulfill({status:204});
        }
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
            condition:"used", priceUsd:coach ? 240000 : 30000, city:"Tacoma", state:"WA", dealerKey:"example",
            photo:origin+"/missing.jpg", photos:[origin+"/missing.jpg",origin+"/floorplan.jpg",origin+"/unit.jpg"],
          };
          if (url.searchParams.get("type")==="travel_trailer" && url.searchParams.get("zip")==="98444") {
            item.photo = origin+"/images/site/lot/travel-trailer.webp";
            item.photos = [item.photo];
          }
          if (url.searchParams.get("type")==="class_c") {
            const items = ["Alpha","Bravo","Charlie","Delta"].map((model,i) => ({
              ...item, model, id:"stk:demo:"+model, rvType:"class_c", dealerKey:i===2?"second":"first", priceUsd:55000+1000*i,
            }));
            return route.fulfill({json:{items,total:items.length,offset:0,limit:24,nextOffset:null,hasMore:false}});
          }
          return route.fulfill({json:{items:[item], total:coach ? 1 : 2, offset:0, limit:24, nextOffset:null, hasMore:false}});
        }
        if (url.pathname.startsWith("/api/swipe/units/")) return route.fulfill({ json:{dealer:{name:"Example",city:"Tacoma",state:"WA"},specs:[]} });
        if (url.pathname.startsWith("/api/")) return route.fulfill({json:{}});
        return route.continue();
      });
      const campaign = "?zip=98444&radius_miles=40&utm_source=email&utm_medium=email&utm_campaign=tacoma_rv_show_2027";
      const used = campaign.replace("show_2027","show_used_2027") + "&condition=used";
      const dialog = page.getByRole("dialog");
      const shot = name => page.screenshot({path:"luxury-ui-check/discover-"+width+"-"+name+".png",fullPage:true});
      const fits = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),true);
      await page.goto(origin + "/" + campaign);
      const types = ["travel_trailer","fifth_wheel","class_a","class_c","class_b","truck_camper","toy_hauler","popup_camper"];
      assert.equal(await page.locator(".rv-tile").count(),types.length);
      for (const type of types) {
        const tile = page.locator('.rv-tile[data-rv-type="'+type+'"]');
        const href = new URL(await tile.getAttribute("href"),origin);
        assert.equal(href.pathname,"/shop");
        assert.equal(href.searchParams.get("type"),type);
        assert.equal(href.searchParams.get("refine"),"1");
        assert.equal(href.searchParams.get("zip"),"98444");
        await tile.locator("img").evaluate(async img => {img.loading="eager"; await img.decode();});
      }
      await fits();
      const columns = locator => locator.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length);
      assert.equal(await columns(page.locator(".rv-tiles")),2);
      assert.equal(await page.locator(".rv-tiles").evaluate(el => el.clientWidth), Math.min(width,430)-32);
      await shot("home");
      await page.locator('[data-rv-type="travel_trailer"]').click();
      await dialog.waitFor();
      assert.equal(await page.getByTestId("filter-type").inputValue(),"travel_trailer");
      assert.equal(await page.getByTestId("filter-place").inputValue(),"98444");
      assert.equal(await page.getByTestId("filter-radius").inputValue(),"40");
      assert.equal(events.filter(e=>e.cta==="rv_type_select" && e.rv_type==="travel_trailer" && e.campaign==="tacoma_rv_show_2027").length,1);
      assert.equal(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
      assert.equal(await page.evaluate(()=>document.activeElement?.tagName==="INPUT"),false);
      await page.getByTestId("filter-price-max").fill("400");
      await dialog.getByRole("button",{name:"Show RVs",exact:true}).click();
      await dialog.getByRole("alert").waitFor();
      assert.equal(new URL(page.url()).searchParams.has("price_max"),false);
      await page.getByTestId("filter-price-max").fill("40k");
      assert.equal(await columns(dialog.locator("form > div").first()),2);
      await shot("filters");
      await dialog.getByRole("button",{name:"Show RVs",exact:true}).click();
      await dialog.waitFor({state:"hidden"});
      await page.waitForURL(url => url.searchParams.get("price_max")==="40000" && !url.searchParams.has("refine"));
      await page.getByTestId("shop-grid-card").waitFor();
      await fits();
      assert.equal(await columns(page.getByTestId("shop-grid-list")),1);
      assert.equal(await page.getByTestId("shop-explorer").evaluate(el => el.clientWidth), Math.min(width,430));
      await page.getByTestId("shop-grid-card").locator("img").first().evaluate(img=>img.decode());
      await shot("grid");
      assert.match(await page.getByTestId("view-swipe").innerText(),/Try swiping!/i);
      await page.getByTestId("view-swipe").click();
      await page.getByTestId("swipe-card").waitFor();
      await fits();
      await shot("swipe");
      assert.equal(new URL(page.url()).searchParams.get("utm_campaign"),"tacoma_rv_show_2027");
      assert.equal(requests.at(-1).get("zip"),"98444");
      assert.equal(requests.at(-1).get("radius_miles"),"40");
      assert.equal(requests.at(-1).get("type"),"travel_trailer");
      assert.equal(requests.at(-1).get("price_max"),"40000");
      await page.getByTestId("view-grid").click();
      await page.getByTestId("shop-grid-card").waitFor();
      assert.equal(requests.at(-1).get("price_max"),"40000");
      await page.goto(origin + "/" + used);
      assert.equal(await page.locator(".browse-link").innerText(),"Browse used RVs");
      await page.locator('[data-rv-type="travel_trailer"]').click();
      await dialog.waitFor();
      assert.equal(await page.getByTestId("filter-condition").inputValue(),"used");
      await page.getByTestId("filter-price-max").fill("35000");
      await page.getByTestId("filter-condition").selectOption("new");
      assert.equal(new URL(page.url()).searchParams.get("condition"),"used");
      await page.keyboard.press("Escape");
      await dialog.waitFor({state:"hidden"});
      await page.waitForURL(url => !url.searchParams.has("refine"));
      await page.getByTestId("shop-grid-card").waitFor();
      assert.equal(requests.at(-1).get("condition"),"used");
      assert.equal(requests.at(-1).has("price_max"),false);
      await page.getByRole("button",{name:"Filters",exact:true}).click();
      assert.equal(await page.getByTestId("filter-price-max").inputValue(),"");
      assert.equal(await page.getByTestId("filter-condition").inputValue(),"used");
      await page.keyboard.press("Escape");
      await dialog.waitFor({state:"hidden"});
      await page.getByTestId("view-swipe").click();
      await page.getByTestId("swipe-card").waitFor();
      assert.equal(requests.at(-1).get("condition"),"used");
      assert.equal(requests.at(-1).get("radius_miles"),"40");
      assert.equal(new URL(page.url()).searchParams.get("utm_campaign"),"tacoma_rv_show_used_2027");
      // Reproduce a fresh Shop search without carrying over a type or budget from Discover.
      await page.goto(origin + "/shop");
      const status = page.getByTestId("discovery-summary");
      await status.filter({hasText:/All RVs\s*2 matches/}).waitFor();
      const search = page.locator("#shop-search");
      await search.fill("im looking for a motorhome for 250k");
      await page.getByRole("search").getByRole("button",{name:"Search",exact:true}).click();
      await status.filter({hasText:/Motorhomes · Up to \$250,000\s*1 match$/}).waitFor();
      await page.getByTestId("shop-grid-card").filter({hasText:"Motor Coach"}).waitFor();
      await page.getByRole("button",{name:"Filters",exact:true}).click();
      assert.equal(await page.getByTestId("filter-q").inputValue(),"");
      await page.keyboard.press("Escape");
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
      // Best match rotates through the available stores. An explicit price sort wins.
      for (const query of [campaign,used]) {
        for (const sort of ["","&sort=price_asc"]) {
          await page.goto(origin+"/shop"+query+"&type=class_c"+sort);
          const titles = page.getByTestId("shop-grid-card").locator("h3");
          await titles.nth(3).waitFor();
          const order = (await titles.allTextContents()).map(t=>t.trim().split(" ").at(-1).toLowerCase());
          assert.deepEqual(order,sort ? ["alpha","bravo","charlie","delta"] : ["alpha","charlie","bravo","delta"]);
        }
      }
      await page.evaluate(()=>localStorage.setItem("mrv_privacy_optout","1"));
      const previous = events.filter(e=>e.cta==="rv_type_select").length;
      await page.goto(origin+"/");
      await page.locator('[data-rv-type="class_c"]').click();
      await dialog.waitFor();
      assert.equal(await page.getByTestId("filter-type").inputValue(),"class_c");
      assert.equal(events.filter(e=>e.cta==="rv_type_select").length,previous);
      assert.deepEqual(errors,[]);
      console.log("PASS Discover, filtered Grid, search recovery, photos, guest compare and Tow Fit at width", width);
    } finally {
      await context.close();
    }
  }
}

