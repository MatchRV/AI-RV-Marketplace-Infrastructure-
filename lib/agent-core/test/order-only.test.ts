import { describe, expect, it } from "vitest";
import { isOrderOnlyOffer, stampOrderOnlyFlags } from "../src/order-only.js";
import { normalizeRecord } from "../src/normalize.js";

const essexAd = {
  id: "stk:steinbring.com:garfield:27EXDP",
  vin: null,
  stockNumber: "27EXDP",
  title: "2027 Newmar Essex 4551",
  description: "Now ordering 2027 Newmar motorhomes! Contact us now for more details. Visit our website at https://www.steinbring.com/2027-newmar-lineup",
  features: [],
  images: [],
};

describe("order-only offers", () => {
  it("flags the Steinbring Essex factory-order ad", () => {
    expect(isOrderOnlyOffer(essexAd)).toBe(true);
  });

  it("does not flag a real in-stock unit that happens to lack a VIN", () => {
    expect(isOrderOnlyOffer({
      vin: null,
      stockNumber: "A18422",
      title: "2024 Grand Design Reflection 312BHTS",
      description: "One owner, clean, ready for delivery.",
      images: ["https://cdn.example.com/units/exterior-front.jpg"],
    })).toBe(false);
  });

  it("does not flag a used unit with a VIN even when the description says factory ordered", () => {
    expect(isOrderOnlyOffer({
      vin: "573FM4532M1116933",
      stockNumber: "6CR933",
      title: "2021 Grand Design Momentum 397TH",
      description: "2021 Grand Design Momentum 397TH Toy Hauler - Factory Ordered - FlexArmor Roof",
      images: ["https://cdn.example.com/units/momentum.jpg"],
    })).toBe(false);
  });

  it("does not treat missing VIN alone as order-only", () => {
    expect(isOrderOnlyOffer({
      vin: null,
      stockNumber: "27EXDP",
      title: "2027 Newmar Essex 4551",
      description: "On the lot in Garfield.",
      images: [],
    })).toBe(false);
  });

  it("stamps snapshot units without dropping them", () => {
    const orderUnit = { ...essexAd, orderOnly: undefined as boolean | undefined };
    const stockUnit = { vin: "1HGCM82633A004352", stockNumber: "S1", title: "Lot unit", description: "Here now", images: ["https://cdn.example.com/a.jpg"], orderOnly: undefined as boolean | undefined };
    expect(stampOrderOnlyFlags([orderUnit, stockUnit])).toBe(1);
    expect(orderUnit.orderOnly).toBe(true);
    expect(stockUnit.orderOnly).toBeUndefined();
  });

  it("marks a normalized factory-order record and leaves a stocked record alone", () => {
    const base = {
      title: "2027 Newmar Essex 4551",
      year: 2027,
      make: "Newmar",
      model: "Essex",
      rv_type: "Class A",
      price: 98900,
      condition: "new",
      dealer_domain: "steinbring.com",
      dealer_name: "Steinbring Motorcoach",
      dealer_location: "Garfield, MN",
      stock_number: "27EXDP",
      vin: null,
      image_urls: ["https://cdn.example.com/essex-brochure.jpg"],
      description: "Now ordering 2027 Newmar motorhomes! Contact us now for more details.",
      features: [],
      inventory_status: "available",
      _first_seen: "2026-12-01T00:00:00.000Z",
      _last_seen: "2026-12-20T00:00:00.000Z",
      last_seen_at: "2026-12-20T00:00:00.000Z",
      scraped_at: "2026-12-20T00:00:00.000Z",
    };
    const order = normalizeRecord("essex-order", base as never);
    expect("unit" in order && order.unit.orderOnly).toBe(true);

    const stocked = normalizeRecord("essex-stock", {
      ...base,
      vin: "4UZAB2DT0TC123456",
      stock_number: "E4551A",
      description: "On the lot and ready for delivery.",
      price: 689000,
    } as never);
    expect("unit" in stocked && stocked.unit.orderOnly).toBeUndefined();
  });
});
