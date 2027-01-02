// Run after build:web. Serve compiled assets in memory. No network requests or real leads.
import { chromium } from "playwright";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const root = new URL("../../artifacts/rv-marketplace/dist/public/", import.meta.url);
const origin = "http://localhost:4119";
const rv = {
  id: "vin:TEST0123456789012", title: "NEW Coachmen Trailer</span> 2022 Apex Nano 208BHS",
  year: 2022, make: "Coachmen", model: "Apex Nano 208BHS", condition: "used", type: "travel_trailer",
  price: 12990, location: "Test City, WA", dealerId: 100, dealer: {id: 100, name: "Test Dealer", city: "Test City", state: "WA"},
  images: [1,2,3].map(n => origin + "/rv-gallery/" + n + ".jpg"),
};
const browser = await chromium.launch({headless: true, executablePath: process.env.PW_CHROMIUM || undefined});
try {
  for (const width of [375, 320, 1440]) {
    const page = await browser.newPage({viewport:{width, height: width === 320 ? 568 : 740}, hasTouch:true, serviceWorkers:"block"});
    const errors = [], posts = [];
    page.setDefaultTimeout(6000);
    page.on("pageerror", error => errors.push(error.stack));
    await page.route("**/*", async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== origin) return route.abort();
      const p = url.pathname;
      if (p.startsWith("/api/listings/")) return route.fulfill({json:rv});
      if (p === "/api/inquiries" && req.method() === "POST") {
        posts.push(req.postDataJSON());
        return route.fulfill({json: posts.length === 1 ? {confirmationToken:"fixture"} : {inquiry:{inquiryId:"fake",status:"dry_run"}}});
      }
      if (p.startsWith("/api/")) return route.fulfill({status:404,json:{}});
      if (p.startsWith("/rv-gallery/")) return route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60"><rect width="100" height="60" fill="#087f80"/></svg>'});
      const file = new URL(p.startsWith("/listing/") ? "index.html" : p.slice(1), root);
      if (!file.href.startsWith(root.href)) return route.abort();
      const body = await readFile(file).catch(()=>null);
      if (!body) return route.fulfill({status:404});
      const mime = {html:"text/html", js:"text/javascript", css:"text/css", png:"image/png", svg:"image/svg+xml"};
      return route.fulfill({body,contentType:mime[file.pathname.split(".").at(-1)] || "application/octet-stream"});
    });
    try {
      const url = origin + "/listing/" + rv.id;
      await page.goto(url);
      await page.getByText("2022 Coachmen Apex Nano 208BHS",{exact:true}).first().waitFor();
      const hero = page.getByRole("button",{name:"View photos full screen"});
      assert.equal(await page.locator("main:has([data-listing-cta])").evaluate(el => getComputedStyle(el).backgroundColor),
        "rgb(244, 251, 250)", "listing controls and captions need a light background");
      const ask = width < 768 ? page.locator("[data-listing-cta] button").first() : page.getByRole("button",{name:"Ask the dealer",exact:true});
      if (width < 768) {
        const a = await ask.boundingBox(), h = await hero.boundingBox();
        assert(a.y >= h.y+h.height-1, "contact bar hides photo");
        assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), "horizontal overflow");
      }
      await hero.tap();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("button",{name:"Next photo"}).tap();
      await dialog.getByText("2 / 3").waitFor();
      const surface = dialog.getByRole("group");
      await surface.dispatchEvent("touchstart",{touches:[{identifier:1,clientX:240,clientY:300}],changedTouches:[{identifier:1,clientX:240,clientY:300}],targetTouches:[{identifier:1,clientX:240,clientY:300}]});
      await surface.dispatchEvent("touchend",{changedTouches:[{identifier:1,clientX:70,clientY:292}]});
      await dialog.getByText("3 / 3").waitFor();
      await page.keyboard.press("ArrowRight");
      await dialog.getByText("1 / 3").waitFor();
      await page.keyboard.press("Escape");
      await ask.tap();
      await dialog.getByPlaceholder("Your name").fill("Demo Visitor");
      await dialog.getByPlaceholder("Your email").fill("demo@example.invalid");
      await dialog.locator("select").selectOption({index:1});
      await dialog.getByLabel("Close inquiry").tap();
      await ask.tap();
      assert.equal(await dialog.getByPlaceholder("Your name").inputValue(),"Demo Visitor");
      assert.equal(posts.length,0);
      await dialog.getByRole("button",{name:"Contact Dealer",exact:true}).tap();
      await dialog.getByText(/Test mode/).waitFor();
      assert.equal(posts.length,2);
      assert.equal(posts[0].unit_id,rv.id);
      assert.equal(posts[1].confirmation_token,"fixture");
      assert.equal(posts[1].confirmed,true);
      await page.goto(url+"#contact-dealer-form");
      await page.reload();
      await dialog.getByPlaceholder("Your name").waitFor();
      assert.deepEqual(errors,[]);
      console.log("PASS",width,"gallery, inquiry, deep link, no page errors");
    } catch (error) {
      console.error(errors, (await page.locator("body").innerText()).slice(0,600));
      throw error;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
