import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { classifyImageBytes, looksLikeDiagram, looksLikeFloorplan, orderListingPhotosVisually, statsFromImage, decodeListingImage } from "../src/lib/photo-look";
import { listingPhotos } from "../src/lib/listing-seo";
import { toCard } from "../src/services/swipe-deck";
import { getScreenedInventory } from "../src/services/screened-inventory";
import { deckEligible } from "../src/services/swipe-deck";

const dir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const bytes = (name: string) => new Uint8Array(readFileSync(join(dir, name)));

describe("visual floorplan check", () => {
  it("flags the Thousand Oaks GH1 overhead floorplan and its spec sheet", () => {
    expect(classifyImageBytes(bytes("gh1-floorplan.jpg"))).toBe("diagram");
    expect(classifyImageBytes(bytes("gh1-spec-sheet.jpg"))).toBe("diagram");
    const stats = statsFromImage(decodeListingImage(bytes("gh1-floorplan.jpg"))!);
    expect(stats.width / stats.height).toBeGreaterThan(2.4);
    expect(looksLikeDiagram(stats)).toBe(true);
    expect(looksLikeFloorplan(stats)).toBe(true);
    const spec = statsFromImage(decodeListingImage(bytes("gh1-spec-sheet.jpg"))!);
    expect(looksLikeDiagram(spec)).toBe(true);
    expect(looksLikeFloorplan(spec)).toBe(false);
  });

  it("keeps a real exterior photo", () => {
    expect(classifyImageBytes(bytes("exterior-photo.jpg"))).toBe("photo");
  });

  it("flags an Interact tech drawing", () => {
    expect(classifyImageBytes(bytes("tech-drawing.png"))).toBe("diagram");
  });
});

describe("lead photo selection", () => {
  it("does not use a floorplan as the share image when a photo exists", () => {
    const photos = listingPhotos({
      images: [
        "https://assets-cdn.interactcp.com/interactrv/unit_tech_drawing/unit_tech_drawing_1.png",
        "https://assets-cdn.interactcp.com/dealer/unit_photo/unit_photo_1.jpg",
      ],
    }, 1);
    expect(photos).toEqual(["https://assets-cdn.interactcp.com/dealer/unit_photo/unit_photo_1.jpg"]);
  });

  it("leaves a floorplan-only gallery unchanged", async () => {
    const drawing = "https://assets-cdn.interactcp.com/interactrv/unit_tech_drawing/unit_tech_drawing_only.png";
    expect(await orderListingPhotosVisually([drawing])).toEqual([drawing]);
  });

  it("keeps a URL-labeled floorplan behind a photo without decoding", async () => {
    const drawing = "https://assets-cdn.interactcp.com/interactrv/unit_tech_drawing/unit_tech_drawing_1.png";
    const photo = "https://assets-cdn.interactcp.com/dealer/unit_photo/unit_photo_1.jpg";
    expect(await orderListingPhotosVisually([drawing, photo])).toEqual([photo, drawing]);
  });

  it("keeps a floorplan on the swipe card gallery, behind the photo", () => {
    const unit = getScreenedInventory().units.find((u) => deckEligible(u) && u.images.length > 1)!;
    const drawing = "https://assets-cdn.interactcp.com/interactrv/unit_tech_drawing/unit_tech_drawing_lead.png";
    const card = toCard({ ...unit, images: [drawing, ...unit.images] }, null);
    expect(card.photo).not.toBe(drawing);
    expect(card.photos).toContain(drawing);
    expect(card.photos[0]).toBe(card.photo);
  });
});
