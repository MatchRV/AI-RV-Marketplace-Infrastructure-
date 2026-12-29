import React from "react";
import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { RvOverview } from "../src/components/rv-overview";
import { displayTitle } from "../src/lib/swipe-deck";

it("presents sourced facts, distinguishes zero from unknown and asks a relevant question", () => {
  const html = renderToStaticMarkup(<RvOverview type="toy_hauler" specs={[
    { label: "Garage (as listed)", value: "13 ft 11 in" },
    { label: "Slide-outs", value: "0" },
    { label: "Sleeps", value: 4 },
  ]} />);
  expect(html).toContain("has no slide-outs");
  expect(html).toContain("sleeps up to 4");
  expect(html).toContain("overall length");
  expect(html).toContain("13 ft 11 in");
  expect(html).toContain("ramp closed");
  expect(displayTitle("2022 Genesis Supreme SUPREME 2114")).toBe("2022 Genesis Supreme 2114");
});

it("does not invent equipment for a sparse Class C", () => {
  const html = renderToStaticMarkup(<RvOverview type="Class C" specs={[]} />);
  expect(html).toContain("current mileage");
  expect(html).toContain("slide-out count");
  expect(html).not.toContain("no slide-outs");
  expect(html).not.toContain("sleeps up to");
});
