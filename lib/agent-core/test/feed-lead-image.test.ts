import { describe, expect, it } from "vitest";
import { decideFeedLead, feedLeadImage, feedLeadRejectReason } from "../src/feed-lead-image.js";

const exterior = "https://cdn.example.com/rv/exterior-front.jpg";
const photo = "https://cdn.example.com/rv/unit-1.jpg";
const interior = "https://cdn.example.com/rv/interior-kitchen.jpg";
const drawing = "https://assets-cdn.interactcp.com/interactrv/unit_tech_drawing/unit_tech_drawing_1.png";
const placeholder = "https://cdn.dealerspike.com/imglib/nimg/400x300/no-image-generic.jpg";

describe("feed lead images", () => {
  it("rejects relative, http, placeholder, floorplan, interior and svg leads", () => {
    expect(feedLeadRejectReason("/images/unit.jpg")).toBe("relative");
    expect(feedLeadRejectReason("http://cdn.example.com/rv/exterior-front.jpg")).toBe("non_https");
    expect(feedLeadRejectReason(placeholder)).toBe("placeholder_or_ad");
    expect(feedLeadRejectReason(drawing)).toBe("floorplan");
    expect(feedLeadRejectReason(interior)).toBe("interior");
    expect(feedLeadRejectReason("https://cdn.example.com/logo.svg")).toBe("svg");
    expect(feedLeadRejectReason(exterior)).toBeNull();
    expect(feedLeadRejectReason(photo)).toBeNull();
  });

  it("repairs an invalid stored lead with a gallery exterior and excludes units with none", () => {
    expect(feedLeadImage([drawing, exterior, interior])).toBe(exterior);
    const repaired = decideFeedLead([drawing, photo]);
    expect(repaired).toMatchObject({ url: photo, repaired: true, excluded: false, storedLeadReason: "floorplan" });

    const excluded = decideFeedLead([drawing, interior]);
    expect(excluded.excluded).toBe(true);
    expect(excluded.url).toBeNull();
  });
});
