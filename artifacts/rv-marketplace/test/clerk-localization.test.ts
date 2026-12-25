import { describe, expect, it } from "vitest";
import { clerkLocalizationForHost } from "../src/lib/clerk-localization";

describe("Clerk titles follow the host brand", () => {
  it("reads MatchRV on the main site and local hosts", () => {
    for (const host of ["matchrv.com", "www.matchrv.com", "localhost", "dealer.matchrv.com"]) {
      const localization = clerkLocalizationForHost(host);
      expect(localization?.signIn.start.title, host).toBe("Sign in to MatchRV");
      expect(localization?.signUp.start.title, host).toBe("Create your MatchRV account");
    }
  });

  it("leaves tiffin.matchrv.com on the shared Clerk application wording", () => {
    expect(clerkLocalizationForHost("tiffin.matchrv.com")).toBeUndefined();
    expect(clerkLocalizationForHost("tiffin.localhost")).toBeUndefined();
  });
});
