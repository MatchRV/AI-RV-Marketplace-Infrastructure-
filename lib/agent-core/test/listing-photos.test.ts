import { describe, expect, it } from "vitest";
import { isFloorplanUrl, leadListingPhoto, listingPhotoRole, orderListingPhotos } from "../src/listing-photos.js";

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
