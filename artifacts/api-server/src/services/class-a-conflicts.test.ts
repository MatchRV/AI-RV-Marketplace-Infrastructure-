import { inventoryQualityIssues } from "./mcp-inventory-quality";
import type { CanonicalUnit } from "@workspace/agent-core";
import { expect, it } from "vitest";

const examples = [
  ["Jayco","Redhawk SE 22C","class_c"],
  ["Thor Motor Coach","Four Winds 22E","class_c"],
  ["Thor Motor Coach","Scope 18M","class_b"],
] as const;
function conflicts(make:string,title:string,rvType:string) {
  const unit = {make,title,rvType,priceUsd:{value:80000}} as unknown as CanonicalUnit;
  return inventoryQualityIssues(unit).some(issue=>issue.includes("[category_conflict]"));
}

it("holds observed mismatches without mutating records or excluding the correct classes",()=>{
  for(const [make,title,correct] of examples) {
    expect(conflicts(make,title,"class_a")).toBe(true);
    expect(conflicts(make,title,correct)).toBe(false);
  }
  expect(conflicts("Thor Motor Coach","Palazzo","class_a")).toBe(false);
  expect(conflicts("Jayco","Alante","class_a")).toBe(false);
  expect(conflicts("Other","Scope 18M","class_a")).toBe(false);
});
