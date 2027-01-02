import { describe, expect, it } from "vitest";
import { confirmedSold, listingTitle, listingCopy } from "../src/listing-integrity.js";

describe("listing integrity", () => {
  const unit = { title: "NEW Coachmen Trailer</span> 2022 Apex Nano 208BHS", year: 2022, make: "Coachmen", model: "APEX NANO 208BHS", condition: "used" };
  it("rebuilds a damaged title from known fields", () => {
    expect(listingTitle(unit)).toBe("2022 Coachmen APEX NANO 208BHS");
    expect(listingTitle({ ...unit, title: "NEW 2022 Apex Nano" })).toBe("2022 Coachmen APEX NANO 208BHS");
    expect(listingTitle({title: "2022 Coachmen&lt;/span&gt; Apex"})).toBe("2022 Coachmen Apex");
  });
  it("keeps valid text, including Newmar, and drops contradictory dealer copy", () => {
    expect(listingTitle({title: "Newmar Bay Star", condition: "used"})).toBe("Newmar Bay Star");
    expect(listingCopy("The RV for sale is a New 2022 Apex Nano", "used")).toBeNull();
    expect(listingCopy("New tires and <strong>solar</strong>", "used")).toBe("New tires and solar");
  });
  it("excludes only the verified dealer, stock and year", () => {
    const id = "stk:berrylandcampers.com:ponchatoula:N012560";
    expect(confirmedSold({id, year: 2022})).toBe(true);
    expect(confirmedSold({id, year: 2026})).toBe(false);
    expect(confirmedSold({id: id.replace("ponchatoula", "other"), year: 2022})).toBe(false);
  });
});
