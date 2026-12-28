import { describe, expect, it } from "vitest";
import { isFloorplanUrl, leadListingPhoto, listingPhotoRole, orderListingPhotos, photoLedLead } from "../src/listing-photos.js";

const photo = "https://assets-cdn.interactcp.com/dealer/unit_photo/unit_photo_1.jpg";
const interior = "https://cdn.example.com/rv/interior-kitchen.jpg";
const exterior = "https://cdn.example.com/rv/exterior-front.jpg";
const drawing = "https://assets-cdn.interactcp.com/interactrv/unit_tech_drawing/unit_tech_drawing_1.png";
const named = "https://cdn.example.com/units/2024-floor-plan.jpg";

describe("listing photo order", () => {
  it("recognizes Interact tech drawings and floorplan filenames", () => {
    expect(isFloorplanUrl(drawing)).toBe(true);
    expect(isFloorplanUrl(named)).toBe(true);
    expect(isFloorplanUrl("https://cdn.example.com/floorplan/diagram.png")).toBe(true);
    expect(isFloorplanUrl(photo)).toBe(false);
    expect(isFloorplanUrl("https://automanager.blob.core.windows.net/wmphotos/015301/abc/2cdc130bb2_1280.jpg")).toBe(false);
  });

  it("moves a leading floorplan behind real photos and keeps it in the gallery", () => {
    expect(orderListingPhotos([drawing, photo, interior])).toEqual([photo, interior, drawing]);
    expect(leadListingPhoto([named, photo])).toBe(photo);
  });

  it("lets a floorplan lead only when it is the listing's only image", () => {
    expect(orderListingPhotos([drawing])).toEqual([drawing]);
    expect(leadListingPhoto([drawing])).toBe(drawing);
  });

  it("prefers a URL-labeled exterior over an interior, and keeps floorplans last", () => {
    expect(listingPhotoRole(exterior)).toBe("exterior");
    expect(listingPhotoRole(interior)).toBe("interior");
    expect(orderListingPhotos([drawing, interior, exterior, photo])).toEqual([exterior, photo, interior, drawing]);
  });

  it("does not treat an ordinary photo URL as a floorplan", () => {
    expect(orderListingPhotos([photo, drawing])).toEqual([photo, drawing]);
  });
});

describe("placeholder and broken lead photos", () => {
  const building = "https://images.poulsborv.com/cdn/prod/rvs.webp";
  const logo = "https://assets-cdn.interactcp.com/sumnerrv/images/images_202602180600095020334499.png?modified=0218202618000949";
  const broken = "https://images.poulsborv.com/cdn/prod/1-28775187-6a47318672c4d_l.jpg";
  const stockInterior = "https://assets-cdn.interactcp.com/interactrv/images/unit_photo_20160708063307440199371.JPG";

  it("never leads with the Poulsbo building image or the Sumner logo", () => {
    expect(orderListingPhotos([building])).toEqual([]);
    expect(orderListingPhotos([logo, photo])).toEqual([photo]);
    expect(orderListingPhotos([drawing, logo, stockInterior, photo])).toEqual([photo, stockInterior, drawing]);
  });

  it("skips a known-broken lead image when another photo exists", () => {
    expect(leadListingPhoto([broken, photo])).toBe(photo);
    expect(orderListingPhotos([broken])).toEqual([]);
  });

  it("still lets a floorplan lead only when it is the only usable image", () => {
    expect(orderListingPhotos([logo, drawing])).toEqual([drawing]);
    expect(orderListingPhotos([drawing, photo])).toEqual([photo, drawing]);
  });

  it("does not use a floorplan, banner, or fee promo as a photo-led card lead", () => {
    const banner = "https://cdn.example.com/dealer/rv-complete-membership-banner.jpg";
    const fee = "https://cdn.example.com/dealer/dealer-fee-promo.jpg";
    expect(photoLedLead([drawing, photo])).toBe(photo);
    expect(photoLedLead([drawing])).toBeUndefined();
    expect(photoLedLead([banner, photo])).toBe(photo);
    expect(photoLedLead([fee])).toBeUndefined();
    const tag = "https://assets-cdn.interactcp.com/interactrv/unit_tag/tag_49.png";
    expect(photoLedLead([drawing, tag, photo])).toBe(photo);
    expect(photoLedLead([tag])).toBeUndefined();
    const stock = "https://assets-cdn.interactcp.com/interactrv/unit_photo/imgh_1024x768-wm_stockphoto-m0813202618405080/unit_photo_1.png";
    const feeBanner = "https://www.ridecdn.com/www.dhrvcenter.com/unit/1122/nodealerfeesbanners-118.jpeg";
    expect(photoLedLead([stock, photo])).toBe(photo);
    expect(photoLedLead([feeBanner, photo])).toBe(photo);
    expect(photoLedLead([feeBanner])).toBeUndefined();
    const brand = "https://assets-cdn.interactcp.com/interactrv/brand_photo/brand_photo_1.png";
    expect(photoLedLead([brand, photo])).toBe(photo);
    expect(photoLedLead([brand])).toBeUndefined();
    expect(orderListingPhotos([drawing])).toEqual([drawing]);
  });
});
