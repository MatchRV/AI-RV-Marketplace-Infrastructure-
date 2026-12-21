/** True when the web bundle was built with a real Clerk publishable key. */
export function clerkSignInConfigured(key: unknown = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY): boolean {
  return typeof key === "string" && /^pk_(test|live)_/.test(key) && !key.includes("placeholder");
}
