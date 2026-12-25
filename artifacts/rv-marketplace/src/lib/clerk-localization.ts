import { classifyHost } from "@/lib/site-host";

/** Clerk titles for every host except tiffin.matchrv.com, which keeps the shared Tiffin app name. */
export function clerkLocalizationForHost(hostname: string) {
  if (classifyHost(hostname) === "tiffin") return undefined;
  return {
    signIn: {
      start: {
        title: "Sign in to MatchRV",
      },
    },
    signUp: {
      start: {
        title: "Create your MatchRV account",
      },
    },
  };
}
