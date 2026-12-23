import { useEffect, useState } from "react";
import { gpcOn, markNoticeSeen, noticeSeen, optedOut, setOptOut } from "@/lib/privacy-choice";

/**
 * One-time notice at the bottom of the page (opt-out model). Shown only while
 * analytics is on and the visitor has not answered. Opted-out and Global Privacy
 * Control visitors never see it, because nothing is tracked for them.
 */
export function PrivacyNotice({ inline = false }: { inline?: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!gpcOn() && !optedOut() && !noticeSeen()) setShow(true);
  }, []);
  if (!show) return null;
  return (
    <div
      role="region"
      aria-label="Privacy notice"
      className={`${inline ? "mx-3 my-3 sm:mx-auto" : "fixed inset-x-3 bottom-3 z-[60] mx-auto"} max-w-3xl rounded-xl border border-white/15 bg-[#040B12] p-4 text-sm text-white shadow-2xl sm:flex sm:items-center sm:gap-4`}
    >
      <p className="flex-1 leading-relaxed text-[#D7E2EA]">
        We use cookies and similar tools (Google Analytics, Microsoft Clarity, PostHog) to see how the site is used.
        We do not sell your information. You can opt out at any time; your browser’s Global Privacy Control signal is always honored.{" "}
        <a href="/privacy#choices" className="underline text-[#2DE2D2]">Your privacy choices</a>
      </p>
      <div className="mt-3 flex gap-2 sm:mt-0 sm:shrink-0">
        <button
          type="button"
          className="min-h-11 rounded-lg border border-white/25 px-4 font-semibold text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2DE2D2]"
          onClick={() => setOptOut(true)}
        >
          Opt out
        </button>
        <button
          type="button"
          className="min-h-11 rounded-lg bg-[#2DE2D2] px-4 font-semibold text-[#040B12] hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          onClick={() => { markNoticeSeen(); setShow(false); }}
        >
          OK
        </button>
      </div>
    </div>
  );
}

/** Opt-out control for the Privacy page ("Your privacy choices"). */
export function PrivacyChoicesControl() {
  const [state, setState] = useState<"loading" | "gpc" | "out" | "on">("loading");
  useEffect(() => {
    setState(gpcOn() ? "gpc" : optedOut() ? "out" : "on");
  }, []);
  if (state === "loading") return <p>Checking your current choice…</p>;
  if (state === "gpc") {
    return <p role="status"><strong>Analytics is off.</strong> Your browser sends the Global Privacy Control signal, so matchrv.com does not load Google Analytics, Microsoft Clarity or PostHog for you.</p>;
  }
  return (
    <div>
      <p role="status">
        {state === "out"
          ? <><strong>Analytics is off</strong> in this browser.</>
          : <><strong>Analytics is on</strong> in this browser.</>}
      </p>
      <button type="button" className="btn btn--primary" onClick={() => setOptOut(state !== "out")}>
        {state === "out" ? "Turn analytics back on" : "Opt out of analytics"}
      </button>
      <p className="muted">This choice is saved in this browser only. Clearing site data, or using another browser or device, resets it.</p>
    </div>
  );
}
